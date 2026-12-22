<script lang="ts">
	/**
	 * Selection checkbox for admin tables (with AdminBulkActions, same `selection`).
	 * Row: `<AdminSelectBox {selection} value={id} {ids} />`
	 * Header («Alle auswählen»): `<AdminSelectBox {selection} {ids} />`
	 * `ids` = all selectable ids in display order (ranges: see selection.ts).
	 */
	import { _ } from '$lib/stores/i18n';
	import type { Selection } from './selection';

	export let selection: Selection;
	/** Row checkbox: id of this row */
	export let value: string | undefined = undefined;
	/** All selectable ids of the table, in display order */
	export let ids: string[] = [];
	/** Optional own label (default «Auswählen» / «Alle auswählen») */
	export let label = '';
	/** Optional form field name (e.g. for tests or forms that read the box) */
	export let name: string | undefined = undefined;

	$: isHeader = value === undefined;
	$: selected = $selection.selected;
	$: checked = isHeader
		? ids.length > 0 && ids.every((id) => selected.includes(id))
		: selected.includes(value!);
	$: indeterminate = isHeader && !checked && ids.some((id) => selected.includes(id));
	// «Bereich auswählen»: marks the row of the start box until the end is tapped
	$: rangeStart = !isHeader && $selection.rangeStart === value;

	function markRow(box: HTMLInputElement, on: boolean) {
		const update = (value: boolean) =>
			box.closest('tr')?.classList.toggle('admin-row-selected', value);
		update(on);
		return { update, destroy: () => update(false) };
	}

	// click (not change) carries shiftKey; `checked` of the box is already the new state here
	function onClick(e: MouseEvent) {
		const box = e.currentTarget as HTMLInputElement;
		if (isHeader) selection.all(ids, box.checked);
		else selection.click(ids, value!, box.checked, e.shiftKey);
		// The result can differ from the clicked state (range mode); Svelte only writes `checked`
		// when its own value changes → align the box itself
		const now = $selection.selected;
		box.checked = isHeader
			? ids.length > 0 && ids.every((id) => now.includes(id))
			: now.includes(value!);
	}

	// Shift+Space: not every browser sets shiftKey on the click it triggers → handle it here
	function onKeydown(e: KeyboardEvent) {
		if (isHeader || e.key !== ' ' || !e.shiftKey) return;
		e.preventDefault();
		selection.click(ids, value!, !selected.includes(value!), true);
	}
</script>

<input
	type="checkbox"
	class="admin-checkbox"
	{name}
	value={value ?? ''}
	aria-label={label || (isHeader ? $_('Alle auswählen') : $_('Auswählen'))}
	{checked}
	{indeterminate}
	disabled={isHeader && !ids.length}
	on:click={onClick}
	on:keydown={onKeydown}
	use:markRow={rangeStart}
/>
