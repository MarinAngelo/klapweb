<script lang="ts">
	import { _ } from '$lib/stores/i18n';
	import { page } from '$app/stores';
	import { theme } from '$lib/stores/theme';
	import { headerHeight } from '$lib/stores/headerHeight';
	import type { Content, PrismicDocument } from '@prismicio/client';
	import { asText } from '@prismicio/client';
	import { afterUpdate, onMount } from 'svelte';
	import { isMenuOpen } from '$lib/stores/isMenuOpen';
	import { isLightboxOpen } from '$lib/stores/isLightboxOpen';
	import { navDropdownOpen } from '$lib/stores/navDropdownOpen';
	import { designPreview } from '$lib/stores/designPreview';
	import { fade } from 'svelte/transition';
	import { PrismicImage, PrismicText } from '@prismicio/svelte';
	import { hexToRgba } from '$lib/utils/color';
	import Bounded from './Bounded.svelte';
	import Navbar from './Navbar.svelte';

	export let settings: Content.SettingsDocument | undefined;
	export let navigation: Content.NavigationDocument | undefined;
	export let prismicTheme: PrismicDocument | undefined;
	export let lang: string | undefined;
	export let locales: string[] | undefined;
	export let showSwitcher: boolean | undefined;
	export let allAlternates: any[] = [];
	export let mainLang: string | undefined;
	export let userBackendActive: boolean = false;
	export let user: { name: string; email: string } | null = null;

	// --- STATE ---
	let headerEl: HTMLElement | undefined;
	// With bottom curve: header surface + wave are painted in one backdrop layer (see markup)
	let backdropEl: HTMLElement | undefined;
	let observer: ResizeObserver;
	let landscapeQuery: MediaQueryList; // Neu: Listener für Landscape
	let revealRafId: number;
	let bgFadeRafId: number;

	function handleRevealScroll() {
		cancelAnimationFrame(revealRafId);
		revealRafId = requestAnimationFrame(() => {
			if (!headerEl) return;
			headerEl.style.transition = 'opacity 1.2s ease';
			headerEl.style.opacity = '1';
		});
	}

	function handleBgFadeScroll() {
		cancelAnimationFrame(bgFadeRafId);
		bgFadeRafId = requestAnimationFrame(() => {
			if (!headerEl || $isMenuOpen) return;
			const heroEl = document.querySelector(
				'[data-slice-type="hero"], [data-slice-type="p5_grafik"]'
			) as HTMLElement | null;
			const opacity = getScrollOpacity(heroEl);
			const bg = hexToRgba(headerBgColor, opacity);
			headerEl.style.setProperty('--navbar-current-bg', bg);
			if (useBackdrop && backdropEl) {
				backdropEl.style.opacity = String(opacity);
			} else {
				headerEl.style.backgroundColor = bg;
			}
		});
	}

	function getScrollOpacity(heroEl?: HTMLElement | null): number {
		const scrollY = window.scrollY;
		const delay = window.innerHeight * 0.5;
		if (scrollY < delay) return headerBgOpacity;
		const heroBottom = heroEl ? heroEl.offsetTop + heroEl.offsetHeight : window.innerHeight;
		const progress = Math.max(0, Math.min(1, (scrollY - delay) / (heroBottom - delay)));
		return headerBgOpacity + (1 - headerBgOpacity) * progress;
	}

	function syncCurveToHeader() {
		if (!backdropEl) return;
		backdropEl.style.opacity = $isMenuOpen ? '1' : String(getScrollOpacity());
	}

	afterUpdate(() => requestAnimationFrame(syncCurveToHeader));

	// --- STANDARDWERTE ---
	$: logoHeight = prismicTheme?.data?.logo_height || $theme.logoHeight;
	$: logoColor = prismicTheme?.data?.logo_color || null;
	$: isSvgLogo = !!prismicTheme?.data?.logo?.url?.toLowerCase().includes('.svg');
	$: siteTitleFontSize = prismicTheme?.data?.site_title_font_size || $theme.siteTitleFontSize;
	$: siteTitleFont = prismicTheme?.data?.site_title_font?.data?.name || $theme.siteTitleFont;
	$: logoLabel =
		settings?.data?.site_name || asText(settings?.data?.site_title) || $_('Startseite');
	$: siteSubtitleFontSize =
		prismicTheme?.data?.site_sub_title_font_size || $theme.siteSubtitleFontSize;
	$: headerLinkFontSize = prismicTheme?.data?.header_link_font_size || $theme.headerLinkFontSize;
	$: headerLinkColor =
		$designPreview.headerLinkColor ||
		prismicTheme?.data?.header_link_color ||
		$theme.headerLinkColor;
	$: headerLinkHoverColor =
		$designPreview.headerLinkHoverColor ||
		prismicTheme?.data?.header_link_hover_color ||
		$theme.headerLinkHoverColor;

	// bannerTop direkt aus den Seitendaten lesen, nicht aus dem Store
	// Alle Slice-Typen berücksichtigen, die als Vollbild-Banner fungieren können
	$: bannerTop = (() => {
		const slices = $page.data?.page?.data?.slices;
		if (!Array.isArray(slices)) return false;

		const bannerSlice = slices.find(
			(s: any) =>
				(s.slice_type === 'hero' ||
					s.slice_type === 'galerie' ||
					(s.slice_type === 'p5_grafik' && s.variation === 'mitTitelbereich') ||
					(s.slice_type === 'text_with_image' && s.variation === 'titelbereich')) &&
				s.primary?.banner_overlap === true
		);
		return !!bannerSlice;
	})();

	$: headerColor = $designPreview.headerColor || $theme.headerColor;

	$: headerBgColor =
		$designPreview.headerBgColor || prismicTheme?.data?.header_bg_color || $theme.headerBgColor;
	// Design Studio preview ($designPreview) wins over the saved theme values
	$: bottomCurveEnabled =
		$designPreview.headerCurve ?? prismicTheme?.data?.header_bottom_curve === true;
	// The curve is part of the header surface → always the header background colour
	$: bottomCurveColor = headerBgColor;
	$: bottomCurveHeight =
		$designPreview.headerCurveHeight ?? prismicTheme?.data?.header_bottom_curve_height ?? 32;
	$: bottomCurveAmplitude =
		$designPreview.headerCurveAmplitude ?? prismicTheme?.data?.header_bottom_curve_amplitude ?? 16;
	$: bottomCurveWaves =
		$designPreview.headerCurveWaves ?? prismicTheme?.data?.header_bottom_curve_waves ?? 1;
	$: bottomCurveStartAtMax =
		($designPreview.headerCurveStart ?? prismicTheme?.data?.header_bottom_curve_start) ===
		'Maximale Höhe';
	// Header surface and wave share one fully opaque layer whose opacity is faded as a whole:
	// the wave can overlap the surface by 1px (no hairline on fractional device pixel ratios)
	// without the overlap looking darker while the header is semi-transparent.
	$: useBackdrop = bottomCurveEnabled && bottomCurveHeight > 0;
	$: bottomCurvePath = (() => {
		const points = 32;
		const values = Array.from({ length: points + 1 }, (_, index) => {
			const x = (index / points) * 100;
			const curve =
				(bottomCurveAmplitude / 2) *
				(1 - Math.cos((index / points) * bottomCurveWaves * Math.PI * 2));
			const y = bottomCurveStartAtMax ? bottomCurveHeight - curve : curve;
			return `${x},${y}`;
		});
		return `M 0,0 L 100,0 L ${values.reverse().join(' L ')} Z`;
	})();
	// headerBgOpacity wird nur aus dem Titelbereich-Slice gesetzt, nicht aus prismicTheme
	// Opaque while the header is edited in the Design Studio (otherwise invisible over a banner)
	$: headerBgOpacity = $designPreview.headerSelected ? 1 : $theme.headerBgOpacity;
	// Wechsle zwischen transparent und fester Farbe basierend auf Menü-Status
	$: computedBgColor = $isMenuOpen ? headerBgColor : hexToRgba(headerBgColor, headerBgOpacity);
	$: if (headerEl) {
		headerEl.style.setProperty('--navbar-current-bg', computedBgColor);
	}
	// New colour (e.g. Design Studio preview): the binding above resets the background to the
	// start opacity (transparent over a banner) → re-apply the scroll-dependent opacity
	$: if (headerEl && headerBgColor && headerBgOpacity >= 0) handleBgFadeScroll();

	function updateHeaderHeight() {
		// 1. ZUERST PRÜFEN: Mobile Landscape?
		// Wenn ja -> Sofort 0 zurückgeben und abbrechen.
		if (landscapeQuery && landscapeQuery.matches) {
			headerHeight.set(0);
			return;
		}

		// 2. Ansonsten: Messen (offsetHeight = 0 bei display:none, klappt auch bei position:fixed)
		headerHeight.set(headerEl ? headerEl.offsetHeight : 0);
	}

	onMount(() => {
		// A. Media Query definieren: Touch + Querformat
		landscapeQuery = window.matchMedia('(pointer: coarse) and (orientation: landscape)');

		// B. Event Listener: Wenn man das Handy dreht, sofort updateHeaderHeight feuern
		// (Das ist schneller als der ResizeObserver)
		landscapeQuery.addEventListener('change', updateHeaderHeight);

		// C. Normaler Observer
		observer = new ResizeObserver(updateHeaderHeight);

		// Initialer Aufruf
		updateHeaderHeight();
		requestAnimationFrame(syncCurveToHeader);

		// Zusätzlicher Resize Listener für Desktop
		window.addEventListener('resize', updateHeaderHeight);

		// Hintergrund-Opacity beim Scrollen einblenden (nur sticky)
		window.addEventListener('scroll', handleBgFadeScroll, { passive: true });

		// Kopfzeile beim Laden ausblenden, erst beim Scrollen einblenden
		if (hideHeaderOnLoad && headerEl) {
			// transition-all sofort deaktivieren, damit opacity snap ohne Animation
			headerEl.style.transition = 'none';
			headerEl.style.opacity = '0';
			requestAnimationFrame(() => {
				if (headerEl) headerEl.style.transition = '';
			});
			window.addEventListener('scroll', handleRevealScroll, { passive: true, once: true });
		}

		return () => {
			window.removeEventListener('resize', updateHeaderHeight);
			if (landscapeQuery) landscapeQuery.removeEventListener('change', updateHeaderHeight);
			if (observer) observer.disconnect();
			headerHeight.set(0);
			window.removeEventListener('scroll', handleRevealScroll);
			window.removeEventListener('scroll', handleBgFadeScroll);
			cancelAnimationFrame(revealRafId);
			cancelAnimationFrame(bgFadeRafId);
		};
	});

	$: if (headerEl && observer) {
		observer.disconnect();
		observer.observe(headerEl);
		updateHeaderHeight();
	}

	$: currentPath = $page.url.pathname;
	$: hideHeaderOnLoad = $theme.hideHeaderOnLoad;
	$: stickyHeader = prismicTheme?.data?.sticky_header ?? false;
	// Sticky without banner: «sticky» keeps the header in the flow already in the server HTML
	// (no padding added after measuring → no layout shift); over a banner it stays fixed
	$: headerPosition = stickyHeader
		? bannerTop
			? 'fixed'
			: 'sticky'
		: bannerTop
			? 'absolute'
			: 'relative';
	// Theme «Hintergrund unscharf bei offenem Menü» (feature erweiterte_gestaltung): blur below the header
	$: dropdownBlur =
		!!$page.data.navDropdownBlurAllowed &&
		((prismicTheme?.data as any)?.nav_dropdown_blur ?? false);
