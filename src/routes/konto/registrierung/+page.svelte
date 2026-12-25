<script lang="ts">
	import { _ } from '$lib/stores/i18n';
	import LoginCard from '$lib/components/auth/LoginCard.svelte';
	import CancelLogin from '$lib/components/auth/CancelLogin.svelte';

	export let form: { error?: string; sent?: boolean } | null = null;
</script>

<svelte:head><title>{$_('Registrieren')}</title></svelte:head>

<!-- Registration in the look of the site (same as the login /konto/anmelden) -->
{#if form?.sent}
	<LoginCard title={$_('E-Mail gesendet')}>
		<p class="m-0">
			{$_(
				'Bitte prüfen Sie Ihr Postfach und legen Sie über den Link in der E-Mail Ihr Passwort fest. Danach können Sie sich anmelden.'
			)}
		</p>
		<a href="/konto/anmelden" class="text-sm">{$_('Zurück zur Anmeldung')}</a>
	</LoginCard>
{:else}
	<LoginCard title={$_('Konto erstellen')}>
		<!-- Honeypot: filled in by bots, ignored by humans -->
		<input
			name="website"
			tabindex="-1"
			autocomplete="off"
			aria-hidden="true"
			class="absolute -left-[9999px] h-px w-px overflow-hidden"
		/>
		<div>
			<label for="name" class="block text-sm">{$_('Name')}</label>
			<input id="name" name="name" type="text" autocomplete="name" required class="form-input" />
		</div>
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
		<p class="text-muted m-0 text-sm">
			{$_('Sie erhalten eine E-Mail mit einem Link, über den Sie Ihr Passwort festlegen.')}
		</p>
		{#if form?.error}
			<p role="alert" class="m-0 text-sm text-red-600">{$_(form.error)}</p>
		{/if}
		<button type="submit" class="btn-solid rounded px-6 py-2 text-sm font-medium">
			{$_('Registrieren')}
		</button>
		<CancelLogin />
		<div class="scope-border flex flex-col gap-2 border-t pt-4 text-sm">
			<a href="/konto/anmelden">{$_('Bereits ein Konto? Anmelden')}</a>
		</div>
	</LoginCard>
{/if}
