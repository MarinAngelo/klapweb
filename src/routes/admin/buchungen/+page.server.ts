import type { PageServerLoad, Actions } from './$types';
import { fail } from '@sveltejs/kit';
import { SITE_TIME_ZONE, zonedTimeToUtc } from '$lib/utils/formatDate';
import {
	listBookings,
	getBooking,
	deleteBooking,
	cancelSlot,
	uncancelSlot,
	listCancelled
} from '$lib/server/bookings';
import {
	FREE_SLOT_BLOCK_DAYS,
	addDays,
	freeSlotsOf,
	loadSlotSources,
	toClientSlot
} from '$lib/server/adminFreeSlots';
import { diagnoseArbeitstag } from '$lib/terminDiagnose.js';
import { intervalHints, optimizationHints } from '$lib/terminOptimierung.js';
import { isPastBooking } from '$lib/server/adminPastBookings';
import { invalidateTermineCache } from '$lib/server/termineCache';
import { sendDueBookingInvoices } from '$lib/server/bookingInvoices';
import { cancelBookingByProvider } from '$lib/server/bookingCancel';
import { createClient, repositoryName } from '$lib/prismicio';
import {
	ADMIN_SLOT_PREFIX,
	addAdminSlot,
	deleteAdminSlot,
	listAdminSlots
} from '$lib/server/adminSlots';

export const prerender = false;

export const load: PageServerLoad = async ({ fetch }) => {
	const today = new Date().toISOString().slice(0, 10);

	const [bookingsResult, slotsResult, cancelledResult] = await Promise.allSettled([
		listBookings(),
		loadSlotSources(fetch),
		listCancelled(),
		// Due invoices of past appointments (same job as the hourly Netlify function); in
		// parallel: the page only shows upcoming bookings, which the job does not change
		sendDueBookingInvoices().catch((e) => console.error('Termin-Rechnungen:', e))
	]);

	const bookings = bookingsResult.status === 'fulfilled' ? bookingsResult.value : [];
	const blobError =
		bookingsResult.status === 'rejected'
			? String((bookingsResult as PromiseRejectedResult).reason)
			: null;

	const allSlots = slotsResult.status === 'fulfilled' ? slotsResult.value.slots : [];
	const slotSources = slotsResult.status === 'fulfilled' ? slotsResult.value : null;
	const slotById = new Map(allSlots.map((s) => [s.id, s]));
	// Table «Gebuchte Termine»: only upcoming or running appointments (until their end, without
	// buffer), next appointment first. The full list stays for overlap checks below
	const nowMs = Date.now();
	const zoned = (b: (typeof bookings)[number], time: string) =>
		zonedTimeToUtc(b.datum, time, b.zeitzone || SITE_TIME_ZONE);
	// Past ones: section «Vergangene Buchungen», loaded when opened (vergangene/+server.ts)
	const pastBookingCount = bookings.filter((b) => isPastBooking(b, nowMs)).length;
	const bookingsWithOrt = bookings
		.filter((b) => !isPastBooking(b, nowMs))
		.sort((a, b) => zoned(a, a.uhrzeit || '00:00') - zoned(b, b.uhrzeit || '00:00'))
		.map((b) => ({
			...b,
			ortName: slotById.get(b.terminId)?.ortName ?? ''
		}));
	const cancelledIds = new Set(cancelledResult.status === 'fulfilled' ? cancelledResult.value : []);

	// Free slots: only the first block, more are loaded while scrolling (freie-termine/+server.ts)
	const allFreeSlots = freeSlotsOf(allSlots, bookings, cancelledIds);
	const freeUntil = addDays(today, FREE_SLOT_BLOCK_DAYS);
	const freeSlots = allFreeSlots.filter((s) => s.datum < freeUntil).map(toClientSlot);
	const freeHasMore = allFreeSlots.length > freeSlots.length;

	// Only upcoming or running ones (until their end): past blocks no longer matter
	const cancelledSlots = allSlots
		.filter((s) => cancelledIds.has(s.id))
		.filter(
			(s) =>
				!s.datum ||
				zonedTimeToUtc(s.datum, s.endzeit || s.uhrzeit || '23:59', s.zeitzone || SITE_TIME_ZONE) >
					nowMs
		)
		.sort((a, b) => (a.datum + a.uhrzeit).localeCompare(b.datum + b.uhrzeit))
		.map(toClientSlot);

	// Hints when there are no free slots: what is missing in Prismic
	let freeSlotHints: {
		label: string;
		problems: { key: string; params?: Record<string, string | number> }[];
	}[] = [];
	if (allFreeSlots.length === 0 && slotSources) {
		const { workdays, offers } = slotSources;
		freeSlotHints =
			workdays.length === 0
				? [{ label: '', problems: [{ key: 'Kein «Arbeitstag» veröffentlicht' }] }]
				: workdays
						.map((doc: any) => ({
							label: doc.data?.bezeichnung || doc.uid,
							problems: diagnoseArbeitstag(doc, offers, today)
						}))
						.filter((h) => h.problems.length > 0);
	}

	// Unfavourable settings: more appointments per day possible (src/lib/terminOptimierung.js)
	const prismicWorkdays = (slotSources?.workdays ?? []).filter(
		(doc) => !String(doc.uid).startsWith(ADMIN_SLOT_PREFIX)
	);
	const offers = slotSources?.offers ?? [];
	const settingsHints = optimizationHints(prismicWorkdays, offers, today);
	const gapHints = intervalHints(prismicWorkdays, offers, today);

	// Offers for «Termin hinzufügen» (active, with duration)
	const bookableOffers = (slotSources?.offers ?? [])
		.filter((o: any) => o.data?.aktiv !== false && Number(o.data?.dauer) > 0)
		.map((o: any) => ({
			uid: o.uid as string,
			titel: (o.data?.titel as string) || (o.uid as string),
			dauer: Number(o.data.dauer)
		}))
		.sort((a: { titel: string }, b: { titel: string }) => a.titel.localeCompare(b.titel, 'de'));

	return {
		bookableOffers,
		bookings: bookingsWithOrt,
		pastBookingCount,
		freeSlots,
		freeUntil,
		freeHasMore,
		freeTotal: allFreeSlots.length,
		cancelledSlots,
		freeSlotHints,
		settingsHints,
		gapHints,
		repositoryName,
		blobError
	};
};

