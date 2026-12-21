/**
 * Testplan Terminbuchung, O1–O12: hints «Mehr Termine pro Tag möglich» in the admin
 * (src/lib/terminOptimierung.js).
 */
import { describe, expect, it } from 'vitest';
import {
	dayCapacity,
	intervalAdvice,
	intervalHints,
	idleMinutes,
	optimizationHints,
	suggestImprovements
} from './terminOptimierung.js';

// 09:00–18:00, no break
const day = (over: Record<string, number | null> = {}) => ({
	start: 540,
	end: 1080,
	interval: 15,
	duration: 50,
	buffer: 10,
	pauseStart: null,
	pauseEnd: null,
	...over
});

describe('dayCapacity', () => {
	it('O1: 50 + 10 Min., Intervall 15 → 9 Termine, nichts ungenutzt', () => {
		expect(dayCapacity(day())).toBe(9);
		expect(idleMinutes(day())).toBe(0);
	});

	it('O2: 60 + 10 Min., Intervall 15 → 7 Termine, 5 Min. ungenutzt pro Termin', () => {
		const s = day({ duration: 60 });
		expect(dayCapacity(s)).toBe(7);
		expect(idleMinutes(s)).toBe(5);
	});

	it('O3: Pause 12–13 überspringt die Anfangszeiten, die hineinragen', () => {
		expect(dayCapacity(day({ pauseStart: 720, pauseEnd: 780 }))).toBe(8);
	});
});

describe('suggestImprovements', () => {
	it('O4: günstige Einstellungen → keine Vorschläge', () => {
		expect(suggestImprovements(day())).toEqual([]);
	});

	it('O5: 60 + 10 → Dauer 50 bringt 2 Termine mehr; Puffer unter 5 Min. nie vorgeschlagen', () => {
		const result = suggestImprovements(day({ duration: 60 }));
		expect(result.map((r) => [r.key, r.params.neu, r.gain])).toEqual([
			['«Dauer» {neu} statt {alt} Min.', 50, 2]
		]);
		// 55 + 15 at interval 15 → buffer 5 fills whole intervals (60)
		expect(suggestImprovements(day({ duration: 55, buffer: 15 }))[0]).toMatchObject({
			key: '«Puffer danach» {neu} statt {alt} Min.',
			params: { neu: 5, alt: 15 }
		});
	});

	it('O6: Intervall 60 bei 30-Min.-Angebot → Intervall 30 (gleich viele wie 15, weniger Lücken)', () => {
		const result = suggestImprovements(day({ interval: 60, duration: 30, buffer: 0 }));
		expect(result[0]).toMatchObject({
			key: '«Buchungsintervall» {neu} statt {alt} Min.',
			params: { neu: 30, alt: 60 },
			target: 'arbeitstag',
			capacity: 18,
			gain: 9
		});
	});

	it('O7: Pause verschieben bzw. Endzeit später', () => {
		// 09:00–17:00, 60 Min., Intervall 60: Pause 12:30–13:30 trifft zwei Termine → 12:00–13:00
		const pause = suggestImprovements(
			day({ end: 1020, interval: 60, duration: 60, buffer: 0, pauseStart: 750, pauseEnd: 810 })
		);
		expect(pause).toEqual([
			expect.objectContaining({
				key: '«Pause» {neu} statt {alt}',
				params: { neu: '12:00–13:00', alt: '12:30–13:30' },
				capacity: 7,
				gain: 1
			})
		]);
		// 09:00–17:50 mit 50 + 10 → 8 Termine, Endzeit 18:00 → 9
		const end = suggestImprovements(day({ end: 1070 }));
		expect(end).toEqual([
			expect.objectContaining({
				key: '«Endzeit» {neu} statt {alt}',
				params: { neu: '18:00', alt: '17:50' }
			})
		]);
	});
});

