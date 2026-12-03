<script lang="ts">
	/**
	 * Renders the slices of a page (instead of SliceZone from @prismicio/svelte).
	 * Common slice fields (scripts/build-customtypes.js › COMMON_SLICE_FIELDS) via SliceShell:
	 * - invert_colors «Seitenfarben umkehren», y_padding «Vertikaler innerer Abstand»
	 * Design Studio preview: unsaved field values (sliceOverrides) are merged into `primary`;
	 * a changed slice is mounted again, so every field takes effect (also non-reactive code).
	 */
	import type { ComponentType } from 'svelte';
	import SliceShell from '$lib/components/SliceShell.svelte';
	import { sliceOverrides } from '$lib/stores/designPreview';

	export let slices: any[] = [];
	export let components: Record<string, ComponentType>;
	export let context: unknown = undefined;

	$: shown = Object.keys($sliceOverrides).length
		? slices.map((slice) =>
				slice?.id && $sliceOverrides[slice.id]
					? { ...slice, primary: { ...slice.primary, ...$sliceOverrides[slice.id] } }
					: slice
			)
		: slices;

	const previewKey = (slice: any, overrides: Record<string, Record<string, unknown>>) =>
		slice?.id && overrides[slice.id] ? JSON.stringify(overrides[slice.id]) : '';
</script>

{#each shown as slice, index (slice.id ?? index)}
	{#if components[slice.slice_type]}
		{#key previewKey(slice, $sliceOverrides)}
			<SliceShell {slice}>
				<svelte:component
					this={components[slice.slice_type]}
					{slice}
					slices={shown}
					{index}
					{context}
				/>
			</SliceShell>
		{/key}
	{/if}
{/each}
