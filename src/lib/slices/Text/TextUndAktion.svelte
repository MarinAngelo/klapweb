<script lang="ts">
	import { _ } from '$lib/stores/i18n';
	import { isFilled } from '@prismicio/client';
	import PrismicLink from '$lib/components/PrismicLink.svelte';
	import { theme } from '$lib/stores/theme';
	import { get } from 'svelte/store';
	import { onMount } from 'svelte';
	import { page } from '$app/stores';
	import Bounded from '$lib/components/Bounded.svelte';
	import PrismicRichText from '$lib/components/PrismicRichText.svelte';
	import { getBeauftragunHref } from '$lib/utils/beauftragungHref';
	import WaveEdge from '$lib/components/WaveEdge.svelte';
	import { createClient } from '$lib/prismicio';
	import { linkHref } from '$lib/stores/linkContext';
	import { findBookingPage, bookingHref } from '$lib/utils/bookingPage';

	export let slice: any;
	export let slices: any;
	export let context: any;
	export let index: any;

	const sizeMap: Record<string, string> = {
		Klein: 'px-3 py-1.5 text-sm',
		Mittel: 'px-6 py-3 text-base',
		Gross: 'px-10 py-4 text-lg'
	};

	const alignMap: Record<string, string> = {
		Links: 'flex justify-start',
		Mitte: 'flex justify-center',
		Rechts: 'flex justify-end'
	};

	const textAlignMap: Record<string, string> = {
		Links: 'text-left',
		Mitte: 'text-center',
		Rechts: 'text-right'
	};

	$: p = slice.primary ?? {};
	$: sizeClass = sizeMap[p.button_size] ?? sizeMap['Mittel'];
	$: alignClass = alignMap[p.button_align] ?? alignMap['Mitte'];
	$: mobileFullWidth = p.mobile_full_width ?? false;
	$: fullscreenHeight = p.fullscreen_height ?? false;
	$: scrollSnap = p.scroll_snap ?? false;
	$: textAlignClass = textAlignMap[p.text_align] ?? textAlignMap['Links'];

	$: bgColor = p.bg_color || null;
	$: textColor = p.text_color || null;
	$: textZoomDesktop = (p.text_zoom_desktop ?? 100) / 100;
	$: textZoomMobile = (p.text_zoom_mobile ?? 100) / 100;

	// «Untere Kante als Welle»: wave in this slice's background, reaching into the next slice
	$: waveBottom = p.wave_bottom === true;
	$: waveHeight = Math.min(160, Math.max(8, Number(p.wave_height) || 32));
	$: waveCount = Math.min(8, Math.max(1, Number(p.wave_count) || 1));

	$: buttonColor = p.button_color || textColor || get(theme).pageButtonColor;
	$: buttonBgColor = p.button_bg_color || get(theme).pageButtonBgColor;
	$: buttonHoverColor = p.button_hover_color || bgColor || get(theme).pageButtonHoverColor;
	$: buttonHoverBgColor = p.button_hover_bg_color || textColor || get(theme).pageButtonHoverBgColor;
	$: beauftragungHref = getBeauftragunHref(p.button_link, $page.params.uid);

	// «Schaltfläche Termin: Buchbares Angebot» (variation «Text und Aktion», feature terminbuchung):
	// instead of the link → booking page with the offer preselected (?angebot=<uid>).
	// Booking page = first page with a form «Mit Termin»; none found → link as before
	let bookingPage: any = null;
	$: terminHref =
		isFilled.link(p.button_offer) && bookingPage
			? bookingHref($linkHref(bookingPage) || '', p.button_offer.uid)
			: '';

	// Scroll-Snap: scroll-snap-type auf html setzen wenn aktiviert
	onMount(() => {
		if (isFilled.link(p.button_offer)) {
			findBookingPage(createClient() as any, $page.data.lang).then((link) => (bookingPage = link));
		}
		if (scrollSnap) {
			document.documentElement.style.scrollSnapType = 'y proximity';
		}
		return () => {
			document.documentElement.style.scrollSnapType = '';
		};
	});
</script>

<section
	data-slice-type={slice.slice_type}
	data-slice-variation={slice.variation}
	style:background-color={bgColor || undefined}
	style:color={textColor || undefined}
	style:--page-color={textColor || undefined}
	class="relative flex flex-col justify-center"
	class:min-h-screen={fullscreenHeight}
	class:snap-start={scrollSnap}
>
	<Bounded tag="div" yPadding="base" class="!pt-12 md:!pt-28">
		<div
			class="text-and-cta-content space-y-14 {textAlignClass}"
			style:--text-zoom-desktop={textZoomDesktop}
			style:--text-zoom-mobile={textZoomMobile}
		>
			{#if 'text' in p}
				<PrismicRichText field={p.text} />
			{/if}

			{#if terminHref}
				<div class={alignClass}>
					<a
						href={terminHref}
						class="btn-dynamic button-prismic-link font-semibold rounded-full border transition duration-200 ease-in-out {sizeClass} {mobileFullWidth
							? 'block w-full text-center sm:inline-block sm:w-auto'
							: 'inline-block'}"
						style:--btn-bg={buttonBgColor}
						style:--btn-color={buttonColor}
						style:--hover-text-color={buttonHoverColor}
						style:--hover-bg-color={buttonHoverBgColor}
						style:--focus-ring-color={buttonColor}
					>
						{p.button_text || $_('Termin buchen')}
					</a>
				</div>
			{:else if isFilled.link(p.button_link)}
				<div class={alignClass}>
					{#if beauftragungHref}
						<a
							href={beauftragungHref}
							class="btn-dynamic button-prismic-link font-semibold rounded-full border transition duration-200 ease-in-out {sizeClass} {mobileFullWidth
								? 'block w-full text-center sm:inline-block sm:w-auto'
								: 'inline-block'}"
							style:--btn-bg={buttonBgColor}
							style:--btn-color={buttonColor}
							style:--hover-text-color={buttonHoverColor}
							style:--hover-bg-color={buttonHoverBgColor}
							style:--focus-ring-color={buttonColor}
						>
							{p.button_text || $_('Mehr erfahren')}
						</a>
					{:else}
						<PrismicLink
							field={p.button_link}
							class="btn-dynamic button-prismic-link font-semibold rounded-full border transition duration-200 ease-in-out {sizeClass} {mobileFullWidth
								? 'block w-full text-center sm:inline-block sm:w-auto'
								: 'inline-block'}"
							style="--btn-bg: {buttonBgColor}; --btn-color: {buttonColor}; --hover-text-color: {buttonHoverColor}; --hover-bg-color: {buttonHoverBgColor}; --focus-ring-color: {buttonColor};"
						>
							{p.button_text || $_('Mehr erfahren')}
						</PrismicLink>
					{/if}
				</div>
			{/if}
		</div>
	</Bounded>
	{#if waveBottom}
		<WaveEdge
			edge="bottom"
			color={bgColor || 'var(--page-bg-color)'}
			height={waveHeight}
			waves={waveCount}
			startAtMax={p.wave_start === 'Maximale Höhe'}
		/>
	{/if}
</section>

<style>
	:global(.text-and-cta-content) {
		zoom: var(--text-zoom-desktop, 1);
	}
	@media (max-width: 640px) {
		:global(.text-and-cta-content) {
			zoom: var(--text-zoom-mobile, 1);
		}
	}
</style>
