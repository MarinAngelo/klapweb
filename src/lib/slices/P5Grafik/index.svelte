<script lang="ts">
	import { _ } from '$lib/stores/i18n';
	import { isFilled } from '@prismicio/client';
	import { theme, THEME_DEFAULTS } from '$lib/stores/theme';
	import { get } from 'svelte/store';
	import { headerHeight } from '$lib/stores/headerHeight';
	import { convertNumber } from '$lib/utils/convertNumber';
	import { createBannerHeight } from '$lib/utils/bannerHeight';
	import { writable } from 'svelte/store';
	import { onMount, onDestroy } from 'svelte';
	import { isMobile } from '$lib/stores/isMobile';
	import { reveal } from '$lib/actions/reveal';
	import Bounded from '$lib/components/Bounded.svelte';
	import Button from '$lib/components/Button.svelte';
	import PrismicRichText from '$lib/components/PrismicRichText.svelte';
	import P5Canvas from '$lib/components/P5Canvas.svelte';
	import { mapAnimation } from '$lib/utils/animationMapper';
	import { getSketch, HUE_SKETCHES, DRIFT_SKETCHES } from '$lib/sketches';
	import { presetFontNames, presetFontUrls } from '$lib/utils/presetFonts';

	export let slice: any;
	export let slices: any = {};
	export let context: any = {};
	export let index: number = 0;

	const isTitelbereich = slice.variation === 'mitTitelbereich';
	const p = slice.primary;

	$: presetFont = (p.preset_font as string | null) || null;
	$: presetFontUrl = presetFont ? (presetFontUrls[presetFont] ?? null) : null;

	// sketchParams wird reaktiv aktualisiert (Svelte $:).
	// Da es ein Objekt ist, liest der Sketch in draw() immer die neusten Werte —
	// ohne neu initialisiert zu werden.
	const sketchParams = {
		bgColor: p.hintergrundfarbe || null,
		overlayColor: p.overlay_color || null,
		overlayOpacity: p.overlay_opacity != null ? convertNumber(p.overlay_opacity) : 0,
		bannerOverlap: p.banner_overlap ?? false,
		bannerHeight: p.banner_height ?? '100 %',
		color: p.color || null,
		imageUrl: p.image?.url || null
	};

	// Reaktiv aktualisieren wenn sich CMS-Daten ändern
	$: {
		sketchParams.bgColor = p.hintergrundfarbe || null;
		sketchParams.overlayColor = p.overlay_color || null;
		sketchParams.overlayOpacity = p.overlay_opacity != null ? convertNumber(p.overlay_opacity) : 0;
		sketchParams.bannerOverlap = p.banner_overlap ?? false;
		sketchParams.bannerHeight = p.banner_height ?? '100 %';
		sketchParams.color = p.color || null;
	}

	// CSS variable instead of the theme store: the store is empty in the prerendered HTML, so the
	// background would only appear after JavaScript has loaded — the canvas (p5) loads afterwards anyway
	$: canvasBg = p.hintergrundfarbe || 'var(--page-bg-color)';

	const sketch = getSketch(p.sketch_name, sketchParams);

	// «Text in Farben der Animation»: only sketches that publish their hue (--flow-hue-*)
	const flowText = isTitelbereich && p.text_flow_colors === true && HUE_SKETCHES.has(p.sketch_name);
	// «Text schwebt mit der Animation»: the sketch shifts the marked elements (data-flow-drift)
	const flowDrift =
		isTitelbereich && p.text_flow_drift === true && DRIFT_SKETCHES.has(p.sketch_name);
	// Button text + frame: hue in the middle of the screen (the button is centred)
	const flowButtonColor =
		'hsl(calc((var(--flow-hue-start, 0) + var(--flow-hue-end, 64)) / 2) 84% 69%)';

	// ---------------------------------------------------------------------------
	// Titelbereich-Variation
	// ---------------------------------------------------------------------------
	const sliceStore = writable(slice);
	$: sliceStore.set(slice);

	const bannerHeight = createBannerHeight(theme, headerHeight, sliceStore);

	const color = p.color || 'var(--text-color)';
	const bannerTop = p.banner_overlap ?? false;
	// Banner under the header → centre the content in the visible part below the header,
	// unless «Inhalt in der ganzen Höhe zentrieren» is set
	$: contentOffset =
		bannerTop && !p.center_full_height && $headerHeight ? `${$headerHeight}px` : undefined;

	$: if (isTitelbereich)
		theme.update((t) => ({
			...t,
			bannerTop,
			headerBgOpacity: convertNumber(p.header_bg_opacity ?? 0),
			hideHeaderOnLoad: p.hide_header_on_load ?? false
		}));

	onDestroy(() => {
		if (isTitelbereich) {
			theme.update((t) => ({
				...t,
				headerBgOpacity: THEME_DEFAULTS.headerBgOpacity,
				bannerTop: THEME_DEFAULTS.bannerTop,
				hideHeaderOnLoad: THEME_DEFAULTS.hideHeaderOnLoad
			}));
		}
	});

	$: overlayColor = p.overlay_color || 'transparent';
	$: overlayOpacity = p.overlay_opacity != null ? convertNumber(p.overlay_opacity) : 0.2;

	$: textOverlayColor = p.text_overlay_color || 'var(--text-color)';
	$: textOverlayOpacity =
		p.text_overlay_opacity != null ? convertNumber(p.text_overlay_opacity) : 0.2;
	$: switchOffTextOverlay = p.switch_off_text_overlay ?? false;

	const paddingMap: Record<string, string> = {
		klein: '1rem 2rem',
		mittel: '2rem 4rem',
		gross: '4rem 6rem'
	};
	$: textOverlayPadding =
		p.text_overlay_padding in paddingMap
			? paddingMap[p.text_overlay_padding]
			: paddingMap['mittel'];

	$: textOverlayPaddingMobileVal = p.text_overlay_padding_mobile as string | null | undefined;
	// Mobile differences only via CSS media queries (.p5-hero-*, ≤ 640 px): set in the prerendered
	// HTML already — switching them after hydration ($isMobile) shifted the whole content (CLS)
	$: fullScreenMobile = textOverlayPaddingMobileVal === 'Ganzer Bildschirm';
	$: mobileContentPadding =
		textOverlayPaddingMobileVal && !fullScreenMobile
			? (paddingMap[textOverlayPaddingMobileVal] ?? '0')
			: '0';

	const mobileTextScaleMap: Record<string, number> = {
		Klein: 0.8,
		Kleiner: 0.65,
		'Sehr klein': 0.5
	};
	$: mobileFontScale = mobileTextScaleMap[p.mobile_text_scale as string] ?? 1.0;

	$: buttonColor = p.button_color || null;
	$: buttonHoverColor = p.button_hover_color || null;
	$: buttonBgColor = p.button_bg_color || null;
	$: buttonHoverBgColor = p.button_hover_bg_color || null;

	// Standard-Variation: Animation + volle Viewportbreite
	$: anim = mapAnimation(p.animate, p.anim_direction, p.anim_delay, p.anim_duration);

	const fadeIn = { direction: 'up' as const, distance: '0px', duration: 2000, delay: 200 };

	onMount(() => {
		const check = () => isMobile.set(window.innerWidth <= 640);
		check();
		window.addEventListener('resize', check);
		return () => window.removeEventListener('resize', check);
	});
