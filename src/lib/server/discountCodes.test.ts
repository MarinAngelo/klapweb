/**
 * Testplan Terminbuchung, B8–B10 (also used by the shop checkout): discount codes.
 */
import { describe, expect, it } from 'vitest';
import { checkDiscountCode, discountCodesFrom, discountedPrice } from './discountCodes';

const NOW = new Date('2027-03-01T12:00:00Z').getTime();
const codes = discountCodesFrom({
	discount_codes: [
		{ code: ' SOMMER10 ', discount_percent: 10 },
		{ code: 'ALT', discount_percent: 20, expiry_date: '2027-02-01' },
		{ code: 'BALD', discount_percent: 15, expiry_date: '2027-12-31' },
		{ code: '', discount_percent: 50 },
		{ code: 'NULL', discount_percent: 0 }
	]
});

describe('discountCodesFrom', () => {
	it('keeps only codes with text and percent > 0, trimmed', () => {
		expect(codes.map((c) => c.code)).toEqual(['SOMMER10', 'ALT', 'BALD']);
	});

	it('B10: no field / no codes → empty list (input hidden)', () => {
		expect(discountCodesFrom(null)).toEqual([]);
		expect(discountCodesFrom({})).toEqual([]);
	});
});

describe('checkDiscountCode', () => {
	it('B8: valid, case and spaces ignored', () => {
		expect(checkDiscountCode(codes, '  sommer10 ', NOW)).toEqual({
			ok: true,
			code: 'SOMMER10',
			percent: 10
		});
	});

	it('B8: code with a future expiry date is valid', () => {
		expect(checkDiscountCode(codes, 'bald', NOW)).toMatchObject({ ok: true, percent: 15 });
	});

	it('B9: unknown or empty code → invalid', () => {
		expect(checkDiscountCode(codes, 'FALSCH', NOW)).toEqual({ ok: false, reason: 'invalid' });
		expect(checkDiscountCode(codes, '', NOW)).toEqual({ ok: false, reason: 'invalid' });
		expect(checkDiscountCode(codes, null, NOW)).toEqual({ ok: false, reason: 'invalid' });
	});

	it('B9: expired code → expired', () => {
		expect(checkDiscountCode(codes, 'alt', NOW)).toEqual({ ok: false, reason: 'expired' });
	});
});

describe('discountedPrice', () => {
	it('rounds to whole cents', () => {
		expect(discountedPrice(100, 10)).toBe(90);
		expect(discountedPrice(99.9, 15)).toBe(84.92);
	});
});
