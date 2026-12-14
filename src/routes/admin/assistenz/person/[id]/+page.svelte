<script lang="ts">
	import type { ActionData, PageData } from './$types';
	import AdminHeader from '$lib/components/admin/AdminHeader.svelte';
	import { _ } from '$lib/stores/i18n';
	import { datumCh } from '$lib/assistenz';
	import { VERTRAG_DEFAULTS, VERTRAG_FELDER } from '$lib/assistenzVertrag';

	export let data: PageData;
	export let form: ActionData;

	const DONE: Record<string, string> = {
		erstellt: 'Arbeitsvertrag erstellt.',
		gesendet: 'Arbeitsvertrag per E-Mail gesendet.',
		hochgeladen: 'Unterschriebener Vertrag hochgeladen.',
		geloescht: 'Dokument gelöscht.'
	};

	/** Contract details: from the latest generated contract, otherwise defaults */
	$: letzte = data.docs.find((d) => d.typ === 'erstellt')?.angaben;
	$: werte = {
		beginn: letzte?.beginn ?? (data.person.aktivAb ? `${data.person.aktivAb}-01` : ''),
		probezeit: letzte?.probezeit ?? VERTRAG_DEFAULTS.probezeit,
		arbeitszeitTag: letzte?.arbeitszeitTag ?? VERTRAG_DEFAULTS.arbeitszeitTag,
		naechte: letzte?.naechte ?? VERTRAG_DEFAULTS.naechte
	};

	const dateTime = (iso: string) =>
		new Date(iso).toLocaleString('de-CH', { dateStyle: 'medium', timeStyle: 'short' });

	const confirmSubmit = (text: string) => (ev: SubmitEvent) => {
		if (!confirm(text)) ev.preventDefault();
	};
</script>

<svelte:head><title>{$_('Assistenz')} · {data.person.name}</title></svelte:head>

<div class="admin-container">
	<AdminHeader title={data.person.name} />
	<a href="/admin/assistenz/einstellungen" class="admin-link mb-4 inline-block"
		>← {$_('Personen & Sätze')}</a
	>

	{#if form?.error}
		<p class="admin-notice admin-notice-error">{$_(String(form.error))}</p>
	{:else if form && 'done' in form && form.done}
		<p class="admin-notice admin-notice-ok">✓ {$_(DONE[form.done] ?? 'Gespeichert')}</p>
	{/if}

	<!-- ── Documents ──────────────────────────────────────────────────── -->
	<section class="admin-card">
		<h2 class="admin-card-title">{$_('Arbeitsvertrag')}</h2>
		{#if !data.docs.length}
			<p class="admin-empty">{$_('Noch keine Dokumente.')}</p>
		{:else}
			<div class="admin-table-wrap">
				<table class="admin-table">
					<thead>
						<tr>
							<th>{$_('Datum')}</th>
							<th>{$_('Dokument')}</th>
							<th>{$_('Beginn')}</th>
							<th>{$_('E-Mail gesendet')}</th>
							<th></th>
						</tr>
					</thead>
					<tbody>
						{#each data.docs as d (d.id)}
							<tr>
								<td class="nowrap">{dateTime(d.createdAt)}</td>
								<td>
									<a
										href="/admin/assistenz/person/{data.person.id}/datei/{d.id}"
										target="_blank"
										rel="noopener"
										class="admin-link"
										>{d.typ === 'erstellt' ? $_('Erstellt') : $_('Unterschrieben')}</a
									>
									<br /><span class="admin-muted"
										>{d.fileName}{d.arbeitgeberSigniert
											? ` · ${$_('mit Unterschrift Arbeitgeber')}`
											: ''}</span
									>
								</td>
								<td class="nowrap">{d.angaben ? datumCh(d.angaben.beginn) : '–'}</td>
								<td class="nowrap">{d.sentAt ? dateTime(d.sentAt) : '–'}</td>
								<td class="nowrap">
									<a
										href="/admin/assistenz/person/{data.person.id}/datei/{d.id}?download"
										class="admin-btn admin-btn-sm">↓ {$_('Herunterladen')}</a
									>
									{#if d.typ === 'erstellt'}
										<form
											method="POST"
											action="?/send"
											class="inline"
											on:submit={confirmSubmit(
												$_('Download-Link an {email} senden?').replace('{email}', data.person.email)
											)}
										>
											<input type="hidden" name="docId" value={d.id} />
											<button class="admin-btn admin-btn-sm" disabled={!data.person.email}
												>{d.sentAt ? $_('Erneut senden') : $_('Senden')}</button
											>
										</form>
									{/if}
									<form
										method="POST"
										action="?/delete"
										class="inline"
										on:submit={confirmSubmit($_('Dieses Dokument löschen?'))}
									>
										<input type="hidden" name="docId" value={d.id} />
										<button class="admin-btn admin-btn-danger admin-btn-sm">{$_('Löschen')}</button>
									</form>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
		{#if !data.person.email}
			<p class="admin-hint">
				{$_('Ohne E-Mail-Adresse in den Personalien kann der Vertrag nicht gesendet werden.')}
			</p>
		{/if}
	</section>

	<!-- ── Create ─────────────────────────────────────────────────────── -->
	<section class="admin-card">
		<h2 class="admin-card-title">{$_('Arbeitsvertrag erstellen')}</h2>
		{#if !data.hatArbeitgeber}
			<p class="admin-notice admin-notice-warn">
				{$_('Angaben zur arbeitgebenden Person fehlen.')}
				<a href="/admin/assistenz/vertrag" class="admin-link">{$_('Arbeitsvertrag')} →</a>
			</p>
		{/if}
		<form method="POST" action="?/create" class="flex flex-col gap-4">
			<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
				{#each VERTRAG_FELDER as f (f.key)}
					<label class="admin-label">
						{$_(f.label)}{f.key === 'beginn' ? ' *' : ''}
						<input
							name={f.key}
							type={f.type}
							value={werte[f.key]}
							required={f.key === 'beginn'}
							class="admin-input"
						/>
					</label>
				{/each}
			</div>
			<label class="flex items-center gap-2">
				<input
					type="checkbox"
					name="senden"
					checked={!!data.person.email}
					disabled={!data.person.email}
				/>
				{$_('Download-Link per E-Mail senden')}{data.person.email ? ` (${data.person.email})` : ''}
			</label>
			<p class="admin-hint">
				{$_(
					'Der Vertrag wird mit den aktuellen Personalien, Sätzen und der Vorlage erstellt. Der Link in der E-Mail ist 30 Tage gültig; der Vertrag selbst wird nicht angehängt.'
				)}
			</p>
			<div>
				<button type="submit" class="admin-btn admin-btn-dark">{$_('Vertrag erstellen')}</button>
			</div>
		</form>
	</section>

	<!-- ── Upload signed ──────────────────────────────────────────────── -->
	<section class="admin-card">
		<h2 class="admin-card-title">{$_('Unterschriebenen Vertrag hochladen')}</h2>
		<form
			method="POST"
			action="?/upload"
			enctype="multipart/form-data"
			class="flex flex-wrap items-end gap-3"
		>
			<input
				name="datei"
				type="file"
				accept="application/pdf,image/jpeg,image/png,image/webp,image/heic"
				required
				class="admin-input"
				aria-label={$_('Datei')}
			/>
			<button type="submit" class="admin-btn admin-btn-dark">↑ {$_('Hochladen')}</button>
		</form>
		<p class="admin-hint">{$_('PDF oder Bild, max. 10 MB.')}</p>
	</section>
</div>
