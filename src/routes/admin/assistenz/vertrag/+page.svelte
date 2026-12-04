<script lang="ts">
	import type { ActionData, PageData } from './$types';
	import AdminHeader from '$lib/components/admin/AdminHeader.svelte';
	import SignatureEditor from '$lib/components/admin/SignatureEditor.svelte';
	import { _ } from '$lib/stores/i18n';
	import {
		ARBEITGEBER_FELDER,
		VERTRAG_PLATZHALTER,
		unbekanntePlatzhalter
	} from '$lib/assistenzVertrag';

	export let data: PageData;
	export let form: ActionData;

	let vorlage = '';
	// Reset after saving (e.g. «Standardtext wiederherstellen»)
	$: vorlage = data.vorlage;
	$: unbekannt = [...new Set(unbekanntePlatzhalter(vorlage))];

	const INPUT_TYPE: Record<string, string> = { geburtsdatum: 'date' };
	const PLACEHOLDER: Record<string, string> = { ahvNr: '756.1234.5678.97' };

	function confirmStandard(event: MouseEvent) {
		if (!confirm($_('Eigene Vorlage verwerfen und den Standardtext verwenden?'))) {
			event.preventDefault();
		}
	}
</script>

<svelte:head><title>{$_('Assistenz')} · {$_('Arbeitsvertrag')}</title></svelte:head>

<div class="admin-container">
	<AdminHeader title={$_('Arbeitsvertrag')} />
	<a href="/admin/assistenz" class="admin-link mb-4 inline-block">← {$_('Assistenz')}</a>

	{#if !data.encryptionActive}
		<p class="admin-notice admin-notice-warn">
			{$_(
				'AHV-Nr. und IBAN werden unverschlüsselt gespeichert: ASSISTENZ_ENCRYPTION_KEY ist nicht gesetzt.'
			)}
		</p>
	{/if}
	{#if form?.error}
		<p class="admin-notice admin-notice-error">{$_(String(form.error))}</p>
	{:else if form && 'saved' in form}
		<p class="admin-notice admin-notice-ok">✓ {$_('Gespeichert')}</p>
	{/if}

	<p class="admin-intro">
		{$_(
			'Der Arbeitsvertrag wird beim Übernehmen von Personalien oder auf der Seite einer Person aus dieser Vorlage erstellt: Angaben der Assistenzperson, der arbeitgebenden Person und die Vertragsangaben (Beginn, Probezeit, Arbeitszeit) werden eingesetzt.'
		)}
	</p>

	<!-- ── Employer ───────────────────────────────────────────────────── -->
	<section class="admin-card">
		<h2 class="admin-card-title">{$_('Arbeitgebende Person')}</h2>
		<form method="POST" action="?/arbeitgeber" class="flex flex-col gap-4">
			<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
				{#each ARBEITGEBER_FELDER as f (f.key)}
					<label class="admin-label">
						{$_(f.label)}
						<input
							name={f.key}
							type={INPUT_TYPE[f.key] ?? 'text'}
							value={data.arbeitgeber[f.key] ?? ''}
							placeholder={PLACEHOLDER[f.key] ?? ''}
							class="admin-input"
						/>
					</label>
				{/each}
			</div>
			<div>
				<button type="submit" class="admin-btn admin-btn-dark">{$_('Speichern')}</button>
			</div>
		</form>
	</section>

	<!-- ── Signature ──────────────────────────────────────────────────── -->
	<section class="admin-card">
		<h2 class="admin-card-title">{$_('Unterschrift')}</h2>
		<p class="admin-intro">
			{$_(
				'Wird in jeden neu erstellten Vertrag über der Linie «Arbeitgebende Person» eingesetzt. Die Assistenzperson unterschreibt dann nur noch selbst, behält ein Exemplar und gibt eines zurück. Ohne Bild bleibt die Linie leer.'
			)}
		</p>
		{#if data.hatUnterschrift}
			<!-- Cache-busting per save: the URL never changes -->
			<img
				src="/admin/assistenz/vertrag/unterschrift?v={form && 'saved' in form ? Date.now() : 0}"
				alt={$_('Unterschrift')}
				class="signature-preview mb-3"
			/>
			<form
				method="POST"
				action="?/unterschriftLoeschen"
				class="mb-4"
				on:submit={(e) => {
					if (!confirm($_('Unterschrift entfernen?'))) e.preventDefault();
				}}
			>
				<button class="admin-btn admin-btn-danger admin-btn-sm">{$_('Entfernen')}</button>
			</form>
		{/if}
		<SignatureEditor replace={data.hatUnterschrift} />
	</section>

	<!-- ── Template ───────────────────────────────────────────────────── -->
	<section class="admin-card">
		<h2 class="admin-card-title">{$_('Vorlage')}</h2>
		<p class="admin-intro">
			{data.istStandard ? $_('Es gilt der Standardtext.') : $_('Es gilt eine eigene Vorlage.')}
			{$_(
				'Platzhalter in doppelten geschweiften Klammern, z.B. {{Vorname}}. Fehlt ein Wert, erscheint «____» zum Ausfüllen von Hand.'
			)}
		</p>
		<details class="mb-4">
			<summary class="admin-link cursor-pointer">{$_('Platzhalter und Formatierung')}</summary>
			<p class="admin-hint">
				{VERTRAG_PLATZHALTER.map((p) => `{{${p}}}`).join(' · ')}
			</p>
			<ul class="admin-hint list-disc pl-5">
				<li><code># </code>{$_('Titel')}</li>
				<li><code>## </code>{$_('Zwischentitel')}</li>
				<li><code>^ </code> / <code>^^ </code>{$_('zentriert / zentriert fett')}</li>
				<li><code>[x] </code> / <code>[ ] </code>{$_('Kästchen angekreuzt / leer')}</li>
				<li><code>| a | b |</code> {$_('Tabellenzeile (erste Zeile fett)')}</li>
				<li><code>[Unterschriften]</code> {$_('Unterschriftslinien')}</li>
			</ul>
		</details>

		<form method="POST" action="?/vorlage" class="flex flex-col gap-3">
			<textarea
				name="vorlage"
				bind:value={vorlage}
				rows="30"
				spellcheck="false"
				class="admin-input font-mono text-sm"
				aria-label={$_('Vorlage')}
			></textarea>
			{#if unbekannt.length}
				<p class="admin-notice admin-notice-warn">
					{$_('Unbekannte Platzhalter')}: {unbekannt.map((p) => `{{${p}}}`).join(', ')}
				</p>
			{/if}
			<div class="flex flex-wrap gap-2">
				<button type="submit" class="admin-btn admin-btn-dark">{$_('Speichern')}</button>
				{#if !data.istStandard}
					<button
						type="submit"
						name="standard"
						value="1"
						formnovalidate
						class="admin-btn"
						on:click={confirmStandard}>{$_('Standardtext wiederherstellen')}</button
					>
				{/if}
			</div>
		</form>
	</section>
</div>

<style>
	/* Signature on a white sheet like in the PDF (also in dark mode) */
	.signature-preview {
		max-height: 5rem;
		max-width: 100%;
		padding: 0.5rem;
		background: var(--admin-paper);
		border: 1px solid var(--admin-border);
	}
</style>
