<script lang="ts">
	import { renderableSlices } from '$lib/utils/renderableSlices';
	import SliceZone from '$lib/components/SliceZone.svelte';

	export let data;
</script>

<SliceZone slices={renderableSlices(data.page.data.slices)} components={data.components} />
