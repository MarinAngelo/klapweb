<script lang="ts">
	import { page } from '$app/stores';
	import { _ } from '$lib/stores/i18n';
	import Bounded from '$lib/components/Bounded.svelte';
	import Button from '$lib/components/Button.svelte';
	import HomeButton from '$lib/components/HomeButton.svelte';
	import { fmtChf } from '$lib/assistenz';
	import type { ActionData, PageData } from './$types';

	export let data: PageData;
	export let form: ActionData;

	$: error = form && 'error' in form ? form.error : null;
	$: done = form && 'done' in form ? form.done : null;
	$: bestaetigt = done === 'bestaetigt' || (data.valid && data.status === 'bestaetigt');
	$: bestaetigtAm =
		data.valid && data.bestaetigtAt
			? new Date(data.bestaetigtAt).toLocaleDateString('de-CH')
			: new Date().toLocaleDateString('de-CH');
	let showReport = false;
</script>

<svelte:head><title>{$_('Lohnabrechnung')}</title></svelte:head>

<Bounded as="section" yPadding="sm">
	<div class="mx-auto max-w-prose">
		{#if !data.valid}
			<h1>{$_('Lohnabrechnung')}</h1>
			{#if data.ersetzt}
				<p>
					{$_(
						'Diese Lohnabrechnung wurde durch eine neuere ersetzt. Bitte den Link aus der neuesten E-Mail verwenden.'
					)}
				</p>
			{:else}
				<p>{$_('Dieser Link ist ungültig oder abgelaufen.')}</p>
			{/if}
		{:else}
			<h1>{$_('Lohnabrechnung')} {data.monat}</h1>
			<p>
				{data.name}<br />
				{$_('Nettolohn')}: CHF {fmtChf(data.netto)}
			</p>
			<div class="mb-8">
				<Button
					size="responsive"
					href="{$page.url.pathname}/pdf"
					text={$_('Lohnabrechnung herunterladen (PDF)')}
				/>
			</div>

			{#if bestaetigt}
				<div class="panel-tinted rounded p-4">
					<p class="m-0">
						{$_('Die Lohnabrechnung ist als korrekt bestätigt (am {datum}). Danke!').replace(
							'{datum}',
							bestaetigtAm
						)}
					</p>
				</div>
			{:else}
				{#if done === 'gemeldet'}
					<div class="panel-tinted mb-6 rounded p-4">
						<p class="m-0">
							{$_(
								'Danke, die Meldung ist eingegangen. Nach der Korrektur kommt eine neue Lohnabrechnung per E-Mail.'
							)}
						</p>
					</div>
				{:else if data.status === 'beanstandet'}
					<div class="panel-tinted mb-6 rounded p-4">
						<p class="m-0">{$_('Gemeldete Unstimmigkeit')}:</p>
						<p class="m-0 whitespace-pre-line">{data.beanstandung}</p>
					</div>
				{/if}

				{#if error}
					<p class="text-red-600" role="alert">{$_(error)}</p>
				{/if}

				<h2>{$_('Lohnabrechnung prüfen')}</h2>
				<p>{$_('Stimmen Stunden, Beträge, Adresse und Bankverbindung?')}</p>
				<form method="POST" action="?/bestaetigen">
					<Button size="responsive" text={$_('Ja, die Lohnabrechnung ist korrekt')} />
				</form>

				{#if showReport || (form && 'text' in form)}
					<form method="POST" action="?/melden" class="mt-6">
						<label class="block">
							<span class="mb-1 block">{$_('Was stimmt nicht?')}</span>
							<textarea
								name="text"
								rows="5"
								maxlength="2000"
								required
								class="form-input w-full"
								value={form && 'text' in form ? form.text : ''}
							></textarea>
						</label>
						<div class="mt-3">
							<Button size="responsive" text={$_('Unstimmigkeit melden')} />
						</div>
					</form>
				{:else}
					<button type="button" class="mt-2 underline" on:click={() => (showReport = true)}>
						{$_('Etwas stimmt nicht? Unstimmigkeit melden')}
					</button>
				{/if}
			{/if}
		{/if}
		<div class="mt-8"><HomeButton /></div>
	</div>
</Bounded>
