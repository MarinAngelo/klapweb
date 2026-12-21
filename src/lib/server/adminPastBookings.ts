// Past bookings for the admin (Terminverwaltung, section «Vergangene Buchungen»): loaded only
// when the section is opened, newest first, in blocks (/admin/buchungen/vergangene)
import { SITE_TIME_ZONE, zonedTimeToUtc } from '$lib/utils/formatDate';
import { listBookings, type BookingRecord } from '$lib/server/bookings';
import { createClient } from '$lib/prismicio';

/** Bookings per block */
export const PAST_BOOKING_BLOCK = 50;

/** Start and end (without buffer) of a booking in UTC ms; local time of the working day */
export function bookingTimes(b: BookingRecord) {
	const zoned = (time: string) => zonedTimeToUtc(b.datum, time, b.zeitzone || SITE_TIME_ZONE);
	return {
		start: zoned(b.uhrzeit || '00:00'),
		end: zoned(b.endzeit || b.uhrzeit || '23:59')
	};
}

/** Appointment is over (bookings without date count as upcoming) */
export const isPastBooking = (b: BookingRecord, now = Date.now()) =>
	!!b.datum && bookingTimes(b).end <= now;

/** Fields shown in the table (no tokens, addresses or consents of the booking form) */
function toPastRow(b: BookingRecord, ortName: string) {
	return {
		terminId: b.terminId,
		datum: b.datum,
		uhrzeit: b.uhrzeit,
		endzeit: b.endzeit,
		titel: b.titel,
		ortName,
		video: !!b.meetingUrl,
		name: b.name,
		email: b.email,
		telefon: b.telefon,
		source: b.source,
		invoiceNumber: b.invoiceNumber,
		invoicePending: b.invoicePending,
		price: b.price
	};
}

export type PastBookingRow = ReturnType<typeof toPastRow>;

/** Block of past bookings, newest first */
export async function loadPastBookings(
	fetch: typeof globalThis.fetch,
	offset: number,
	limit = PAST_BOOKING_BLOCK
) {
	const client = createClient({ fetch }) as any;
	const [bookings, offers, orte] = await Promise.all([
		listBookings(),
		client.getAllByType('angebot').catch(() => []),
		client.getAllByType('ort').catch(() => [])
	]);
	const now = Date.now();
	const past = bookings
		.filter((b) => isPastBooking(b, now))
		.map((b) => ({ b, start: bookingTimes(b).start }))
		.sort((x, y) => y.start - x.start)
		.map(({ b }) => b);

	// Place via the offer (the working day of a past appointment may be gone)
	const ortByUid = new Map<string, string>(orte.map((o: any) => [o.uid, o.data?.name ?? '']));
	const ortOfOffer = new Map<string, string>(
		offers.map((o: any) => [o.uid, ortByUid.get(o.data?.ort?.uid) ?? ''])
	);
	return {
		bookings: past
			.slice(offset, offset + limit)
			.map((b) => toPastRow(b, (b.angebotId && ortOfOffer.get(b.angebotId)) || '')),
		total: past.length,
		hasMore: offset + limit < past.length
	};
}
