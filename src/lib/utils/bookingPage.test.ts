import { describe, expect, it } from 'vitest';
import { bookingHref } from './bookingPage';

describe('bookingHref', () => {
	it('adds the offer as ?angebot=', () => {
		expect(bookingHref('/termine', 'massage-60')).toBe('/termine?angebot=massage-60');
		expect(bookingHref('/termine?x=1', 'a b')).toBe('/termine?x=1&angebot=a%20b');
	});

	it('without offer → booking page only; without page → empty', () => {
		expect(bookingHref('/termine', null)).toBe('/termine');
		expect(bookingHref('', 'massage-60')).toBe('');
	});
});
