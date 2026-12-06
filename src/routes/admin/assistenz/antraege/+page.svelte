<script lang="ts">
	import type { ActionData, PageData } from './$types';
	import AdminHeader from '$lib/components/admin/AdminHeader.svelte';
	import AssistenzDetailField from '$lib/components/admin/AssistenzDetailField.svelte';
	import { _ } from '$lib/stores/i18n';
	import { anstellungOptionen, PERSON_DETAILS, type AssistenzAntrag } from '$lib/assistenz';
	import { VERTRAG_DEFAULTS, VERTRAG_FELDER } from '$lib/assistenzVertrag';

	export let data: PageData;
	export let form: ActionData;

	const fullName = (a: AssistenzAntrag) =>
		[a.details.vorname, a.details.nachname].filter(Boolean).join(' ');

	/** Existing person with the same name (display name or first + last name) → preselected */
	function matchingPerson(a: AssistenzAntrag): string {
		const name = fullName(a).toLowerCase();
		return data.personen.find((p) => p.name.trim().toLowerCase() === name)?.id ?? 'neu';
	}

	/** Target per application: 'neu' or person id */
	let targets: Record<string, string> = {};
	$: for (const a of data.antraege) if (!(a.id in targets)) targets[a.id] = matchingPerson(a);

	/** Create and send the contract when adopting (per application, default on) */
	let vertrag: Record<string, boolean> = {};
	$: for (const a of data.antraege) if (!(a.id in vertrag)) vertrag[a.id] = true;

	const dateTime = (iso: string) =>
		new Date(iso).toLocaleString('de-CH', { dateStyle: 'medium', timeStyle: 'short' });

	function confirmReject(event: MouseEvent) {
		if (!confirm($_('Diese Angaben löschen, ohne sie zu übernehmen?'))) event.preventDefault();
	}
</script>

<svelte:head><title>{$_('Assistenz')} · {$_('Personalien')}</title></svelte:head>

<div class="admin-container">
	<AdminHeader title={$_('Personalien')} />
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
	{:else if form && 'approved' in form}
		<p class="admin-notice admin-notice-ok">
			✓ {$_('In «Personen & Sätze» übernommen.')}
			{#if 'vertragSent' in form && form.vertragSent}{$_(
					'Arbeitsvertrag erstellt und per E-Mail gesendet.'
				)}{/if}
		</p>
		{#if 'vertragError' in form && form.vertragError}
			<p class="admin-notice admin-notice-warn">
				{$_('Arbeitsvertrag')}: {$_(String(form.vertragError))}
				<a href="/admin/assistenz/person/{form.personId}" class="admin-link">{$_('Zur Person')} →</a
				>
			</p>
		{/if}
	{:else if form && 'rejected' in form}
		<p class="admin-notice admin-notice-ok">✓ {$_('Antrag gelöscht.')}</p>
	{/if}

	<p class="admin-intro">
		{$_(
			'Angaben aus dem Formular «Personalien Assistenz» auf der Website. Prüfen, bei Bedarf korrigieren und übernehmen — als neue Person oder für eine bestehende Person.'
		)}
	</p>

	{#if !data.antraege.length}
		<p class="admin-empty">{$_('Keine offenen Personalien.')}</p>
	{/if}

	{#each data.antraege as a (a.id)}
		<section class="admin-card">
			<h2 class="admin-card-title">{fullName(a) || '–'}</h2>
			<p class="admin-muted">
				{$_('Eingegangen')}: {dateTime(a.createdAt)}{#if a.anstellung}
					· {$_('Gewünschte Anstellungsform')}: {a.anstellung}{/if}
			</p>

			<form method="POST" action="?/approve" class="mt-4 flex flex-col gap-4">
				<input type="hidden" name="id" value={a.id} />
				<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
					{#each PERSON_DETAILS as d (d.key)}
						<AssistenzDetailField key={d.key} value={a.details[d.key] ?? ''} />
					{/each}
				</div>

				<fieldset class="admin-fieldset">
					<label class="admin-label">
						{$_('Übernehmen als')}
						<select name="personId" bind:value={targets[a.id]} class="admin-input">
							<option value="neu">{$_('Neue Person')}</option>
							{#each data.personen as p (p.id)}
								<option value={p.id}>{p.name}</option>
							{/each}
						</select>
					</label>
					{#if targets[a.id] === 'neu'}
						<div class="mt-3 grid gap-3 sm:grid-cols-3">
							<label class="admin-label">
								{$_('Name')}
								<input name="name" value={fullName(a)} required class="admin-input" />
							</label>
							<label class="admin-label">
								{$_('Anstellung')}
								<select name="anstellung" value={a.anstellung ?? ''} class="admin-input">
									<option value="">–</option>
									{#each anstellungOptionen(a.anstellung) as option}
										<option value={option}>{option}</option>
									{/each}
								</select>
							</label>
							<label class="admin-label">
								{$_('Aktiv ab')}
								<input name="aktivAb" type="month" placeholder="2026-09" class="admin-input" />
							</label>
						</div>
					{:else}
						<p class="admin-hint">
							{$_(
								'Die Personalien der gewählten Person werden ersetzt; Name, Anstellung und Aktiv ab/bis bleiben.'
							)}
						</p>
					{/if}
				</fieldset>

				<fieldset class="admin-fieldset">
					<label class="flex items-center gap-2">
						<input type="checkbox" name="vertrag" bind:checked={vertrag[a.id]} />
						{$_('Arbeitsvertrag erstellen und per E-Mail senden')}
					</label>
					{#if vertrag[a.id]}
						{#if !data.hatArbeitgeber}
							<p class="admin-notice admin-notice-warn mt-3">
								{$_('Angaben zur arbeitgebenden Person fehlen.')}
								<a href="/admin/assistenz/vertrag" class="admin-link">{$_('Arbeitsvertrag')} →</a>
							</p>
						{/if}
						<div class="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
							{#each VERTRAG_FELDER as f (f.key)}
								<label class="admin-label">
									{$_(f.label)}{f.key === 'beginn' ? ' *' : ''}
									<input
										name={f.key}
										type={f.type}
										value={f.key === 'beginn' ? '' : VERTRAG_DEFAULTS[f.key]}
										required={f.key === 'beginn'}
										class="admin-input"
									/>
								</label>
							{/each}
						</div>
						<p class="admin-hint">
							{$_(
								'Die Person erhält einen persönlichen Link (30 Tage gültig) an die E-Mail-Adresse aus den Personalien. Der Vertrag selbst wird nicht angehängt.'
							)}
						</p>
					{/if}
				</fieldset>

				<div class="flex flex-wrap gap-2">
					<button type="submit" class="admin-btn admin-btn-dark">{$_('Übernehmen')}</button>
					<button
						type="submit"
						formaction="?/reject"
						formnovalidate
						class="admin-btn admin-btn-danger"
						on:click={confirmReject}>{$_('Ablehnen')}</button
					>
				</div>
			</form>
		</section>
	{/each}
</div>