export const actions: Actions = {
	// Single free appointment without Prismic («Termin hinzufügen»)
	addSlot: async ({ request, fetch }) => {
		const form = await request.formData();
		const datum = String(form.get('datum') ?? '');
		const startzeit = String(form.get('startzeit') ?? '');
		const angebote = form.getAll('angebot').map(String).filter(Boolean);
		if (!/^\d{4}-\d{2}-\d{2}$/.test(datum) || !/^\d{2}:\d{2}$/.test(startzeit)) {
			return fail(400, { addError: 'Datum und Startzeit angeben' });
		}
		if (!angebote.length) return fail(400, { addError: 'Mindestens ein Angebot wählen' });
		if (zonedTimeToUtc(datum, startzeit, SITE_TIME_ZONE) < Date.now()) {
			return fail(400, { addError: 'Der Termin liegt in der Vergangenheit' });
		}
		const offers = await (createClient({ fetch }) as any).getAllByType('angebot').catch(() => []);
		const valid = angebote.filter((uid) =>
			offers.some((o: any) => o.uid === uid && o.data?.aktiv !== false && Number(o.data?.dauer) > 0)
		);
		if (!valid.length) return fail(400, { addError: 'Angebot nicht gefunden oder ohne Dauer' });
		// Slots end on the same day (expandArbeitstag drops longer ones → saved but never shown)
		const [h, m] = startzeit.split(':').map(Number);
		const longest = Math.max(
			...offers
				.filter((o: any) => valid.includes(o.uid))
				.map((o: any) => Number(o.data?.dauer) + Math.max(0, Number(o.data?.puffer_danach ?? 0)))
		);
		if (h * 60 + m + longest > 24 * 60) {
			return fail(400, { addError: 'Der Termin muss vor Mitternacht enden' });
		}
		await addAdminSlot({ datum, startzeit, angebote: valid, zeitzone: SITE_TIME_ZONE });
		invalidateTermineCache();
		return { added: true };
	},

	// Only admin entries, and only while none of their slots is booked
	deleteSlot: async ({ request }) => {
		const form = await request.formData();
		const id = String(form.get('adminSlotId') ?? '');
		if (!id || !(await listAdminSlots()).some((s) => s.id === id)) {
			return fail(404, { addError: 'Termin nicht gefunden' });
		}
		const prefix = `${ADMIN_SLOT_PREFIX}${id}_`;
		if ((await listBookings()).some((b) => b.terminId.startsWith(prefix))) {
			return fail(409, { addError: 'Der Termin ist gebucht und kann nicht entfernt werden' });
		}
		await deleteAdminSlot(id);
		invalidateTermineCache();
	},

	delete: async ({ request }) => {
		const form = await request.formData();
		const id = form.get('id');
		if (typeof id === 'string' && id) {
			await deleteBooking(id);
			invalidateTermineCache();
		}
	},

	// «Absagen»: operator cancels a booked appointment — mail to the customer, slot stays blocked
	absagen: async ({ request }) => {
		const form = await request.formData();
		const id = form.get('id');
		if (typeof id !== 'string' || !id) return fail(400, { absageError: 'Buchung fehlt.' });
		const booking = await getBooking(id);
		if (!booking) return fail(404, { absageError: 'Buchung nicht gefunden.' });
		const message = String(form.get('message') ?? '').slice(0, 2000);
		const result = await cancelBookingByProvider(booking, message);
		return { abgesagt: { titel: booking.titel, name: booking.name ?? '', ...result } };
	},

	cancel: async ({ request }) => {
		const form = await request.formData();
		const id = form.get('id');
		if (typeof id === 'string' && id) {
			await cancelSlot(id);
			invalidateTermineCache();
		}
	},

	cancelSelected: async ({ request }) => {
		const form = await request.formData();
		const ids = form.getAll('slotId').filter((id): id is string => typeof id === 'string' && !!id);
		await Promise.all(ids.map(cancelSlot));
		invalidateTermineCache();
	},

	uncancel: async ({ request }) => {
		const form = await request.formData();
		const id = form.get('id');
		if (typeof id === 'string' && id) {
			await uncancelSlot(id);
			invalidateTermineCache();
		}
	},

	/** Bulk actions (AdminBulkActions): action + ids (JSON) = terminId of bookings / slot ids */
	bulk: async ({ request }) => {
		const form = await request.formData();
		let ids: unknown = [];
		try {
			ids = JSON.parse(String(form.get('ids') ?? '[]'));
		} catch {
			return fail(400, { bulkError: 'Ungültige Auswahl' });
		}
		const valid = Array.isArray(ids)
			? [...new Set(ids.filter((id): id is string => typeof id === 'string' && !!id))]
			: [];
		if (!valid.length) return fail(400, { bulkError: 'Keine Einträge ausgewählt' });
		switch (form.get('action')) {
			case 'absagen': {
				// One after the other: each cancellation reads and writes the invoice store
				let count = 0;
				let mailsSent = 0;
				const notes: string[] = [];
				for (const id of valid) {
					const booking = await getBooking(id);
					if (!booking) continue;
					const result = await cancelBookingByProvider(booking);
					count++;
					if (result.mailSent) mailsSent++;
					const who = booking.name || booking.titel || booking.terminId;
					notes.push(...result.notes.map((note) => `${who}: ${note}`));
				}
				return { bulkAbgesagt: { count, mailsSent, notes } };
			}
			case 'delete':
				await Promise.all(valid.map((id) => deleteBooking(id)));
				invalidateTermineCache();
				return { bulkDeleted: valid.length };
			case 'uncancel':
				await Promise.all(valid.map((id) => uncancelSlot(id)));
				invalidateTermineCache();
				return { bulkUncancelled: valid.length };
			default:
				return fail(400, { bulkError: 'Unbekannte Aktion' });
		}
	},

	// Operator books for a customer who cannot book online → same logic as the website
	// (/api/buche-termin: conflicts, buffer, customer), stored with source 'admin'
	bookForCustomer: async ({ request, fetch }) => {
		const form = await request.formData();
		const value = (key: string) => String(form.get(key) ?? '').trim();
		const terminId = value('id');
		const name = value('name');
		const email = value('email');
		if (!terminId) return fail(400, { bookError: 'Termin fehlt' });
		if (!name) return fail(400, { bookError: 'Name fehlt', bookId: terminId });
		if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
			return fail(400, { bookError: 'E-Mail ist ungültig', bookId: terminId });
		}
		// Server-side fetch to the own endpoint forwards the admin session cookie
		const response = await fetch('/api/buche-termin', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				terminId,
				name,
				email: email || undefined,
				telefon: value('telefon') || undefined,
				byAdmin: true,
				sendConfirmation: form.get('sendConfirmation') === 'on'
			})
		});
		if (!response.ok) {
			const result = await response.json().catch(() => ({}));
			return fail(response.status, {
				bookError: result.error || 'Buchung fehlgeschlagen',
				bookId: terminId
			});
		}
		return { booked: name };
	}
};
