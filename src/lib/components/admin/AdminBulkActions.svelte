<script lang="ts">
	/**
	 * Bulk actions for admin tables: «n ausgewählt» + action select + «Ausführen» +
	 * «Bereich auswählen» (range without Shift, for phones). Same `selection` as the table's
	 * AdminSelectBox checkboxes (createSelection() in selection.ts).
	 * Posts the form action `formAction` with fields `action` and `ids` (JSON array) in the
	 * background (use:enhance), asks for confirmation first (action.confirm, {n} = count).
	 * New actions: add an entry to `actions` and handle it in the server action.
	 */
	import { enhance } from '$app/forms';
	import { createEventDispatcher } from 'svelte';
	import { _ } from '$lib/stores/i18n';
	import type { Selection } from './selection';

	export let selection: Selection;
	export let actions: { value: string; label: string; confirm?: string }[];
	/** Form action, e.g. '?/bulk' */
	export let formAction: string;

	const dispatch = createEventDispatcher<{ done: void }>();
	let action = '';

	$: chosen = actions.find((a) => a.value === action);
	$: selectedIds = $selection.selected;
</script>

<form
	method="POST"
	action={formAction}
	class="admin-bulk"
	use:enhance={({ formData, cancel }) => {
		if (!chosen || !selectedIds.length) return cancel();
		if (chosen.confirm && !confirm(chosen.confirm.replace('{n}', String(selectedIds.length)))) {
			return cancel();
		}
		formData.set('action', chosen.value);
		formData.set('ids', JSON.stringify(selectedIds));
		return async ({ update }) => {
			await update();
			action = '';
			selection.clear();
			dispatch('done');
		};
	}}
>
	<span class="admin-muted">
		{#if $selection.rangeMode}
			{$_($selection.rangeStart === null ? 'Startpunkt antippen' : 'Endpunkt antippen')}
		{:else}
			{selectedIds.length} {$_('ausgewählt')}
		{/if}
	</span>
	<select bind:value={action} class="admin-input admin-input-sm w-auto" aria-label={$_('Aktion')}>
		<option value="">{$_('Aktion wählen …')}</option>
		{#each actions as a}
			<option value={a.value}>{a.label}</option>
		{/each}
	</select>
	<button type="submit" class="admin-btn admin-btn-sm" disabled={!action || !selectedIds.length}>
		{$_('Ausführen')}
	</button>
	<button
		type="button"
		class="admin-btn admin-btn-sm"
		class:admin-btn-toggle-on={$selection.rangeMode}
		title={$_('Bereich ohne Shift-Taste auswählen: ersten und letzten Eintrag antippen')}
		on:click={() => selection.toggleRangeMode()}
	>
		{$_($selection.rangeMode ? 'Auswahlmodus beenden' : 'Bereich auswählen')}
	</button>
</form>
