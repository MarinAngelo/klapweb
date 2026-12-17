<script lang="ts">
	import type { ActionData, PageData } from './$types';
	import { enhance } from '$app/forms';
	import AdminHeader from '$lib/components/admin/AdminHeader.svelte';
	import AdminInput from '$lib/components/admin/AdminInput.svelte';
	import { _ } from '$lib/stores/i18n';
	export let data: PageData;
	export let form: ActionData;

	type Row = { code: string; percent: number | null; expiresAt: string };
	const toRows = (codes: PageData['codes']): Row[] =>
		codes.map((c) => ({ code: c.code, percent: c.percent, expiresAt: c.expiresAt ?? '' }));

	let rows: Row[] = toRows(data.codes);
	// After saving: list as stored (cleaned) by the server
	$: if (form && 'saved' in form) rows = toRows(data.codes);

	$: formError = form && 'error' in form ? (form as { error: string; row: number | null }) : null;
	$: updatedAt = data.updatedAt
		? new Date(data.updatedAt).toLocaleString('de-CH', { dateStyle: 'medium', timeStyle: 'short' })
		: '';
	$: today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Zurich' }).format(new Date());

	function addRow() {
		rows = [...rows, { code: '', percent: null, expiresAt: '' }];
	}
	function removeRow(index: number) {
		rows = rows.filter((_, i) => i !== index);
	}
</script>

<svelte:head><title>{$_('Rabatt-Codes')}</title></svelte:head>

<div class="admin-container">
	<AdminHeader title="🏷️ {$_('Rabatt-Codes')}" count={rows.filter((r) => r.code).length} />

	<section class="admin-card">
		{#if data.loadError}
			<p class="admin-notice admin-notice-error">
				{$_('Die Rabatt-Codes konnten nicht geladen werden.')}
			</p>
		{:else if data.source === 'prismic'}
			<p class="admin-notice admin-notice-warn">
				{$_(
					'Diese Codes stehen noch in Prismic (Einstellungen › Rechnungen › «Rabatt-Codes»), wo sie öffentlich lesbar sind. Speichere sie hier und leere danach die Liste in Prismic.'
				)}
			</p>
		{:else if data.source === 'admin' && data.prismicFilled}
			<p class="admin-notice admin-notice-warn">
				{$_(
					'In Prismic stehen noch alte Rabatt-Codes (Einstellungen › Rechnungen). Sie gelten nicht mehr, sind aber öffentlich lesbar: Leere die Liste und veröffentliche die Einstellungen.'
				)}
			</p>
		{/if}
		<p class="admin-intro">
			{$_(
				'Gelten für den Online-Shop und die Terminbuchung. Gross-/Kleinschreibung spielt keine Rolle; ein Code mit Ablaufdatum gilt bis und mit diesem Tag.'
			)}
			{#if updatedAt}<span class="admin-muted">{$_('Geändert am')} {updatedAt}</span>{/if}
		</p>

		{#if form && 'saved' in form}
			<p class="admin-notice admin-notice-ok">{$_('Rabatt-Codes gespeichert.')}</p>
		{/if}
		{#if formError}
			<p class="admin-notice admin-notice-error">
				{#if formError.row}{$_('Zeile')} {formError.row}:
				{/if}{$_(formError.error)}
			</p>
		{/if}

		<form
			method="POST"
			action="?/save"
			use:enhance={() =>
				async ({ update }) =>
					update({ reset: false })}
		>
			<input type="hidden" name="codes" value={JSON.stringify(rows)} />
			{#if rows.length}
				<div class="admin-table-wrap">
					<table class="admin-table">
						<thead>
							<tr>
								<th>{$_('Code')}</th>
								<th>{$_('Rabatt (%)')}</th>
								<th>{$_('Gültig bis (optional)')}</th>
								<th></th>
							</tr>
						</thead>
						<tbody>
							{#each rows as row, i (i)}
								<tr class:admin-row-muted={row.expiresAt && row.expiresAt < today}>
									<td>
										<AdminInput
											id="code-{i}"
											label={$_('Code')}
											hideLabel
											small
											bind:value={row.code}
											placeholder="SOMMER10"
										/>
									</td>
									<td>
										<AdminInput
											id="percent-{i}"
											label={$_('Rabatt (%)')}
											hideLabel
											small
											type="number"
											min={1}
											max={100}
											step="any"
											bind:value={row.percent}
										/>
									</td>
									<td>
										<AdminInput
											id="expires-{i}"
											label={$_('Gültig bis (optional)')}
											hideLabel
											small
											type="date"
											bind:value={row.expiresAt}
										/>
									</td>
									<td>
										<button
											type="button"
											class="admin-btn admin-btn-danger-outline admin-btn-sm"
											on:click={() => removeRow(i)}>{$_('Entfernen')}</button
										>
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{:else}
				<p class="admin-empty">
					{$_('Keine Rabatt-Codes. Ohne Codes erscheint kein Eingabefeld auf der Website.')}
				</p>
			{/if}
			<div class="mt-4 flex flex-wrap gap-3">
				<button type="button" class="admin-btn" on:click={addRow}>+ {$_('Code hinzufügen')}</button>
				<button type="submit" class="admin-btn admin-btn-primary" disabled={data.loadError}
					>{$_('Speichern')}</button
				>
			</div>
		</form>
	</section>
</div>
