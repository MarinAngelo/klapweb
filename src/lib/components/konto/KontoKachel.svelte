<script lang="ts">
	// Tile of the customer account dashboard — same look as the «Kacheln» slice
	// (variation default, ImageCard.svelte): card with shadow, text block, button below
	import Button from '$lib/components/Button.svelte';
	import { theme } from '$lib/stores/theme';
	import { _ } from '$lib/stores/i18n';

	export let href: string;
	export let title: string;
	/** Key figure, e.g. «3» or «12 Std. 30 Min.» */
	export let value: string;
	/** Text under the key figure, e.g. «bevorstehende Termine» */
	export let label = '';
	/** Optional detail line, e.g. the next appointment */
	export let detail = '';
</script>

<li class="flex flex-col gap-8 rounded-2xl bg-page-bg text-page shadow-lg">
	<div class="grow px-6 pt-6 leading-relaxed">
		<h3>{title}</h3>
		<p class="m-0 text-3xl font-bold leading-tight">{value}</p>
		{#if label}<p class="m-0 mt-1">{label}</p>{/if}
		{#if detail}<p class="text-muted m-0 mt-1 text-sm">{detail}</p>{/if}
	</div>
	<div class="px-6">
		<Button
			{href}
			text={$_('Mehr erfahren')}
			color={$theme.pageButtonColor}
			bgColor={$theme.pageButtonBgColor}
			hoverColor={$theme.pageButtonHoverColor}
			hoverBgColor={$theme.pageButtonHoverBgColor}
		/>
	</div>
</li>
