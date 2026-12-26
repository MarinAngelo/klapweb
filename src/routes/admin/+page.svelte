<script lang="ts">
	import type { PageData } from './$types';
	import { page } from '$app/stores';
	import { _ } from '$lib/stores/i18n';
	import LoginCard from '$lib/components/auth/LoginCard.svelte';
	import CodeInput from '$lib/components/auth/CodeInput.svelte';
	import RememberMe from '$lib/components/auth/RememberMe.svelte';
	import CancelLogin from '$lib/components/auth/CancelLogin.svelte';

	export let data: PageData;
	export let form: { error?: string; lockedMinutes?: number } | null;

	// Keep the target page (?next=) when submitting
	$: next = $page.url.searchParams.get('next');
	$: actionUrl = (name: string) => `?/${name}${next ? `&next=${encodeURIComponent(next)}` : ''}`;
</script>

<svelte:head><title>{$_('Admin')}</title></svelte:head>

<!-- Login in the look of the site; admin pages afterwards are neutral -->
<LoginCard title={$_('Admin')} action={actionUrl(data.codeStep ? 'code' : 'login')}>
	{#if data.codeStep}
		<p class="m-0 text-sm">
			{$_('Wir haben einen Code an {email} gesendet. Er ist {n} Minuten gültig.')
				.replace('{email}', data.codeStep.email)
				.replace('{n}', String(data.codeStep.minutes))}
		</p>
		<CodeInput />
		<p class="text-muted m-0 text-sm">
			{$_('Danach ist auf diesem Gerät 30 Tage lang kein Code mehr nötig.')}
		</p>
	{:else}
		<input
			type="password"
			name="password"
			required
			autocomplete="current-password"
			aria-label={$_('Passwort')}
			placeholder={$_('Passwort')}
			class="form-input"
		/>
		<RememberMe />
	{/if}
	{#if form?.error}
		<p role="alert" class="m-0 text-sm text-red-600">
			{$_(form.error)}
			{#if form.lockedMinutes}{$_('Erneut möglich in')} {form.lockedMinutes} {$_('Min.')}{/if}
		</p>
	{/if}
	<button type="submit" class="btn-solid rounded px-6 py-2 text-sm font-medium">
		{$_('Anmelden')}
	</button>
	{#if data.codeStep}
		<button
			type="submit"
			formaction={actionUrl('restart')}
			formnovalidate
			class="text-muted text-sm underline"
		>
			{$_('Neuen Code anfordern')}
		</button>
	{/if}
	<CancelLogin />
</LoginCard>
