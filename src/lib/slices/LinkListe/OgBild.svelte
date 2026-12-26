<script lang="ts">
	import Favicon from './Favicon.svelte';

	export let src: string | null = null;
	export let alt: string = '';
	export let hostname: string = '';
	export let done: boolean = false;

	// Image not loadable or refused by /api/og-proxy (e.g. SVG) → favicon like without image
	let failedSrc: string | null = null;
</script>

{#if src && src !== failedSrc}
	<img
		{src}
		{alt}
		class="w-full h-full object-cover"
		loading="lazy"
		decoding="async"
		on:error={() => (failedSrc = src)}
	/>
{:else if done}
	<div class="w-full h-full flex items-center justify-center [opacity:0.15]">
		<Favicon domain={hostname} size={64} class="w-10 h-10" />
	</div>
{:else}
	<div
		class="w-full h-full animate-pulse [background:color-mix(in_srgb,_currentColor_8%,_transparent)]"
	></div>
{/if}
