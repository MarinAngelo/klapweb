/**
 * Testplan Terminbuchung, section A (Einrichtung): working days + offers → bookable slots.
 * L1–L5: «Lücken füllen».
 */
import { describe, expect, it } from 'vitest';
import { expandArbeitstag, fillGaps } from './terminSlots';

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
			expandArbeitstag(workday({ startzeit: '9 Uhr' }), [offer('massage')], '2027-01-01')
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

describe('Zeitfelder (Startzeit, Endzeit, Pause)', () => {
	it('A14: Leerzeichen, nur Stunde und Punkt werden akzeptiert', () => {
		const slots = expandArbeitstag(
			workday({ startzeit: ' 8 ', endzeit: '12 ', pause_von: '9.30', pause_bis: ' 10:00' }),
			[offer('massage')],
			'2027-01-01'
		);
		expect(times(slots)).toEqual(['08:00', '08:30', '10:00', '10:30', '11:00']);
	});

	it('A15: ungültige Zeiten bleiben ungültig', () => {
		for (const startzeit of ['24', '8:7', '8 Uhr', '']) {
			expect(expandArbeitstag(workday({ startzeit }), [offer('massage')], '2027-01-01')).toEqual(
				[]
			);
		}
	});
});

describe('fillGaps («Lücken füllen»)', () => {
	// 09:00–18:00, interval 15, 50 + 10 min
	const day = (data: Record<string, unknown> = {}) =>
		workday({
			startzeit: '09:00',
			endzeit: '18:00',
			buchungsintervall: '15',
			fill_gaps: true,
			...data
		});
	const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
	// Free slots after bookings [start, end) in minutes (like overlapsBooking)
	const freeAfter = (
		slots: ReturnType<typeof expandArbeitstag>,
		bookings: [string, string][] = []
	) =>
		slots.filter(
			(s) =>
				!bookings.some(([b, e]) => toMin(s.uhrzeit) < toMin(e) && toMin(s.blockedUntil!) > toMin(b))
		);
	const expand = (
		data: Record<string, unknown> = {},
		offers = [offer('massage', { puffer_danach: 10 })]
	) => expandArbeitstag(day(data), offers, '2027-01-01');

	it('L1: Schalter aus → alle freien Zeiten', () => {
		const slots = expand({ fill_gaps: false });
		expect(fillGaps(slots)).toHaveLength(33);
	});

	it('L2: leerer Tag → nur volle Stunden (Raster der Belegung 60 Min.)', () => {
		expect(times(fillGaps(expand()))).toEqual([
			'09:00',
			'10:00',
			'11:00',
			'12:00',
			'13:00',
			'14:00',
			'15:00',
			'16:00',
			'17:00'
		]);
	});

	it('L3: Buchung 10:15–11:15 → direkt davor und danach, sonst im Raster ab den Abschnittsenden', () => {
		const result = times(fillGaps(freeAfter(expand(), [['10:15', '11:15']])));
		expect(result).toContain('09:15'); // ends at the booking
		expect(result).toContain('11:15'); // starts at the end of the booking
		expect(result).toContain('12:15');
		expect(result).toContain('17:00'); // end of the day
		expect(result).not.toContain('11:30');
		expect(result).not.toContain('11:45');
	});

	it('L4: Pause teilt den Tag in zwei Abschnitte', () => {
		const result = times(fillGaps(expand({ pause_von: '12:30', pause_bis: '13:30' })));
		expect(result).toContain('11:30'); // ends at the break
		expect(result).toContain('13:30'); // starts after the break
		expect(result).not.toContain('11:45');
	});

	it('L5: pro Angebot getrennt; Arbeitstag ohne Schalter unverändert', () => {
		const offers = [offer('massage', { puffer_danach: 10 }), offer('kurz', { dauer: 30 })];
		const withGaps = expandArbeitstag(
			day({ angebote: [{ angebot: { uid: 'massage' } }, { angebot: { uid: 'kurz' } }] }),
			offers,
			'2027-01-01'
		);
		const other = expandArbeitstag(workday({}, 'anderer'), offers, '2027-01-01');
		const result = fillGaps([...withGaps, ...other]);
		const kurz = times(result.filter((s) => s.baseUid === 'tag' && s.angebotId === 'kurz'));
		expect(kurz).toEqual([
			'09:00',
			'09:30',
			'10:00',
			'10:30',
			'11:00',
			'11:30',
			'12:00',
			'12:30',
			'13:00',
			'13:30',
			'14:00',
			'14:30',
			'15:00',
			'15:30',
			'16:00',
			'16:30',
			'17:00',
			'17:30'
		]);
		expect(result.filter((s) => s.baseUid === 'anderer')).toHaveLength(other.length);
	});
});
