<script lang="ts">
	import type { ActionData, PageData } from './$types';
	import AdminHeader from '$lib/components/admin/AdminHeader.svelte';
	import AdminBulkActions from '$lib/components/admin/AdminBulkActions.svelte';
	import AdminSelectBox from '$lib/components/admin/AdminSelectBox.svelte';
	import { createSelection } from '$lib/components/admin/selection';
	import { _ } from '$lib/stores/i18n';
	export let data: PageData;
	export let form: ActionData;

	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '@sveltejs/kit';

	// Column headers are i18n keys
	$: cols = [
		'Datum',
		'Name',
		'E-Mail',
		'Firma',
		'Adresse',
		'Sprache',
		'Quelle',
		...(data.showPackage ? ['Hat ein Paket', 'CMS-URL', 'CMS-Benutzername'] : []),
		''
	];

	// Bulk actions: delete, language, «Hat ein Paket»
	const selection = createSelection();
	$: customerIds = data.customers.map((c) => c.id);
	$: selection.retain(customerIds);
	$: bulkActions = [
		...data.languages.map((l) => ({
			value: `lang:${l.id}`,
			label: `${$_('Sprache')}: ${l.name}`
		})),
		{ value: 'lang:', label: `${$_('Sprache')}: –` },
		...(data.showPackage
			? [
					{ value: 'package:on', label: `${$_('Hat ein Paket')}: ${$_('Ja')}` },
					{ value: 'package:off', label: `${$_('Hat ein Paket')}: ${$_('Nein')}` }
				]
			: []),
		{
			value: 'delete',
			label: $_('Löschen'),
			confirm: $_('{n} Kunden wirklich löschen? Rechnungen und Bestellungen bleiben erhalten.')
		}
	];
	const BULK_DONE: Record<string, string> = {
		delete: 'Kunden gelöscht: {n}',
		lang: 'Sprache gesetzt: {n}',
		package: '«Hat ein Paket» gesetzt: {n}'
	};
	$: bulkDone = form && 'bulkDone' in form ? form.bulkDone : undefined;
	$: bulkError = form && 'bulkError' in form ? form.bulkError : undefined;

	let isFormOpen = false;
	let vorname = '';
	let nachname = '';
	let firma = '';
	let email = '';
	let adresse = '';
	let plz = '';
	let ort = '';
	let land = '';
	// Default: Prismic master language (first entry)
	let lang = data.languages[0]?.id ?? '';
	let isLoading = false;

	function confirmDelete(e: SubmitEvent, name: string) {
		if (!confirm(`${name} ${$_('wirklich löschen?')}`)) return;
		(e.currentTarget as HTMLFormElement).submit();
	}

	// Submit the row form as soon as a language is chosen
	function submitOnChange(event: Event) {
		(event.currentTarget as HTMLSelectElement).form?.requestSubmit();
	}

	function fmt(c: (typeof data.customers)[0]) {
		const name = [c.vorname, c.nachname].filter(Boolean).join(' ') || '–';
		const date = new Date(c.date).toLocaleString('de-CH', {
			day: '2-digit',
			month: '2-digit',
			year: 'numeric',
			hour: '2-digit',
			minute: '2-digit'
		});
		const adresse = [c.adresse, c.plz, c.ort].filter(Boolean).join(', ') || '–';
		const quelle =
			c.paymentMethod === 'manuell'
				? 'Manuell erfasst'
				: c.paymentMethod === 'terminbuchung'
					? 'Terminbuchung'
					: 'E-Commerce';
		return { date, name, email: c.email ?? '–', firma: c.firma ?? '–', adresse, quelle };
	}

	const handleCreate: SubmitFunction = async () => {
		isLoading = true;

		return async ({ result }) => {
			isLoading = false;
			if (result.type === 'success') {
				alert($_('Kunde erfasst'));
				vorname = '';
				nachname = '';
				firma = '';
				email = '';
				adresse = '';
				plz = '';
				ort = '';
				land = '';
				lang = data.languages[0]?.id ?? '';
				isFormOpen = false;
				// Reload to show new customer
				location.reload();
			} else if (result.type === 'failure') {
				alert(`${$_('Fehler beim Erfassen')}: ${result.data?.message || $_('Unbekannter Fehler')}`);
			} else if (result.type === 'error') {
				alert(`${$_('Fehler beim Erfassen')}: ${result.error?.message || $_('Server-Fehler')}`);
			} else {
				alert(`${$_('Fehler beim Erfassen')}: ${$_('Unbekannter Fehler')}`);
			}
		};
	};

	// Edit dialog (contact + address)
	type Customer = (typeof data.customers)[0];
	let editing: Pick<
		Customer,
		'id' | 'vorname' | 'nachname' | 'firma' | 'email' | 'tel' | 'adresse' | 'plz' | 'ort' | 'land'
	> | null = null;
	let editError = '';
	let editBusy = false;

	function openEdit(c: Customer) {
		editError = '';
		editing = {
			id: c.id,
			vorname: c.vorname ?? '',
			nachname: c.nachname ?? '',
			firma: c.firma ?? '',
			email: c.email ?? '',
			tel: c.tel ?? '',
			adresse: c.adresse ?? '',
			plz: c.plz ?? '',
			ort: c.ort ?? '',
			land: c.land ?? ''
		};
	}

	const handleUpdate: SubmitFunction = () => {
		editBusy = true;
		editError = '';
		return async ({ result, update }) => {
			editBusy = false;
			if (result.type === 'success') {
				editing = null;
				await update({ reset: false });
			} else if (result.type === 'failure') {
				editError = $_(
					(result.data as { error?: string } | undefined)?.error ??
						'Konnte nicht gespeichert werden'
				);
			} else {
				editError = $_('Konnte nicht gespeichert werden');
			}
		};
	};

	const handleSetPackage: SubmitFunction = () => {
		return async ({ result, update }) => {
			if (result.type === 'failure' || result.type === 'error') {
				alert($_('Konnte nicht gespeichert werden'));
			}
			await update({ reset: false });
		};
	};

	const handleSetLang: SubmitFunction = () => {
		return async ({ result, update }) => {
			if (result.type === 'failure' || result.type === 'error') {
				alert($_('Sprache konnte nicht gespeichert werden'));
			}
			await update({ reset: false });
		};
	};
