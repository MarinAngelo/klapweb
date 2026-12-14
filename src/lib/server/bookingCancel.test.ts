/**
 * Testplan Terminbuchung, section D (Stornierung durch Kunden): cancellation terms.
 * The terms are stored with the booking (D10), so the booking record alone decides.
 */
import { describe, expect, it } from 'vitest';
import type { BookingRecord } from './bookings';
import { cancelDeadline, cancelTerms } from './bookingCancel';

const at = (iso: string) => new Date(iso).getTime();

/** Appointment Mon 08.03.2027 10:00 Zurich (= 09:00 UTC, winter time) */
const booking = (extra: Partial<BookingRecord> = {}) =>
	({
		id: 'b1',
		titel: 'Massage',
		datum: '2027-03-08',
		uhrzeit: '10:00',
		zeitzone: 'Europe/Zurich',
		...extra
	}) as BookingRecord;

const deadline24h = cancelDeadline('2027-03-08', '10:00', 'Europe/Zurich', 24);

describe('cancelDeadline', () => {
	it('start minus hours, in the time zone of the appointment', () => {
		expect(deadline24h).toBe('2027-03-07T09:00:00.000Z');
	});

	it('no hours → no deadline', () => {
		expect(cancelDeadline('2027-03-08', '10:00', 'Europe/Zurich', null)).toBeUndefined();
		expect(cancelDeadline('2027-03-08', '10:00', 'Europe/Zurich', 0)).toBeUndefined();
	});

	it('H1: deadline across the DST change counts real hours', () => {
		// Appointment Mon 29.03.2027 10:00 summer time (08:00 UTC); 48 h before = Sat 08:00 UTC
		expect(cancelDeadline('2027-03-29', '10:00', 'Europe/Zurich', 48)).toBe(
			'2027-03-27T08:00:00.000Z'
		);
	});
});

describe('cancelTerms', () => {
	it('D1: within the deadline → free', () => {
		const terms = cancelTerms(
			booking({ cancelFreeUntil: deadline24h, price: 100, cancelFeePercent: 50 }),
			at('2027-03-05T12:00:00Z')
		);
		expect(terms.status).toBe('free');
		expect(terms.freeUntilLabel).toContain('07.03.2027');
	});

	it('D3: no deadline → always free until the start', () => {
		expect(cancelTerms(booking({ price: 100 }), at('2027-03-08T08:59:00Z')).status).toBe('free');
	});

	it('D4: after the deadline with fee → fee = percent × price', () => {
		const terms = cancelTerms(
			booking({ cancelFreeUntil: deadline24h, price: 100, cancelFeePercent: 50 }),
			at('2027-03-07T21:00:00Z')
		);
		expect(terms).toMatchObject({ status: 'fee', fee: 50, feePercent: 50, price: 100 });
	});

	it('D4: fee capped at 100 % and rounded to cents', () => {
		expect(
			cancelTerms(
				booking({ cancelFreeUntil: deadline24h, price: 99.9, cancelFeePercent: 150 }),
				at('2027-03-07T21:00:00Z')
			).fee
		).toBe(99.9);
		expect(
			cancelTerms(
				booking({ cancelFreeUntil: deadline24h, price: 99.9, cancelFeePercent: 33 }),
				at('2027-03-07T21:00:00Z')
			).fee
		).toBe(32.97);
	});

	it('D5: after the deadline without fee → contact', () => {
		expect(
			cancelTerms(booking({ cancelFreeUntil: deadline24h, price: 100 }), at('2027-03-07T21:00:00Z'))
				.status
		).toBe('contact');
	});

	it('D6: after the deadline without price → contact', () => {
		expect(
			cancelTerms(
				booking({ cancelFreeUntil: deadline24h, cancelFeePercent: 50 }),
				at('2027-03-07T21:00:00Z')
			).status
		).toBe('contact');
	});

	it('D7: appointment started → past', () => {
		expect(cancelTerms(booking({ price: 100 }), at('2027-03-08T09:00:00Z')).status).toBe('past');
	});
});
