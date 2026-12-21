/**
 * Testplan Terminbuchung, A8–A13: hints in the admin («Mögliche Ursachen in Prismic»)
 * and «Inhalte prüfen» when a working day produces no slots.
 */
import { describe, expect, it } from 'vitest';
import { diagnoseAngebot, diagnoseArbeitstag, formatProblem } from './terminDiagnose.js';

const offer = (uid: string, data: Record<string, unknown> = {}) => ({
	uid,
	id: `id-${uid}`,
	data: { titel: `Titel ${uid}`, dauer: 50, aktiv: true, ...data }
});
const workday = (data: Record<string, unknown> = {}) => ({
	data: {
		datum: '2027-03-01',
		startzeit: '08:00',
		endzeit: '12:00',
		angebote: [{ angebot: { uid: 'massage' } }],
		...data
	}
});
const keys = (w: unknown, offers: unknown[], today = '2027-01-01') =>
	diagnoseArbeitstag(w, offers, today).map((p: { key: string }) => p.key);

describe('diagnoseArbeitstag', () => {
	it('valid working day → no problems', () => {
		expect(keys(workday(), [offer('massage')])).toEqual([]);
	});

	it('A8: offer without duration', () => {
		expect(keys(workday(), [offer('massage', { dauer: null })])).toEqual([
			'Angebot «{titel}»: «Dauer (Minuten)» fehlt'
		]);
	});

	it('A9: inactive offer', () => {
		expect(keys(workday(), [offer('massage', { aktiv: false })])).toEqual([
			'Angebot «{titel}» ist nicht aktiv'
		]);
	});

	it('linked offer not published', () => {
		expect(keys(workday(), [])).toEqual(['Angebot «{titel}» ist nicht veröffentlicht']);
	});

	it('A10: no offer linked', () => {
		expect(keys(workday({ angebote: [] }), [offer('massage')])).toEqual([
			'Kein «Buchbares Angebot» verknüpft'
		]);
	});

	it('A11: wrong time format / end before start / no date', () => {
		expect(keys(workday({ startzeit: '9 Uhr' }), [offer('massage')])).toEqual([
			'«Startzeit» oder «Endzeit» fehlt oder ist nicht im Format HH:MM'
		]);
		expect(keys(workday({ startzeit: '12:00', endzeit: '08:00' }), [offer('massage')])).toEqual([
			'«Endzeit» liegt nicht nach der «Startzeit»'
		]);
		expect(keys(workday({ datum: '' }), [offer('massage')])).toContain('Datum fehlt');
	});

	it('A12: expired series, with the last day', () => {
		const problems = diagnoseArbeitstag(
			workday({ wiederholung: 'Wöchentlich', wiederholung_bis: '2027-02-01', datum: '2027-01-04' }),
			[offer('massage')],
			'2027-03-01'
		);
		expect(problems).toEqual([
			{ key: 'Die Serie ist abgelaufen (letzter Tag {datum})', params: { datum: '2027-02-01' } }
		]);
	});

	it('A12: series by count — last day = start + (count − 1) steps', () => {
		const problems = diagnoseArbeitstag(
			workday({ wiederholung: 'Täglich', wiederholung_anzahl: 3, datum: '2027-01-01' }),
			[offer('massage')],
			'2027-01-04'
		);
		expect(problems[0]?.params).toEqual({ datum: '2027-01-03' });
		expect(
			diagnoseArbeitstag(
				workday({ wiederholung: 'Täglich', wiederholung_anzahl: 3, datum: '2027-01-01' }),
				[offer('massage')],
				'2027-01-03'
			)
		).toEqual([]);
	});

	it('A12: monthly series from the 31st ends on the last day like the slots (28.02.)', () => {
		const w = workday({ datum: '2027-01-31', wiederholung: 'Monatlich', wiederholung_anzahl: 2 });
		expect(diagnoseArbeitstag(w, [offer('massage')], '2027-03-01')[0]?.params).toEqual({
			datum: '2027-02-28'
		});
	});

	it('A13: duration + buffer do not fit', () => {
		const problems = diagnoseArbeitstag(
			workday({ endzeit: '09:00' }),
			[offer('massage', { puffer_danach: 20 })],
			'2027-01-01'
		);
		expect(problems).toEqual([
			{
				key: 'Angebot «{titel}»: Dauer + Puffer ({minuten} Min.) passen nicht ins Zeitfenster',
				params: { titel: 'Titel massage', minuten: 70 }
			}
		]);
	});

	it('formatProblem fills the placeholders', () => {
		expect(formatProblem('Angebot «{titel}» ({minuten} Min.)', { titel: 'X', minuten: 70 })).toBe(
			'Angebot «X» (70 Min.)'
		);
	});
});

describe('diagnoseAngebot', () => {
	it('offer linked by a current working day → fine', () => {
		expect(diagnoseAngebot(offer('massage'), [workday()], '2027-01-01')).toEqual([]);
	});

	it('offer without current working day → hint', () => {
		expect(diagnoseAngebot(offer('massage'), [workday()], '2027-04-01')).toHaveLength(1);
		expect(diagnoseAngebot(offer('massage'), [], '2027-01-01')).toHaveLength(1);
	});

	it('inactive offer is not reported', () => {
		expect(diagnoseAngebot(offer('massage', { aktiv: false }), [], '2027-01-01')).toEqual([]);
	});
});
