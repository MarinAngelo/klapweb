/**
 * Testplan Terminbuchung, F4: invoice lines of a booking (discount as its own line).
 */
import { describe, expect, it } from 'vitest';
import type { BookingRecord } from './bookings';
import { bookingInvoiceItems } from './bookingInvoices';

const booking = (extra: Partial<BookingRecord>) =>
	({
		id: 'b1',
		titel: 'Massage',
		datum: '2027-03-08',
		uhrzeit: '10:00',
		...extra
	}) as BookingRecord;

describe('bookingInvoiceItems', () => {
	it('without discount: one line at the price', () => {
		expect(bookingInvoiceItems(booking({ price: 120 }), 'Mo, 08.03.2027')).toEqual([
			{ description: 'Massage – Mo, 08.03.2027', quantity: 1, unitPrice: 120 }
		]);
	});

	it('F4: with discount: full price + negative discount line, total = price after discount', () => {
		const items = bookingInvoiceItems(
			booking({
				price: 108,
				priceBeforeDiscount: 120,
				discountCode: 'SOMMER10',
				discountPercent: 10
			}),
			'Mo, 08.03.2027'
		);
		expect(items).toEqual([
			{ description: 'Massage – Mo, 08.03.2027', quantity: 1, unitPrice: 120 },
			{ description: 'Rabatt SOMMER10 (-10%)', quantity: 1, unitPrice: -12 }
		]);
		expect(items.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0)).toBe(108);
	});
});
