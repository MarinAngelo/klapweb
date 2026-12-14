<script lang="ts">
	import { pageColors } from '$lib/stores/pageColors';
	const pageColorsStore = pageColors();
	import { _ } from '$lib/stores/i18n';
	import { asText, isFilled, type Content } from '@prismicio/client';
	import { PrismicImage } from '@prismicio/svelte';
	import PrismicLink from '$lib/components/PrismicLink.svelte';
	import PrismicRichText from '$lib/components/PrismicRichText.svelte';
	import Button from '$lib/components/Button.svelte';
	import { convertNumber } from '../../utils/convertNumber';
	import { theme } from '$lib/stores/theme';
	import ImageOverlay from '$lib/components/ImageOverlay.svelte';
	import { reveal, type RevealOptions } from '$lib/actions/reveal';

	export let card: Content.ImageCardsSliceDefaultPrimaryCardsItem;
	export let roundCorners = true;
	export let bodyBgColor;
	export let bodyColor;
	export let buttonColor;
	export let buttonBgColor;
	export let buttonHoverColor;
	export let buttonHoverBgColor;
	export let borderColor;
	export let revealOptions: RevealOptions = { direction: 'none' };
	/** «Ganze Kachel klickbar»: no button, the link covers the whole tile, hover on the frame */
	export let clickable = false;

	// CMS-Felder können null objects sein - prüfe auf echten Wert
	const hasBorderColor = !!(borderColor && borderColor !== null && borderColor !== '');
	$: anchor = (() => {
		const raw = (card as any).button_anchor?.trim() || '';
		if (!raw) return '';
		return raw.startsWith('#') ? raw : `#${raw}`;
	})();
	const actualBorderColor = hasBorderColor ? borderColor : null;

	$: hasLink = !!anchor || isFilled.link(card.buttonLink);
	$: wholeCard = clickable && hasLink;
	// Name of the tile link: button text, else the text of the tile (first line)
	$: linkLabel = card.buttonText || asText(card.text).split('\n')[0]?.trim() || $_('Mehr erfahren');
</script>

<li
	use:reveal={revealOptions}
	class="flex flex-col gap-8 {wholeCard
		? 'card-link'
		: hasBorderColor
			? 'border-2'
			: 'shadow-lg'} {roundCorners ? 'rounded-2xl' : ''}"
	style:background-color={bodyBgColor || $pageColorsStore.pageBgColor}
	style:--custom-card-color={bodyColor || $pageColorsStore.pageColor}
	style:--card-link-color={wholeCard ? bodyColor || undefined : undefined}
	style:--card-link-border={wholeCard ? actualBorderColor || undefined : undefined}
	style:border-color={!wholeCard ? actualBorderColor || undefined : undefined}
>
	{#if isFilled.image(card.image)}
		<div class="relative">
			{#if isFilled.link(card.buttonLink) && !wholeCard}
				<PrismicLink field={card.buttonLink} tabindex={-1} aria-hidden="true">
					<PrismicImage
						field={card.image}
						alt={card.image?.alt || ''}
						sizes="100vw"
						class="w-full {roundCorners ? 'rounded-t-2xl' : ''}"
					/>
				</PrismicLink>
			{:else}
				<PrismicImage
					field={card.image}
					alt={card.image?.alt || ''}
					sizes="100vw"
					class="w-full {roundCorners ? 'rounded-t-2xl' : ''}"
				/>
			{/if}
			{#if card.image_overlay_opacity}
				<ImageOverlay
					color={card.image_overlay_color || $pageColorsStore.pageBgColor}
					opacity={convertNumber(card.image_overlay_opacity)}
					{roundCorners}
				/>
			{/if}
		</div>
	{/if}
	<div
		class="leading-relaxed custom-card-color px-6 pb-6 {!isFilled.image(card.image)
			? 'pt-6'
			: ''} grow"
	>
		<PrismicRichText field={card.text} />
	</div>
	{#if wholeCard}
		<!-- Stretched link over the whole tile (.card-link in app.css) — last, so it lies on top -->
		{#if anchor}
			<a href={anchor} class="card-link-target no-underline" aria-label={linkLabel}></a>
		{:else}
			<PrismicLink
				field={card.buttonLink}
				class="card-link-target no-underline"
				aria-label={linkLabel}>{''}</PrismicLink
			>
		{/if}
	{:else if anchor}
		<div class="pl-6 pr-6">
			<Button
				href={anchor}
				text={card.buttonText || $_('Mehr erfahren')}
				color={buttonColor || $theme.pageButtonColor}
				bgColor={buttonBgColor || $theme.pageButtonBgColor}
				hoverColor={buttonHoverColor || $theme.pageButtonHoverColor}
				hoverBgColor={buttonHoverBgColor || $theme.pageButtonHoverBgColor}
			/>
		</div>
	{:else if isFilled.link(card.buttonLink)}
		<div class="pl-6 pr-6">
			<Button
				link={card.buttonLink}
				text={card.buttonText || $_('Mehr erfahren')}
				color={buttonColor || $theme.pageButtonColor}
				bgColor={buttonBgColor || $theme.pageButtonBgColor}
				hoverColor={buttonHoverColor || $theme.pageButtonHoverColor}
				hoverBgColor={buttonHoverBgColor || $theme.pageButtonHoverBgColor}
			/>
		</div>
	{/if}
</li>

<style>
	.custom-card-color :global(*) {
		color: var(--custom-card-color) !important;
	}
</style>
