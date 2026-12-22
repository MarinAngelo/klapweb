import { describe, expect, it } from 'vitest';
import { get } from 'svelte/store';
import { clickRow, createSelection, idRange, type SelectionState } from './selection';

const IDS = ['a', 'b', 'c', 'd', 'e'];
const state = (patch: Partial<SelectionState> = {}): SelectionState => ({
	selected: [],
	anchor: null,
	rangeMode: false,
	rangeStart: null,
	...patch
});

describe('Admin-Auswahl (AdminSelectBox / AdminBulkActions)', () => {
	it('S1: idRange in Tabellenreihenfolge, auch rückwärts', () => {
		expect(idRange(IDS, 'b', 'd')).toEqual(['b', 'c', 'd']);
		expect(idRange(IDS, 'd', 'b')).toEqual(['b', 'c', 'd']);
		expect(idRange(IDS, 'x', 'b')).toEqual([]);
	});

	it('S2: Klick ohne Shift wählt nur die Zeile und setzt den Anker', () => {
		const s = clickRow(state(), IDS, 'b', true, false);
		expect(s.selected).toEqual(['b']);
		expect(s.anchor).toBe('b');
	});

	it('S3: Shift-Klick wählt den Bereich vom Anker bis zur Zeile', () => {
		const s = clickRow(state({ selected: ['b'], anchor: 'b' }), IDS, 'd', true, true);
		expect([...s.selected].sort()).toEqual(['b', 'c', 'd']);
		expect(s.anchor).toBe('d');
	});

	it('S4: Shift-Klick zum Abwählen entfernt den Bereich, Rest bleibt', () => {
		const s = clickRow(
			state({ selected: ['a', 'b', 'c', 'd'], anchor: 'b' }),
			IDS,
			'c',
			false,
			true
		);
		expect([...s.selected].sort()).toEqual(['a', 'd']);
	});

	it('S5: Shift ohne Anker (z.B. nach «Alle auswählen») wirkt wie ein normaler Klick', () => {
		const s = clickRow(state(), IDS, 'c', true, true);
		expect(s.selected).toEqual(['c']);
	});

	it('S6: Bereich ohne Shift – Start, Ende (Zustand des Starts), Modus endet', () => {
		let s = clickRow(state({ rangeMode: true }), IDS, 'b', true, false);
		expect(s.selected).toEqual(['b']);
		expect(s.rangeStart).toBe('b');
		s = clickRow(s, IDS, 'e', true, false);
		expect([...s.selected].sort()).toEqual(['b', 'c', 'd', 'e']);
		expect(s.rangeMode).toBe(false);
		expect(s.rangeStart).toBeNull();
	});

	it('S8: «Alle auswählen» einer Tabelle lässt die Auswahl anderer Tabellen stehen', () => {
		const selection = createSelection();
		selection.all(['a', 'b'], true);
		selection.all(['c', 'd'], true);
		expect([...get(selection).selected].sort()).toEqual(['a', 'b', 'c', 'd']);
		selection.all(['a', 'b'], false);
		expect(get(selection).selected).toEqual(['c', 'd']);
	});

	it('S7: retain entfernt verschwundene Zeilen, clear setzt alles zurück', () => {
		const selection = createSelection();
		selection.all(IDS, true);
		selection.retain(['a', 'c']);
		expect(get(selection).selected).toEqual(['a', 'c']);
		selection.toggleRangeMode();
		selection.clear();
		expect(get(selection)).toEqual(state());
	});
});