describe('optimizationHints', () => {
	const offer = {
		id: 'o1',
		uid: 'massage',
		data: { titel: 'Massage', dauer: 60, puffer_danach: 10 }
	};
	const workday = (id: string, data: Record<string, unknown> = {}) => ({
		id,
		uid: id,
		data: {
			bezeichnung: `Tag ${id}`,
			datum: '2027-01-04',
			startzeit: '09:00',
			endzeit: '18:00',
			buchungsintervall: '15',
			wiederholung: 'Wöchentlich',
			angebote: [{ angebot: { uid: 'massage' } }],
			...data
		}
	});

	it('O8: gleiche Einstellungen an mehreren Tagen → ein Hinweis, abgelaufene Serien ignoriert', () => {
		const hints = optimizationHints(
			[
				workday('mo'),
				workday('di'),
				workday('alt', { wiederholung: 'Keine', datum: '2026-01-01' })
			],
			[offer],
			'2027-01-01'
		);
		expect(hints).toHaveLength(1);
		expect(hints[0].workdays.map((w) => w.label)).toEqual(['Tag mo', 'Tag di']);
		expect(hints[0].capacity).toBe(7);
		expect(hints[0].idle).toBe(5);
	});
});

describe('intervalAdvice', () => {
	const offer = (titel: string, duration: number, buffer = 0) => ({
		id: titel,
		titel,
		duration,
		buffer
	});
	const keys = (result: ReturnType<typeof intervalAdvice>) =>
		result.suggestions.map((r) => [r.key, r.params.neu]);

	it('O9: nur 50 + 10 bei Intervall 15 → Intervall 60', () => {
		const result = intervalAdvice(day(), [offer('Massage', 50, 10)]);
		expect(result.unit).toBe(60);
		expect(keys(result)).toEqual([
			['«Buchungsintervall» {neu} statt {alt} Min.: keine Lücken zwischen Buchungen', 60]
		]);
	});

	it('O10: 60 + 90 bei Intervall 15 → Intervall 30; bei Intervall 30 kein Hinweis', () => {
		const offers = [offer('Kurz', 60), offer('Lang', 90)];
		expect(keys(intervalAdvice(day(), offers))).toEqual([
			['«Buchungsintervall» {neu} statt {alt} Min.: keine Lücken zwischen Buchungen', 30]
		]);
		expect(intervalAdvice(day({ interval: 30 }), offers).suggestions).toEqual([]);
	});

	it('O11: 75 Min. verhindert Intervall 30 bei 60 + 90 → Dauer 60', () => {
		const result = intervalAdvice(day(), [
			offer('Kurz', 60),
			offer('Lang', 90),
			offer('Mittel', 65, 10)
		]);
		expect(result.unit).toBe(15);
		expect(result.suggestions).toEqual([
			expect.objectContaining({
				params: expect.objectContaining({ titel: 'Mittel', intervall: 30, neu: 50, alt: 65 }),
				target: 'angebot'
			})
		]);
	});

	it('O12: grösseres Intervall nur, wenn kein Termin verloren geht', () => {
		// 09:00–17:45, Pause 12:15–13:15: Intervall 15 → 7 Termine, Intervall 60 → 6
		const s = day({ end: 1065, pauseStart: 735, pauseEnd: 795 });
		expect(intervalAdvice(s, [offer('Massage', 50, 10)]).suggestions).toEqual([]);
	});

	it('intervalHints: gleiche Arbeitstage zusammengefasst', () => {
		const offers = [
			{ id: 'o1', uid: 'm', data: { titel: 'Massage', dauer: 50, puffer_danach: 10 } }
		];
		const workday = (id: string) => ({
			id,
			uid: id,
			data: {
				bezeichnung: id,
				datum: '2027-01-04',
				startzeit: '09:00',
				endzeit: '18:00',
				buchungsintervall: '15',
				wiederholung: 'Wöchentlich',
				angebote: [{ angebot: { uid: 'm' } }]
			}
		});
		const hints = intervalHints([workday('Mo'), workday('Di')], offers, '2027-01-01');
		expect(hints).toHaveLength(1);
		expect(hints[0].workdays.map((w) => w.label)).toEqual(['Mo', 'Di']);
		expect(hints[0].offers).toEqual([{ id: 'o1', titel: 'Massage', occupy: 60 }]);
	});
});