</script>

<svelte:head><title>{$_('Kundenliste')}</title></svelte:head>

<div class="admin-container">
	<AdminHeader title={$_('Kunden')} count={data.customers.length}></AdminHeader>

	{#if data.blobError}
		<p class="admin-notice admin-notice-error admin-mono">{$_('Fehler')}: {data.blobError}</p>
	{/if}

	<!-- Neuer Kunde -->
	<section class="admin-card">
		<button
			type="button"
			on:click={() => (isFormOpen = !isFormOpen)}
			class="admin-btn admin-btn-primary"
		>
			{isFormOpen ? `✕ ${$_('Formular schliessen')}` : `+ ${$_('Neuer Kunde')}`}
		</button>

		{#if isFormOpen}
			<form
				method="POST"
				action="?/create"
				use:enhance={handleCreate}
				class="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2"
			>
				<div>
					<label for="kunde-vorname" class="admin-label">{$_('Vorname')} *</label>
					<input
						id="kunde-vorname"
						type="text"
						name="vorname"
						bind:value={vorname}
						required
						class="admin-input"
					/>
				</div>
				<div>
					<label for="kunde-nachname" class="admin-label">{$_('Nachname')} *</label>
					<input
						id="kunde-nachname"
						type="text"
						name="nachname"
						bind:value={nachname}
						required
						class="admin-input"
					/>
				</div>
				<div>
					<label for="kunde-firma" class="admin-label">{$_('Firma')}</label>
					<input id="kunde-firma" type="text" name="firma" bind:value={firma} class="admin-input" />
				</div>
				<div>
					<label for="kunde-email" class="admin-label">{$_('E-Mail')}</label>
					<input
						id="kunde-email"
						type="email"
						name="email"
						bind:value={email}
						class="admin-input"
					/>
				</div>
				<div class="md:col-span-2">
					<label for="kunde-adresse" class="admin-label">{$_('Adresse')}</label>
					<input
						id="kunde-adresse"
						type="text"
						name="adresse"
						bind:value={adresse}
						class="admin-input"
					/>
				</div>
				<div>
					<label for="kunde-plz" class="admin-label">{$_('PLZ')}</label>
					<input id="kunde-plz" type="text" name="plz" bind:value={plz} class="admin-input" />
				</div>
				<div>
					<label for="kunde-ort" class="admin-label">{$_('Ort')}</label>
					<input id="kunde-ort" type="text" name="ort" bind:value={ort} class="admin-input" />
				</div>
				<div>
					<label for="kunde-land" class="admin-label">{$_('Land')}</label>
					<input id="kunde-land" type="text" name="land" bind:value={land} class="admin-input" />
				</div>
				<div>
					<label for="kunde-lang" class="admin-label">{$_('Sprache')}</label>
					<select id="kunde-lang" name="lang" bind:value={lang} class="admin-input">
						{#each data.languages as language}
							<option value={language.id}>{language.name}</option>
						{/each}
					</select>
				</div>

				<div class="md:col-span-2">
					<button type="submit" disabled={isLoading} class="admin-btn admin-btn-success">
						{isLoading ? $_('Wird gespeichert …') : `✓ ${$_('Speichern')}`}
					</button>
				</div>
			</form>
		{/if}
	</section>

	<section class="admin-card">
		{#if bulkDone}
			<p class="admin-notice admin-notice-ok">
				{$_(BULK_DONE[bulkDone.action]).replace('{n}', String(bulkDone.count))}
			</p>
		{/if}
		{#if bulkError}
			<p class="admin-notice admin-notice-error">{$_(bulkError)}</p>
		{/if}
		{#if data.customers.length === 0}
			<p class="admin-empty">{$_('Noch keine Einträge.')}</p>
		{:else}
			<AdminBulkActions {selection} actions={bulkActions} formAction="?/bulk" />
			<div class="admin-table-wrap">
				<table class="admin-table">
					<thead>
						<tr>
							<th class="w-8"><AdminSelectBox {selection} ids={customerIds} /></th>
							{#each cols as col}
								<th>{col ? $_(col) : ''}</th>
							{/each}
						</tr>
					</thead>
					<tbody>
						{#each data.customers as c (c.id)}
							{@const r = fmt(c)}
							<tr class:admin-row-selected={$selection.rangeStart === c.id}>
								<td><AdminSelectBox {selection} value={c.id} ids={customerIds} /></td>
								<td class="nowrap admin-muted">{r.date}</td>
								<td>{r.name}</td>
								<td>{r.email}</td>
								<td>{r.firma}</td>
								<td>{r.adresse}</td>
								<td>
									<form method="POST" action="?/setLang" use:enhance={handleSetLang}>
										<input type="hidden" name="id" value={c.id} />
										<select
											name="lang"
											value={c.lang ?? ''}
											on:change={submitOnChange}
											aria-label={$_('Sprache')}
											class="admin-input admin-input-sm"
										>
											<option value="">–</option>
											{#each data.languages as language}
												<option value={language.id}>{language.name}</option>
											{/each}
										</select>
									</form>
								</td>
								<td class="nowrap">{$_(r.quelle)}</td>
								{#if data.showPackage}
									<td>
										<form method="POST" action="?/setPackage" use:enhance={handleSetPackage}>
											<input type="hidden" name="id" value={c.id} />
											<input
												type="checkbox"
												name="hasPackage"
												checked={c.hasPackage === true}
												on:change={(e) => e.currentTarget.form?.requestSubmit()}
												aria-label={$_('Hat ein Paket')}
												class="admin-checkbox"
											/>
										</form>
									</td>
									<td colspan="2">
										<!-- CMS access (completion mail); saved when leaving a field -->
										<form
											method="POST"
											action="?/setCms"
											use:enhance={handleSetPackage}
											class="flex gap-2"
										>
											<input type="hidden" name="id" value={c.id} />
											<input
												name="cmsUrl"
												value={c.cmsUrl ?? ''}
												placeholder="https://…"
												aria-label={$_('CMS-URL')}
												class="admin-input admin-input-sm min-w-40"
												on:change={(e) => e.currentTarget.form?.requestSubmit()}
											/>
											<input
												name="cmsUsername"
												value={c.cmsUsername ?? ''}
												aria-label={$_('CMS-Benutzername')}
												class="admin-input admin-input-sm min-w-40"
												on:change={(e) => e.currentTarget.form?.requestSubmit()}
											/>
										</form>
									</td>
								{/if}
								<td>
									<form
										method="POST"
										action="?/delete"
										on:submit|preventDefault={(e) => confirmDelete(e, r.name)}
									>
										<input type="hidden" name="id" value={c.id} />
										<button type="button" class="admin-link text-xs" on:click={() => openEdit(c)}
											>{$_('Bearbeiten')}</button
										>
										<button type="submit" class="admin-link-danger text-xs">{$_('Löschen')}</button>
									</form>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</section>
</div>

{#if editing}
	<!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
	<div class="admin admin-modal-backdrop min-h-0" on:click={() => (editing = null)}>
		<div class="admin-modal" role="dialog" aria-modal="true" on:click|stopPropagation>
			<h2 class="mb-4">{$_('Kunde bearbeiten')}</h2>
			<form
				method="POST"
				action="?/update"
				use:enhance={handleUpdate}
				class="grid gap-3 sm:grid-cols-2"
			>
				<input type="hidden" name="id" value={editing.id} />
				<label class="admin-label"
					>{$_('Vorname')} *
					<input name="vorname" bind:value={editing.vorname} required class="admin-input" />
				</label>
				<label class="admin-label"
					>{$_('Nachname')} *
					<input name="nachname" bind:value={editing.nachname} required class="admin-input" />
				</label>
				<label class="admin-label"
					>{$_('Firma')}
					<input name="firma" bind:value={editing.firma} class="admin-input" />
				</label>
				<label class="admin-label"
					>{$_('E-Mail')}
					<input name="email" type="email" bind:value={editing.email} class="admin-input" />
				</label>
				<label class="admin-label"
					>{$_('Telefon')}
					<input name="tel" type="tel" bind:value={editing.tel} class="admin-input" />
				</label>
				<label class="admin-label sm:col-span-2"
					>{$_('Adresse')}
					<input name="adresse" bind:value={editing.adresse} class="admin-input" />
				</label>
				<label class="admin-label"
					>{$_('PLZ')}
					<input name="plz" bind:value={editing.plz} class="admin-input" />
				</label>
				<label class="admin-label"
					>{$_('Ort')}
					<input name="ort" bind:value={editing.ort} class="admin-input" />
				</label>
				<label class="admin-label"
					>{$_('Land')}
					<input name="land" bind:value={editing.land} class="admin-input" />
				</label>
				{#if editError}
					<p class="admin-notice admin-notice-error sm:col-span-2">{editError}</p>
				{/if}
				<div class="flex flex-wrap gap-2 sm:col-span-2">
					<button type="submit" disabled={editBusy} class="admin-btn admin-btn-primary">
						{editBusy ? $_('Wird gespeichert …') : `✓ ${$_('Speichern')}`}
					</button>
					<button type="button" class="admin-btn" on:click={() => (editing = null)}>
						{$_('Abbrechen')}
					</button>
				</div>
			</form>
		</div>
	</div>
{/if}
