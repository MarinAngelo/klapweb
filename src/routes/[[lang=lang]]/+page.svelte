<script lang="ts">
	import { renderableSlices } from '$lib/utils/renderableSlices';
	import SliceZone from '$lib/components/SliceZone.svelte';
	import UnderConstruction from '$lib/components/UnderConstruction.svelte';

	export let data;
</script>

{#if data.underConstruction}
	<!-- Settings «Startseite umleiten» without «Umleitungs-Seite» (+page.server.ts) -->
	<UnderConstruction />
{:else}
	<SliceZone slices={renderableSlices(data.page?.data.slices)} components={data.components} />
{/if}
