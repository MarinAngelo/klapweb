<script lang="ts">
	/**
	 * Selection checkbox for admin tables with AdminBulkActions.
	 * Row: `<AdminSelectBox bind:selected value={id} />`
	 * Header («Alle auswählen»): `<AdminSelectBox bind:selected ids={allIds} />`
	 */
	import { _ } from '$lib/stores/i18n';

	export let selected: string[] = [];
	/** Row checkbox: id of this row */
	export let value: string | undefined = undefined;
	/** Header checkbox: all selectable ids of the table */
	export let ids: string[] = [];

	$: isHeader = value === undefined;
	$: checked = isHeader
		? ids.length > 0 && ids.every((id) => selected.includes(id))
		: selected.includes(value!);
	$: indeterminate = isHeader && !checked && ids.some((id) => selected.includes(id));

	function toggle(e: Event) {
		const on = (e.currentTarget as HTMLInputElement).checked;
		if (isHeader) selected = on ? [...ids] : [];
		else selected = on ? [...selected, value!] : selected.filter((id) => id !== value);
	}
</script>

<input
	type="checkbox"
	class="admin-checkbox"
	aria-label={isHeader ? $_('Alle auswählen') : $_('Auswählen')}
	{checked}
	{indeterminate}
	disabled={isHeader && !ids.length}
	on:change={toggle}
/>