</script>

<svelte:head>
	{#if presetFontUrl}
		<link rel="stylesheet" href={presetFontUrl} />
	{/if}
</svelte:head>

{#if isTitelbereich}
	<!-- ── Titelbereich-Variation ── -->
	<!-- overflow-visible: identisch zu Titelbereich, damit margin-top-Trick für banner_overlap funktioniert -->
	<section
		class="relative z-0 overflow-visible"
		data-slice-type={slice.slice_type}
		data-slice-variation={slice.variation}
		style:background-color={canvasBg}
		style:color
		style:height={$bannerHeight}
		style:min-height={$bannerHeight === 'auto' ? '100vh' : 'unset'}
		style:font-family={presetFont
			? `'${presetFont}'`
			: isFilled.contentRelationship(p.font) && p.font.data?.name
				? p.font.data.name
				: 'inherit'}
	>
		<!-- p5 canvas als Hintergrund -->
		<div class="absolute inset-0 overflow-hidden pointer-events-none">
			<P5Canvas {sketch} width="100%" height="100%" />
		</div>

		<!-- Farb-Overlay über Canvas -->
		{#if overlayOpacity > 0}
			<div
				class="p5-hero-overlay absolute inset-0 pointer-events-none"
				style:background-color={overlayColor}
				style:--overlay-opacity={overlayOpacity}
				style:--overlay-opacity-mobile={textOverlayOpacity}
			></div>
		{/if}

		<!-- Titelbereich-Inhalt — wie im Titelbereich: absolute inset-0 statt margin-top -->
		<div
			class="absolute inset-0 z-10 flex items-center justify-center"
			style:padding-top={contentOffset}
		>
			<!-- Ganzer Bildschirm Mobile: Overlay füllt den gesamten Bereich -->
			{#if fullScreenMobile && !switchOffTextOverlay}
				<div
					class="p5-hero-mobile-only absolute inset-0 pointer-events-none"
					style:background-color={textOverlayColor}
					style:opacity={textOverlayOpacity}
					aria-hidden="true"
				></div>
			{/if}
			<Bounded tag="div" yPadding="none" class="w-full">
				<div class="relative w-full flex items-center justify-center">
					<!-- Box overlay: on mobile not with «Ganzer Bildschirm» or switched off -->
					<div
						class="absolute inset-0 pointer-events-none [border-radius:3rem]"
						class:p5-hero-desktop-only={fullScreenMobile || switchOffTextOverlay}
						style:background-color={textOverlayColor}
						style:opacity={textOverlayOpacity}
						aria-hidden="true"
					></div>
					<div
						use:reveal={fadeIn}
						class="p5-hero-content relative z-10 text-center"
						style:--pad={textOverlayPadding}
						style:--pad-mobile={mobileContentPadding}
					>
						<div
							class="p5-hero-zoom leading-loose tracking-wider-all"
							style:--mobile-zoom={mobileFontScale}
						>
							{#if p.text}
								<div
									class:flow-text={flowText}
									data-flow-drift={flowDrift || undefined}
									style:--page-color={color}
									style:color
								>
									<PrismicRichText field={p.text} />
								</div>
							{/if}
						</div>
						{#if isFilled.link(p.button_link)}
							<div class="mt-14" data-flow-drift-item={flowDrift || undefined}>
								<Button
									link={p.button_link}
									text={p.button_text || $_('Mehr erfahren')}
									color={flowText ? flowButtonColor : buttonColor || get(theme).pageButtonColor}
									bgColor={buttonBgColor || get(theme).pageButtonBgColor}
									hoverColor={buttonHoverColor || get(theme).pageButtonHoverColor}
									hoverBgColor={buttonHoverBgColor || get(theme).pageButtonHoverBgColor}
								/>
							</div>
						{/if}
					</div>
				</div>
			</Bounded>
		</div>
	</section>
{:else}
	<!-- ── Standard-Variation: Vollbild ── -->
	<section
		class="[width:100vw] [height:100vh] relative [left:50%] [right:50%] [margin-left:-50vw] [margin-right:-50vw] overflow-hidden"
		data-slice-type={slice.slice_type}
		data-slice-variation={slice.variation}
		style:background-color={canvasBg}
	>
		<P5Canvas {sketch} width="100%" height="100%" />
	</section>
{/if}

<style>
	.p5-hero-overlay {
		opacity: var(--overlay-opacity);
	}
	.p5-hero-content {
		padding: var(--pad);
	}
	.p5-hero-mobile-only {
		display: none;
	}
	@media (max-width: 640px) {
		.p5-hero-overlay {
			opacity: var(--overlay-opacity-mobile);
		}
		.p5-hero-content {
			padding: var(--pad-mobile);
		}
		.p5-hero-zoom {
			zoom: var(--mobile-zoom);
		}
		.p5-hero-mobile-only {
			display: block;
		}
		.p5-hero-desktop-only {
			display: none;
		}
	}

	/* «Text in Farben der Animation»: gradient with the particle colours (HSB 55/95 =
	   HSL 84 %/69 %), fixed to the viewport like the canvas → each letter has the colour of the
	   particles below it. Fallback = first frame (before p5 has loaded) */
	.flow-text :global(:is(h1, h2, h3, h4, p, li)) {
		--flow-start: var(--flow-hue-start, 0);
		--flow-end: var(--flow-hue-end, 64);
		background-image: linear-gradient(
			90deg,
			hsl(var(--flow-start) 84% 69%),
			hsl(calc((var(--flow-start) + var(--flow-end)) / 2) 84% 69%),
			hsl(var(--flow-end) 84% 69%)
		);
		background-attachment: fixed;
		-webkit-background-clip: text;
		background-clip: text;
		-webkit-text-fill-color: transparent;
		color: transparent;
	}
</style>
