<script lang="ts">
	import type { PageData } from './$types';
	import { _ } from '$lib/stores/i18n';
	import KontoPage from '$lib/components/konto/KontoPage.svelte';
	import KontoKachel from '$lib/components/konto/KontoKachel.svelte';
	import { fmtDuration, fmtTermin } from '$lib/kontoFormat';
	export let data: PageData;

	// One tile per available area (order = order on the dashboard)
	$: kacheln = [
		...(data.termine
			? [
					{
						href: '/konto/termine',
						title: $_('Termine'),
						value: String(data.termine.upcoming),
						label:
							data.termine.upcoming === 1
								? $_('bevorstehender Termin')
								: $_('bevorstehende Termine'),
						detail: data.termine.next
							? `${$_('Nächster')}: ${fmtTermin(data.termine.next.datum, data.termine.next.uhrzeit, $_)}`
							: ''
					}
				]
			: []),
		...(data.stunden
			? [
					{
						href: '/konto/stunden',
						title: $_('Stunden'),
						value: fmtDuration(data.stunden.offenMinuten, $_),
						label: $_('offen (noch nicht abgerechnet)'),
						detail: `${data.stunden.eintraege} ${data.stunden.eintraege === 1 ? $_('Eintrag') : $_('Einträge')}`
					}
				]
			: [])
	];
</script>

<KontoPage title={$_('Mein Konto')}>
	<p slot="subtitle" class="text-muted m-0 mt-1">{data.user.name} · {data.user.email}</p>
	<form slot="actions" method="POST" action="/konto/abmelden">
		<button type="submit" class="scope-border-solid rounded border px-5 py-2 text-sm font-medium"
			>{$_('Abmelden')}</button
		>
	</form>

	<!-- E-mail verification notice -->
	{#if !data.user.verified}
		<div role="status" class="panel-tinted rounded-lg border-l-4 p-5">
			<p class="m-0 font-bold">{$_('E-Mail-Adresse noch nicht bestätigt')}</p>
			<p class="m-0 mt-1">
				{$_(
					'Bitte prüfen Sie Ihr Postfach ({email}) und klicken Sie auf den Bestätigungslink.'
				).replace('{email}', data.user.email)}
			</p>
		</div>
	{/if}

	<!-- Overview: one tile per area -->
	{#if kacheln.length}
		<ul class="m-0 grid list-none grid-cols-1 gap-8 p-0 md:grid-cols-2">
			{#each kacheln as kachel (kachel.href)}
				<KontoKachel {...kachel} />
			{/each}
		</ul>
	{:else}
		<p class="text-muted m-0">{$_('Für Ihr Konto sind noch keine Bereiche verfügbar.')}</p>
	{/if}
</KontoPage>
