<script lang="ts">
	import type { ActionData, PageData } from './$types';
	import { enhance } from '$app/forms';
	import AdminHeader from '$lib/components/admin/AdminHeader.svelte';
	import AdminInput from '$lib/components/admin/AdminInput.svelte';
	import { _ } from '$lib/stores/i18n';
	export let data: PageData;
	export let form: ActionData;

	$: formError = (form as { error?: string } | null)?.error;
	$: updatedAt = data.password.updatedAt
		? new Date(data.password.updatedAt).toLocaleString('de-CH', {
				dateStyle: 'medium',
				timeStyle: 'short'
			})
		: '';

	// Logged-in admins open protected pages without password (admin session cookie)
	function pageHref(uid: string, lang: string, mainLang = 'de-ch') {
		const prefix = lang === mainLang ? '' : `/${lang}`;
		return `${prefix}/${uid}`;
	}
</script>

<svelte:head><title>{$_('Passwortgeschützte Seiten')}</title></svelte:head>

<div class="admin-container">
	<AdminHeader title="🔒 {$_('Passwortgeschützte Seiten')}" count={data.pages.length} />

	<section class="admin-card">
		<h2 class="admin-card-title">{$_('Seiten-Passwort')}</h2>
		{#if data.password.source === 'admin'}
			<p class="admin-intro">
				{$_('Ein Passwort ist gesetzt.')}
				{#if updatedAt}<span class="admin-muted">{$_('Geändert am')} {updatedAt}</span>{/if}
			</p>
		{:else if data.password.source === 'prismic'}
			<p class="admin-notice admin-notice-warn">
				{$_(
					'Das Passwort steht noch in Prismic (Einstellungen › «Seiten-Passwort»). Dort ist es öffentlich lesbar. Setze es hier neu und leere danach das Feld in Prismic.'
				)}
			</p>
		{:else}
			<p class="admin-intro">
				{$_('Kein Passwort gesetzt: Geschützte Seiten lassen sich nicht öffnen.')}
			</p>
		{/if}
		{#if data.password.source === 'admin' && data.password.prismicFilled}
			<p class="admin-notice admin-notice-warn">
				{$_(
					'In Prismic steht noch ein altes Passwort (Einstellungen › «Seiten-Passwort»). Es gilt nicht mehr, ist aber öffentlich lesbar: Leere das Feld und veröffentliche die Einstellungen.'
				)}
			</p>
		{/if}
		{#if form && 'saved' in form}
			<p class="admin-notice admin-notice-ok">
				{$_('Passwort gespeichert. Bisherige Freigaben sind ungültig.')}
			</p>
		{/if}
		{#if form && 'removed' in form}
			<p class="admin-notice admin-notice-ok">{$_('Passwort entfernt.')}</p>
		{/if}
		{#if formError}
			<p class="admin-notice admin-notice-error">{$_(formError)}</p>
		{/if}

		<form method="POST" action="?/save" use:enhance class="grid gap-4 sm:grid-cols-2">
			<AdminInput
				type="password"
				autocomplete="new-password"
				id="page-password"
				name="password"
				label={$_('Neues Passwort')}
				minlength={data.minLength}
				required
			/>
			<AdminInput
				type="password"
				autocomplete="new-password"
				id="page-password-repeat"
				name="repeat"
				label={$_('Passwort wiederholen')}
				minlength={data.minLength}
				required
			/>
			<p class="admin-hint sm:col-span-2">
				{$_('Mindestens {n} Zeichen. Gilt für alle geschützten Seiten.').replace(
					'{n}',
					String(data.minLength)
				)}
			</p>
			<div class="flex flex-wrap gap-3 sm:col-span-2">
				<button type="submit" class="admin-btn admin-btn-primary">{$_('Passwort speichern')}</button
				>
			</div>
		</form>
		{#if data.password.source === 'admin'}
			<form method="POST" action="?/remove" use:enhance class="mt-4">
				<button type="submit" class="admin-btn admin-btn-danger-outline admin-btn-sm"
					>{$_('Passwort entfernen')}</button
				>
			</form>
		{/if}
	</section>

	<section class="admin-card">
		{#if data.pages.length === 0}
			<p class="admin-empty">{$_('Keine passwortgeschützten Seiten gefunden.')}</p>
		{:else}
			<p class="admin-intro">
				{$_('Links öffnen die Seite direkt ohne Passwortabfrage (Admin-Bypass).')}
			</p>
			<div class="admin-table-wrap">
				<table class="admin-table">
					<thead>
						<tr>
							<th>{$_('Titel')}</th>
							<th>UID</th>
							<th>{$_('Sprache')}</th>
							<th>{$_('Aktion')}</th>
						</tr>
					</thead>
					<tbody>
						{#each data.pages as p}
							<tr>
								<td class="font-semibold">{p.title}</td>
								<td class="admin-mono admin-muted">{p.uid}</td>
								<td class="admin-muted">{p.lang}</td>
								<td>
									<a
										href={pageHref(p.uid, p.lang)}
										target="_blank"
										rel="noopener"
										class="admin-btn admin-btn-dark admin-btn-sm"
									>
										{$_('Öffnen (bypass)')} ↗
									</a>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</section>
</div>