</script>

{#if dropdownBlur && $navDropdownOpen}
	<div class="nav-dropdown-blur" transition:fade={{ duration: 200 }} aria-hidden="true"></div>
{/if}

<header
	bind:this={headerEl}
	data-design-element="header"
	data-design-label="Kopfzeile"
	class="smart-header w-full transition-all duration-700 ease-in-out pointer-events-auto"
	class:opacity-0={$isLightboxOpen}
	class:pointer-events-none={$isLightboxOpen}
	style:position={headerPosition}
	style:top="0"
	style:left="0"
	style:z-index="9999"
	style:background-color={useBackdrop ? 'transparent' : computedBgColor}
	style:color={headerColor}
>
	{#if useBackdrop}
		<div
			class="header-backdrop"
			bind:this={backdropEl}
			aria-hidden="true"
			style:opacity={$isMenuOpen ? 1 : headerBgOpacity}
		>
			<div class="header-backdrop-fill" style:background-color={headerBgColor}></div>
			<svg
				class="header-bottom-curve"
				viewBox={`0 0 100 ${bottomCurveHeight}`}
				preserveAspectRatio="none"
				style:height="{bottomCurveHeight}px"
			>
				<path d={bottomCurvePath} fill={bottomCurveColor} />
			</svg>
		</div>
	{/if}
	<Bounded
		tag="div"
		yPadding="none"
		tMargin="lg"
		fullWidth={prismicTheme?.data?.full_screen_width === true}
	>
		<div class="flex items-stretch justify-between w-full">
			<div class="logo m-0 flex items-center">
				{#if prismicTheme?.data?.logo?.url}
					<a
						href={lang === mainLang ? '/' : `/${lang}`}
						class="flex items-center mt-5 mb-5"
						aria-label={logoLabel}
					>
						{#if isSvgLogo && logoColor}
							{@const dims = prismicTheme.data.logo.dimensions}
							<div
								class="logo-mask"
								class:w-auto={!dims}
								style:height="{logoHeight}rem"
								style:aspect-ratio={dims ? `${dims.width} / ${dims.height}` : undefined}
								style:background-color={logoColor}
								style:--logo-url="url('{prismicTheme.data.logo.url}')"
							></div>
						{:else}
							<PrismicImage
								field={prismicTheme.data.logo}
								alt={prismicTheme.data.logo.alt || ''}
								class="w-auto"
								style="height: {logoHeight}rem;"
							/>
						{/if}
					</a>
				{:else if settings?.data}
					<a
						href={lang === mainLang ? '/' : `/${lang}`}
						class="site-title-link mt-6 mb-6 inline-block"
						style:color={headerLinkColor}
						aria-label={logoLabel}
					>
						<span
							class="text-xl font-semibold tracking-tight site-title-text"
							style:font-size="{siteTitleFontSize}rem"
							style:font-family={siteTitleFont ? siteTitleFont : 'var(--page-font), sans-serif'}
						>
							<PrismicText field={settings.data.site_title} /><br />
						</span>
						<span
							class="site-title-text"
							style:font-size="{siteSubtitleFontSize}rem"
							style:font-family={siteTitleFont ? siteTitleFont : 'var(--page-font), sans-serif'}
						>
							<PrismicText field={settings.data.site_sub_title} class="text-sm" />
						</span>
					</a>
				{/if}
			</div>

			{#if navigation && settings && prismicTheme}
				<Navbar
					{navigation}
					animatedMenuIcon={prismicTheme?.data?.animated_mobile_menu === true}
					headerBgColor={computedBgColor}
					{headerLinkColor}
					{headerLinkFontSize}
					{headerLinkHoverColor}
					{currentPath}
					{headerHeight}
					{lang}
					{locales}
					{showSwitcher}
					{allAlternates}
					{userBackendActive}
					{user}
					headerLinkFont={prismicTheme?.data?.header_link_font?.data?.name || $theme.headerLinkFont}
				/>
			{/if}
		</div>
	</Bounded>
</header>

<style>
	@media (orientation: landscape) and (pointer: coarse) {
		.smart-header {
			display: none !important;
		}
	}
	/* Below the header content (header has z-index → own stacking context) */
	.header-backdrop {
		position: absolute;
		inset: 0;
		z-index: -1;
		pointer-events: none;
		transition: opacity 0.7s ease-in-out;
	}
	.header-backdrop-fill {
		position: absolute;
		inset: 0;
	}
	.header-bottom-curve {
		position: absolute;
		left: 0;
		/* overlap the surface by 1px → no hairline between header and wave */
		top: calc(100% - 1px);
		width: 100%;
		display: block;
	}
</style>
