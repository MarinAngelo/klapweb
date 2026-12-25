<script lang="ts">
	import { _ } from '$lib/stores/i18n';
	import LoginCard from '$lib/components/auth/LoginCard.svelte';
	import CancelLogin from '$lib/components/auth/CancelLogin.svelte';

	export let data: { token: string; changed?: boolean; confirm?: boolean };
	export let form: {
		step?: string;
		error?: string;
		sent?: boolean;
		success?: boolean;
		token?: string;
	} | null = null;

	// After a failed attempt the URL has no ?token= any more → token from the action result
	$: resetToken = data.token || form?.token || '';
	$: isResetStep = !!resetToken;
</script>

<svelte:head><title>{$_('Passwort zurücksetzen')}</title></svelte:head>

<!-- Password reset in the look of the site (same as the login /konto/anmelden) -->
{#if data.changed || form?.success}
	<LoginCard title={$_('Passwort geändert')}>
		<p class="m-0">{$_('Sie können sich jetzt mit Ihrem neuen Passwort anmelden.')}</p>
		<a href="/konto/anmelden" class="btn-solid rounded px-6 py-2 text-center text-sm font-medium"
			>{$_('Zur Anmeldung')}</a
		>
	</LoginCard>
{:else if form?.sent}
	<LoginCard title={$_('E-Mail gesendet')}>
		<p class="m-0">
			{$_('Falls ein Konto mit dieser E-Mail existiert, erhalten Sie einen Link zum Zurücksetzen.')}
		</p>
		<a href="/konto/anmelden" class="text-sm">{$_('Zurück zur Anmeldung')}</a>
	</LoginCard>
{:else if isResetStep}
	<LoginCard title={$_('Neues Passwort')} action="?/reset">
		<input type="hidden" name="token" value={resetToken} />
		<div>
			<label for="password" class="block text-sm">{$_('Neues Passwort')}</label>
			<input
				id="password"
				name="password"
				type="password"
				autocomplete="new-password"
				minlength="8"
				required
				class="form-input"
			/>
		</div>
		<div>
			<label for="password_confirm" class="block text-sm">{$_('Passwort bestätigen')}</label>
			<input
				id="password_confirm"
				name="password_confirm"
				type="password"
				autocomplete="new-password"
				required
				class="form-input"
			/>
		</div>
		{#if form?.error}
			<p role="alert" class="m-0 text-sm text-red-600">{$_(form.error)}</p>
		{/if}
		<button type="submit" class="btn-solid rounded px-6 py-2 text-sm font-medium">
			{$_('Passwort speichern')}
		</button>
	</LoginCard>
{:else}
	<LoginCard
		title={data.confirm ? $_('E-Mail-Adresse bestätigen') : $_('Passwort vergessen?')}
		action="?/request"
	>
		{#if data.confirm}
			<p class="m-0 text-sm">
				{$_(
					'Sie erhalten einen Link, über den Sie Ihre E-Mail-Adresse bestätigen und Ihr Passwort neu festlegen.'
				)}
			</p>
		{/if}
		<div>
			<label for="email" class="block text-sm">{$_('E-Mail')}</label>
			<input
				id="email"
				name="email"
				type="email"
				autocomplete="email"
				required
				class="form-input"
			/>
		</div>
		{#if form?.error}
			<p role="alert" class="m-0 text-sm text-red-600">{$_(form.error)}</p>
		{/if}
		<button type="submit" class="btn-solid rounded px-6 py-2 text-sm font-medium">
			{$_('Link senden')}
		</button>
		<CancelLogin />
		<div class="scope-border flex flex-col gap-2 border-t pt-4 text-sm">
			<a href="/konto/anmelden">{$_('Zurück zur Anmeldung')}</a>
		</div>
	</LoginCard>
{/if}
