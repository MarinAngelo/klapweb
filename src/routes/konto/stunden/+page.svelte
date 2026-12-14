<script lang="ts">
	import type { PageData } from './$types';
	import { _ } from '$lib/stores/i18n';
	import KontoPage from '$lib/components/konto/KontoPage.svelte';
	import KontoStundenTabelle from '$lib/components/konto/KontoStundenTabelle.svelte';
	export let data: PageData;

	$: offen = data.stunden.filter((e) => !e.abgerechnet);
	$: abgerechnet = data.stunden.filter((e) => e.abgerechnet);
</script>

<KontoPage title={$_('Stunden')} back>
	{#if data.stunden.length === 0}
		<p class="text-muted m-0">{$_('Noch keine Einträge.')}</p>
	{:else}
		{#if offen.length}
			<section>
				<h3>{$_('Offen')}</h3>
				<KontoStundenTabelle entries={offen} />
			</section>
		{/if}
		{#if abgerechnet.length}
			<section>
				<h3>{$_('Abgerechnet')}</h3>
				<KontoStundenTabelle entries={abgerechnet} />
			</section>
		{/if}
	{/if}
</KontoPage>
