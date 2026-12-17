<script lang="ts">
	// «Eventmanagement»: variation «Standard» = one event / series, «Liste» = all events
	import EventSerie from './EventSerie.svelte';
	import EventListe from './EventListe.svelte';

	export let slice: any;
	export let slices: unknown = undefined;
	export let context: unknown = undefined;
	export let index: number | undefined = undefined;
</script>

{#if slice.variation === 'liste'}
	<EventListe {slice} />
{:else}
	<EventSerie {slice} />
{/if}
