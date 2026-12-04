<script lang="ts">
	import type { ActionData, PageData } from './$types';
	import AdminHeader from '$lib/components/admin/AdminHeader.svelte';
	import { _ } from '$lib/stores/i18n';
	import {
		anstellungOptionen,
		CHECKED_DETAILS,
		PERSON_DETAILS,
		type AssistenzAntrag,
		type PersonDetail
	} from '$lib/assistenz';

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

	/** Field errors of AHV-Nr./IBAN, key `<antrag id>:<field>` → «Übernehmen» blocked */
	let detailErrors: Record<string, string | null> = {};
	$: blocked = (id: string) =>
		Object.entries(detailErrors).some(([k, e]) => e && k.startsWith(`${id}:`));

	function checkDetail(event: Event, id: string, key: PersonDetail) {
		const rule = CHECKED_DETAILS[key];
		if (!rule) return;
		const input = event.currentTarget as HTMLInputElement;
		const value = input.value.trim();
		const error = value ? rule.error(value) : null;
		detailErrors = { ...detailErrors, [`${id}:${key}`]: error };
		if (value && !error) input.value = rule.format(value);
	}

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
		<p class="admin-notice admin-notice-ok">✓ {$_('In «Personen & Sätze» übernommen.')}</p>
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
						<label class="admin-label">
							{$_(d.label)}
							<input
								name={d.key}
								value={a.details[d.key] ?? ''}
								class="admin-input"
								aria-invalid={!!detailErrors[`${a.id}:${d.key}`] || undefined}
								on:blur={(e) => checkDetail(e, a.id, d.key)}
							/>
							{#if detailErrors[`${a.id}:${d.key}`]}
								<span class="admin-error-text">{$_(String(detailErrors[`${a.id}:${d.key}`]))}</span>
							{/if}
						</label>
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

				<div class="flex flex-wrap gap-2">
					<button type="submit" class="admin-btn admin-btn-dark" disabled={blocked(a.id)}
						>{$_('Übernehmen')}</button
					>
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
