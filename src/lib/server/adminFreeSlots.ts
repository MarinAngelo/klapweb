// Free appointments for the admin (Terminverwaltung): shared by the page load and the
// endpoint that loads further blocks while scrolling (/admin/buchungen/freie-termine)
import { SITE_TIME_ZONE, zonedTimeToUtc } from '$lib/utils/formatDate';
import { listBookings, listCancelled, overlapsBooking } from '$lib/server/bookings';
import { expandArbeitstag, fillGaps } from '$lib/server/terminSlots';
import { createClient } from '$lib/prismicio';
import { ADMIN_SLOT_PREFIX, loadAllWorkdays } from '$lib/server/adminSlots';

/** Days per block (first page load and every reload while scrolling) */
export const FREE_SLOT_BLOCK_DAYS = 28;

type Bookings = Awaited<ReturnType<typeof listBookings>>;

/** ISO date `days` after `date` */
export function addDays(date: string, days: number): string {
	const d = new Date(date + 'T12:00:00Z');
	d.setUTCDate(d.getUTCDate() + days);
	return d.toISOString().slice(0, 10);
}

/** All slots (also past ones) with place and admin id, plus their Prismic sources */
export async function loadSlotSources(fetch: typeof globalThis.fetch) {
	const client = createClient({ fetch }) as any;
	// Prismic working days + single appointments entered in the admin
	const { workdays, offers } = await loadAllWorkdays(client);
	const orte = await client.getAllByType('ort').catch(() => []);
	const ortByUid = new Map(orte.map((o: any) => [o.uid, o]));
	const offerByUid = new Map(offers.map((o: any) => [o.uid, o]));

	const slots = workdays
		.flatMap((doc: any) => expandArbeitstag(doc, offers, '2000-01-01'))
		.map((slot) => {
			const offerDoc: any = offerByUid.get(slot.angebotId);
			const ortLink = (offerDoc?.data as any)?.ort;
			const ortDoc: any = ortLink?.uid ? ortByUid.get(ortLink.uid) : null;
			return {
				...slot,
				ortName: ortDoc ? ((ortDoc.data as any).name ?? '') : '',
				// Entered in the admin → can be removed there
				adminSlotId: slot.baseUid.startsWith(ADMIN_SLOT_PREFIX)
					? slot.baseUid.slice(ADMIN_SLOT_PREFIX.length)
					: undefined
			};
		});
	return { slots, workdays: workdays as any[], offers: offers as any[] };
}

export type AdminSlot = Awaited<ReturnType<typeof loadSlotSources>>['slots'][number];

/** Fields the Terminverwaltung shows (the full slot made the page ~1.8 MB with many slots) */
export function toClientSlot(s: AdminSlot & { online?: boolean }) {
	return {
		id: s.id,
		titel: s.titel,
		datum: s.datum,
		uhrzeit: s.uhrzeit,
		endzeit: s.endzeit,
		sessionLaenge: s.sessionLaenge,
		zeitzone: s.zeitzone,
		adminSlotId: s.adminSlotId,
		// Only on working days with «Lücken füllen»: offered on the website or not
		online: s.online
	};
}

/**
 * Bookable slots: not booked, not blocked, not overlapping a booking, lead time not passed.
 * Slots of working days with «Lücken füllen» get `online`: offered on the website
 * (same fillGaps as /api/termine) — the admin may still book all of them.
 */
export function freeSlotsOf(
	slots: AdminSlot[],
	bookings: Bookings,
	cancelledIds: Set<string>
): (AdminSlot & { online?: boolean })[] {
	const bookedIds = new Set(bookings.map((b) => b.terminId));
	const now = Date.now();
	const today = new Date().toISOString().slice(0, 10);
	const free = slots
		.filter((s) => !bookedIds.has(s.id) && !cancelledIds.has(s.id))
		.filter((s) => {
			const leadMs = (s.vorlaufzeit ?? 0) * 60000;
			// Local time of the working day (not the server's, UTC on Netlify)
			const start =
				s.datum && s.uhrzeit
					? zonedTimeToUtc(s.datum, s.uhrzeit, s.zeitzone || SITE_TIME_ZONE)
					: null;
			const past = start !== null ? start - leadMs < now : s.datum < today;
			// Bookings are loaded once (one Blob request per slot overloaded Netlify)
			const blocked =
				!!s.endzeit &&
				overlapsBooking(bookings, s.datum, s.uhrzeit, s.blockedUntil ?? s.endzeit, s.id);
			return !past && !blocked;
		})
		.sort((a, b) => (a.datum + a.uhrzeit).localeCompare(b.datum + b.uhrzeit));
	const offered = new Set(fillGaps(free));
	return free.map((s) => (s.fillGaps ? { ...s, online: offered.has(s) } : s));
}

/** Free slots from `from` up to (excluding) `until`; `hasMore` = free slots after the range */
export async function loadFreeSlotRange(
	fetch: typeof globalThis.fetch,
	from: string,
	until: string
) {
	const [sources, bookings, cancelled] = await Promise.all([
		loadSlotSources(fetch),
		listBookings(),
		listCancelled()
	]);
	const free = freeSlotsOf(sources.slots, bookings, new Set(cancelled));
	return {
		slots: free.filter((s) => s.datum >= from && s.datum < until).map(toClientSlot),
		until,
		hasMore: free.some((s) => s.datum >= until)
	};
}
