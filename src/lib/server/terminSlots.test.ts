/**
 * Testplan Terminbuchung, section A (Einrichtung): working days + offers → bookable slots.
 */
import { describe, expect, it } from 'vitest';
import { expandArbeitstag } from './terminSlots';

const offer = (uid: string, data: Record<string, unknown> = {}) => ({
	uid,
	data: { titel: uid, dauer: 50, aktiv: true, ...data }
});

const workday = (data: Record<string, unknown>, uid = 'tag') => ({
	uid,
	data: {
		datum: '2027-03-01',
		startzeit: '08:00',
		endzeit: '12:00',
		buchungsintervall: 30,
		angebote: [{ angebot: { uid: 'massage' } }],
		...data
	}
});

const times = (slots: { uhrzeit: string }[]) => slots.map((s) => s.uhrzeit);
const dates = (slots: { datum: string }[]) => [...new Set(slots.map((s) => s.datum))];

describe('expandArbeitstag', () => {
	it('A1: slots every interval, last one ends before the end time', () => {
		const slots = expandArbeitstag(workday({}), [offer('massage')], '2027-01-01');
		expect(times(slots)).toEqual(['08:00', '08:30', '09:00', '09:30', '10:00', '10:30', '11:00']);
		expect(slots.at(-1)?.endzeit).toBe('11:50');
		expect(slots[0].id).toBe('tag_2027-03-01_massage_0800');
	});

	it('A3: buffer after the offer counts against the end time and blocks', () => {
		const slots = expandArbeitstag(
			workday({}),
			[offer('massage', { puffer_danach: 20 })],
			'2027-01-01'
		);
		// 50 + 20 = 70 min → last start 10:30 (ends 11:40 incl. buffer), 11:00 would end 12:10
		expect(times(slots).at(-1)).toBe('10:30');
		expect(slots[0].blockedUntil).toBe('09:10');
	});

	it('A4: no slot overlaps the break', () => {
		const slots = expandArbeitstag(
			workday({ pause_von: '10:00', pause_bis: '10:30' }),
			[offer('massage')],
			'2027-01-01'
		);
		// 09:30 would end 10:20 (in the break), 10:00 starts in it
		expect(times(slots)).toEqual(['08:00', '08:30', '09:00', '10:30', '11:00']);
	});

	it('A5: several offers on one day → slots for each', () => {
		const slots = expandArbeitstag(
			workday({ angebote: [{ angebot: { uid: 'massage' } }, { angebot: { uid: 'kurz' } }] }),
			[offer('massage'), offer('kurz', { dauer: 25 })],
			'2027-01-01'
		);
		expect(new Set(slots.map((s) => s.angebotId))).toEqual(new Set(['massage', 'kurz']));
	});

	it('A6: weekly repetition until a date includes that date', () => {
		const slots = expandArbeitstag(
			workday({ wiederholung: 'Wöchentlich', wiederholung_bis: '2027-03-22' }),
			[offer('massage')],
			'2027-01-01'
		);
		expect(dates(slots)).toEqual(['2027-03-01', '2027-03-08', '2027-03-15', '2027-03-22']);
	});

	it('A7: «Anzahl Wiederholungen» = number of days in total', () => {
		const slots = expandArbeitstag(
			workday({ wiederholung: 'Täglich', wiederholung_anzahl: 3 }),
			[offer('massage')],
			'2027-01-01'
		);
		expect(dates(slots)).toEqual(['2027-03-01', '2027-03-02', '2027-03-03']);
	});

	it('A7: «Wiederholen bis» has priority over «Anzahl Wiederholungen»', () => {
		const slots = expandArbeitstag(
			workday({ wiederholung: 'Täglich', wiederholung_anzahl: 10, wiederholung_bis: '2027-03-02' }),
			[offer('massage')],
			'2027-01-01'
		);
		expect(dates(slots)).toEqual(['2027-03-01', '2027-03-02']);
	});

	it('monthly repetition keeps the day of the month, clamped to the last day', () => {
		const slots = expandArbeitstag(
			workday({ datum: '2027-01-31', wiederholung: 'Monatlich', wiederholung_anzahl: 3 }),
			[offer('massage')],
			'2027-01-01'
		);
		expect(dates(slots)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31']);
	});

	it('days before «fromDate» are left out', () => {
		const slots = expandArbeitstag(
			workday({ wiederholung: 'Täglich', wiederholung_anzahl: 3 }),
			[offer('massage')],
			'2027-03-02'
		);
		expect(dates(slots)).toEqual(['2027-03-02', '2027-03-03']);
	});

	it('A8: offer without duration → no slots', () => {
		expect(
			expandArbeitstag(workday({}), [offer('massage', { dauer: null })], '2027-01-01')
		).toEqual([]);
	});

	it('A9: inactive offer → no slots', () => {
		expect(
			expandArbeitstag(workday({}), [offer('massage', { aktiv: false })], '2027-01-01')
		).toEqual([]);
	});

	it('A10: no offer linked → no slots', () => {
		expect(expandArbeitstag(workday({ angebote: [] }), [offer('massage')], '2027-01-01')).toEqual(
			[]
		);
	});

	it('A11: invalid or reversed times → no slots', () => {
		expect(
			expandArbeitstag(workday({ startzeit: '9.00' }), [offer('massage')], '2027-01-01')
		).toEqual([]);
		expect(
			expandArbeitstag(
				workday({ startzeit: '12:00', endzeit: '08:00' }),
				[offer('massage')],
				'2027-01-01'
			)
		).toEqual([]);
	});

	it('A13: duration + buffer longer than the window → no slots', () => {
		expect(
			expandArbeitstag(
				workday({ endzeit: '09:00' }),
				[offer('massage', { dauer: 50, puffer_danach: 20 })],
				'2027-01-01'
			)
		).toEqual([]);
	});

	it('B7: price only when the offer has one', () => {
		expect(
			expandArbeitstag(workday({}), [offer('massage')], '2027-01-01')[0].preis
		).toBeUndefined();
		expect(
			expandArbeitstag(workday({}), [offer('massage', { preis: 120 })], '2027-01-01')[0].preis
		).toBe(120);
	});

	it('H1: same local times across the DST change (29.03.2027)', () => {
		const slots = expandArbeitstag(
			workday({ datum: '2027-03-27', wiederholung: 'Täglich', wiederholung_anzahl: 3 }),
			[offer('massage')],
			'2027-01-01'
		);
		for (const day of ['2027-03-27', '2027-03-28', '2027-03-29']) {
			expect(slots.filter((s) => s.datum === day)[0].uhrzeit).toBe('08:00');
		}
	});
});
