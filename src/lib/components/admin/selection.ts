/**
 * Selection of an admin table, shared by AdminSelectBox (checkboxes) and AdminBulkActions
 * (action bar, «Bereich auswählen»). One per table: `const selection = createSelection();`
 *
 * Ranges: Shift+click / Shift+Space sets every row between the last clicked one (anchor) and
 * the clicked one to the new state of the clicked box. Without Shift (phone, tablet): «Bereich
 * auswählen» → first tap = start, second tap = end (range gets the state of the start row).
 */
import { get, writable } from 'svelte/store';

export type SelectionState = {
	selected: string[];
	/** Last clicked row (anchor for Shift ranges) */
	anchor: string | null;
	/** «Bereich auswählen» active (range without Shift) */
	rangeMode: boolean;
	/** Start row of the range in rangeMode, null = waiting for the start */
	rangeStart: string | null;
};

const EMPTY: SelectionState = { selected: [], anchor: null, rangeMode: false, rangeStart: null };

/** Ids from `from` to `to` (both included) in the order of `ids`; [] if one is missing */
export function idRange(ids: string[], from: string, to: string): string[] {
	const a = ids.indexOf(from);
	const b = ids.indexOf(to);
	if (a < 0 || b < 0) return [];
	return ids.slice(Math.min(a, b), Math.max(a, b) + 1);
}

/** Pure: new state after a click on the box of `id` (`on` = new state of that box) */
export function clickRow(
	state: SelectionState,
	ids: string[],
	id: string,
	on: boolean,
	shift: boolean
): SelectionState {
	const set = (range: string[], value: boolean) => {
		const rest = state.selected.filter((x) => !range.includes(x));
		return value ? [...rest, ...range] : rest;
	};
	if (state.rangeMode) {
		if (state.rangeStart === null || !ids.includes(state.rangeStart)) {
			return { ...state, selected: set([id], on), rangeStart: id, anchor: id };
		}
		const value = state.selected.includes(state.rangeStart);
		const range = idRange(ids, state.rangeStart, id);
		return { selected: set(range, value), anchor: id, rangeMode: false, rangeStart: null };
	}
	const range = shift && state.anchor !== null ? idRange(ids, state.anchor, id) : [];
	return { ...state, selected: set(range.length ? range : [id], on), anchor: id };
}

export function createSelection() {
	const store = writable<SelectionState>({ ...EMPTY });
	return {
		subscribe: store.subscribe,
		click: (ids: string[], id: string, on: boolean, shift: boolean) =>
			store.update((s) => clickRow(s, ids, id, on, shift)),
		/**
		 * Header box: adds or removes all of `ids` (the rows of its table); other tables of the same
		 * selection keep their rows
		 */
		all: (ids: string[], on: boolean) =>
			store.update((s) => {
				const rest = s.selected.filter((id) => !ids.includes(id));
				return { ...s, selected: on ? [...rest, ...ids] : rest, anchor: null, rangeStart: null };
			}),
		clear: () => store.set({ ...EMPTY }),
		toggleRangeMode: () =>
			store.update((s) => ({ ...s, rangeMode: !s.rangeMode, rangeStart: null })),
		/** Drops selected ids that are no longer in the table (after reload, filter) */
		retain: (ids: string[]) => {
			const s = get(store);
			if (s.selected.every((id) => ids.includes(id))) return;
			store.set({ ...s, selected: s.selected.filter((id) => ids.includes(id)) });
		}
	};
}

export type Selection = ReturnType<typeof createSelection>;
