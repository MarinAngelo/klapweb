<script lang="ts">
	import { _ } from '$lib/stores/i18n';
	import '../app.css';
	import { onMount } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { page } from '$app/stores';
	import { browser, building, dev } from '$app/environment';
	import { PrismicPreview } from '@prismicio/svelte/kit';
	import { asText } from '@prismicio/client';

	import { repositoryName, createClient } from '$lib/prismicio';
	import { preferredLang, uiLang, translationNoticeShown } from '$lib/stores/preferredLang';
	import { withDocumentLinkUrls } from '$lib/utils/documentLinks';
	import { localFontCss } from '$lib/fontSources.js';
	import { linkContext } from '$lib/stores/linkContext';
	import { staticRoutes, getLangBase } from '$lib/i18n/i18n'; // getLangBase importiert

	import Header from '$lib/components/Header.svelte';
	import ChatWidget from '$lib/components/ChatWidget.svelte';
	import FooterLegalLinks from '$lib/components/FooterLegalLinks.svelte';
	import Footer from '$lib/components/Footer.svelte';
	import Bounded from '$lib/components/Bounded.svelte';
	import KlapStudio from '$lib/components/KlapStudio.svelte';
	import PageUpButton from '$lib/components/PageUpButton.svelte';
	import PreviewNotice from '$lib/components/PreviewNotice.svelte';
	import CookieBanner from '$lib/components/CookieBanner.svelte';
	import MissingTranslationModal from '$lib/components/MissingTranslationModal.svelte';

	import CrosshairDevTool from '$lib/components/CrosshairDevTool.svelte';

	import { updateTheme, updateContrastColors } from '$lib/utils/themeUpdater';
	import { theme } from '$lib/stores/theme';
	import { variables, richVariables } from '$lib/stores/variables';
	import { currencySelection } from '$lib/stores/currency';
	import { addonRows } from '$lib/stores/addonRows';
	import { getFontSize } from '$lib/utils/fontMapper';
	import { reveal } from '$lib/actions/reveal';
	import { parseCurrencyCode } from '$lib/pricing';
	import { showCrosshair } from '$lib/stores/showCrosshair';
	import { errorPageLanding } from '$lib/stores/errorPageLanding';

	const titleFadeIn = { direction: 'up' as const, distance: '0px', duration: 2000, delay: 200 };
	const titleNoAnim = { direction: 'none' as const };
	$: titleAnimation = prismicTheme?.data?.heading_animation === false ? titleNoAnim : titleFadeIn;

	export let data: any;

	// 1. REAKTIVE DATEN
	$: ({
		settings,
		navigation,
		prismicTheme,
		fonts,
		lang,
		locales,
		mainLang,
		userBackendActive,
		chatActive,
		pwaActive,
		chatBotName,
		chatGreeting,
		klapstudioActive,
		user
	} = data);
	$: dynamicDefaultLang = mainLang || 'de-de';
	$: showSwitcher = !!settings?.data?.show_language_switcher;
	$: searchIndexed =
		($page.route.id ?? '').startsWith('/[[lang=lang]]') &&
		($page.data?.page?.data as any)?.password_protected !== true;
	$: if (typeof document !== 'undefined' && lang) document.documentElement.lang = lang;

	// --- SEO & METADATEN ---
	$: siteName = settings?.data?.site_name || asText(settings?.data?.site_title) || '';
	// Error pages (+error.svelte): own title, HTTP status stays unchanged
	$: errorTitle = $page.error
		? $page.status === 404
			? $_('Seite nicht gefunden')
			: $_('Ein Fehler ist aufgetreten')
		: '';
	// Page with «Keine Indexierung» (no_index, page-level): only its own SEO values — no title suffix,
	// description or share image from the settings (site-wide «Ganze Website nicht indexieren» excluded)
	$: pageNoIndex = $page.data?.no_index === true || $page.data?.page?.data?.no_index === true;
	$: ownTitle = errorTitle || $page.data?.meta_title || $page.data?.title || '';
	$: pageTitle = pageNoIndex
		? ownTitle || siteName
		: ownTitle || settings?.data?.meta_title || siteName;
	$: finalTitle = pageNoIndex || pageTitle === siteName ? pageTitle : `${pageTitle} | ${siteName}`;
	$: finalDesc =
		$page.data?.meta_description ||
		(pageNoIndex ? '' : asText(settings?.data?.meta_description)) ||
		'';
	$: ownImage = $page.data?.meta_image || $page.data?.page?.data?.meta_image?.url || '';
	$: finalImage = pageNoIndex
		? ownImage
		: ownImage || settings?.data?.meta_image?.url || $page.data?.mainShareImage || '';
	$: faviconUrl = settings?.data?.favicon?.url || '/favicon.png';
	$: appleTouchIconUrl =
		settings?.data?.app_icon?.['180']?.url || settings?.data?.app_icon?.url || null;
	$: pwaThemeColor = settings?.data?.pwa_theme_color || null;
	// Prismic field «Keine Indexierung» (no_index) of the page document; routes can also set data.no_index
	$: noIndex =
		data?.siteNoIndex === true ||
		$page.data?.no_index === true ||
		$page.data?.page?.data?.no_index === true;

	// --- DOMAIN & URL ---
	$: rawDomain = settings?.data?.domain || 'klap-web.ch';
	$: cleanBaseUrl = (rawDomain.startsWith('http') ? rawDomain : `https://${rawDomain}`).replace(
		/\/$/,
		''
	);
	$: currentUrl = `${cleanBaseUrl}${$page.url.pathname}`;

	// --- 2. SWITCHER & ALTERNATES LOGIK (KORRIGIERT) ---
	$: allAlternates = (() => {
		// Fallback für Error Pages
		if ($page.status !== 200) {
			return (locales || []).map((l: string) => ({
				lang: l,
				href: l === dynamicDefaultLang ? '/' : `/${l}`,
				verified: false
			}));
		}

		// Prismic document of the current page (pages: data.page, ressource: data.doc, leistung: data.leistung)
		const p = $page.data.page ?? $page.data.doc ?? $page.data.leistung;
		const segments = $page.url.pathname.split('/').filter(Boolean);
		// Prismic-Vorschau (/preview/…): Präfix ignorieren
		if (segments[0] === 'preview') segments.shift();
		const isLangSegment = locales?.includes(segments[0]);
		const currentSlug = isLangSegment ? segments[1] : segments[0];
		// Route prefix before the UID, e.g. "/ressource" or "/leistung" (empty for normal pages)
		const pathSegments = isLangSegment ? segments.slice(1) : segments;
		const routePrefix = $page.params.uid
			? pathSegments
					.slice(0, -1)
					.map((seg) => `/${seg}`)
					.join('')
			: '';

		// A. Statische Routen Mapping (Fix für /undefined)
		for (const key in staticRoutes) {
			const mapping = staticRoutes[key];
			if (Object.values(mapping).includes(currentSlug)) {
				return (locales || []).map((l) => {
					const base = getLangBase(l); // Nutzt 'de' oder 'en'
					const targetSlug = mapping[base];

					const prefix = l === dynamicDefaultLang ? '' : `/${l}`;
					return {
						lang: l,
						href: `${prefix}/${targetSlug}`,
						verified: true // static route exists in every language
					};
				});
			}
		}

		// B. Prismic Dokumente mit Übersetzungen
		if (p?.alternate_languages?.length > 0) {
			// Current language included as well, otherwise the switcher builds it without routePrefix
			return [{ lang: p.lang ?? lang, uid: p.uid }, ...p.alternate_languages].map((alt: any) => ({
				lang: alt.lang,
				href:
					(alt.lang === dynamicDefaultLang ? '' : `/${alt.lang}`) +
					routePrefix +
					`/${alt.uid === 'home' ? '' : alt.uid}`,
				verified: true // real translation in Prismic
			}));
		}

		// C. Fallback (Gleiche UID/Segment in andere Sprache)
		return (locales || []).map((l: string) => {
			const prefix = l === dynamicDefaultLang ? '' : `/${l}`;
			const currentUid = $page.params.uid || currentSlug || 'home';
			const slug = currentUid === 'home' ? '' : `/${currentUid}`;
			return {
				lang: l,
				href: `${prefix}${routePrefix}${slug}`,
				// Own language exists; routes under [[lang=lang]] without Prismic document (warenkorb,
				// beauftragung …) exist in every language; otherwise a guessed URL (not for SEO/switcher)
				verified: l === lang || (!p && !!$page.route.id?.startsWith('/[[lang=lang]]'))
			};
		});
	})().map((item) => ({
		...item,
		href: item.href.replace(/\/+$/, '') || '/'
	}));

	// --- SEO HREFLANG ---
	// --- REMEMBERED LANGUAGE ---
	// Pages under /<locale>/… and the language switcher set the preference. On a page without
	// translation (main language URL) header, footer and UI texts stay in that language.
	$: if (browser && showSwitcher && lang !== mainLang && $page.status === 200 && !isAdminPage)
		preferredLang.set(lang);
	$: wantedChromeLang =
		browser &&
		showSwitcher &&
		!isAdminPage &&
		lang === mainLang &&
		$preferredLang &&
		$preferredLang !== mainLang &&
		locales?.includes($preferredLang)
			? $preferredLang
			: lang;

	// Settings + navigation of the remembered language, loaded once per language in the browser
	let chromeData: Record<string, { settings: any; navigation: any }> = {};
	const chromeLoading = new Set<string>();
	async function loadChrome(l: string) {
		chromeLoading.add(l);
		const client = createClient();
		try {
			const [s, n] = await Promise.all([
				client.getSingle('settings', { lang: l }),
				client.getSingle('navigation', { lang: l })
			]);
			chromeData = { ...chromeData, [l]: { settings: s, navigation: n } };
		} catch {
			// no settings/navigation in that language → stay in the page language
		}
	}
	$: if (
		wantedChromeLang !== lang &&
		!chromeData[wantedChromeLang] &&
		!chromeLoading.has(wantedChromeLang)
	)
		loadChrome(wantedChromeLang);
	$: chrome = wantedChromeLang !== lang ? chromeData[wantedChromeLang] : undefined;
	$: chromeLang = chrome ? wantedChromeLang : lang;
	$: chromeSettings = chrome?.settings ?? settings;
	// Document links to ressource/leistung get their url here (not in the Route Resolver)
	// Internal links of a secondary language navigation keep the /<lang> prefix
	$: chromeNavigation = withDocumentLinkUrls(
		chrome?.navigation ?? navigation,
		dynamicDefaultLang,
		chromeLang,
		locales ?? []
	);
	$: uiLang.set(chromeLang !== lang ? chromeLang : null);
	$: linkContext.set({ lang: chromeLang, mainLang: dynamicDefaultLang, locales: locales ?? [] });

	// Page exists in the remembered language (e.g. link from German content) → open the translation
	$: if (browser && wantedChromeLang !== lang && $page.status === 200) {
		const doc = $page.data.page ?? $page.data.doc ?? $page.data.leistung;
		const target = doc?.alternate_languages?.some((a: any) => a.lang === wantedChromeLang)
			? allAlternates.find((a: any) => a.lang === wantedChromeLang)?.href
			: null;
		if (target && target !== $page.url.pathname)
			goto(target + $page.url.search + $page.url.hash, { replaceState: true });
		// Prismic page without translation (e.g. link in the English navigation to the German
		// page) → notice in the remembered language, the page stays in the main language
		else if (!target && doc && !translationNoticeShown.has($page.url.pathname)) {
			translationNoticeShown.add($page.url.pathname);
			missingTranslationNotice = { lang: wantedChromeLang, path: $page.url.pathname };
		}
	}
	// Inline <head> script (runs before the first paint on full page loads); client-side
	// navigations are handled by the reactive redirect above
	// Legal page from a landing page: hide header/footer before hydration (no flash of navigation)
	const legalLandingScript = `<script>if(/[?&]landing(=|&|$)/.test(location.search))document.documentElement.classList.add('legal-landing')<\/script>`;
	const rememberedLangScript = `<script>(function(){try{var pref=localStorage.getItem('klap_lang');if(!pref)return;var links=[].slice.call(document.querySelectorAll('link[rel=alternate][hreflang]'));var first=location.pathname.split('/')[1];if(links.some(function(l){return l.hreflang===first}))return;var t=links.filter(function(l){return l.hreflang===pref})[0];if(!t)return;var path=new URL(t.href).pathname;if(path!==location.pathname)location.replace(path+location.search+location.hash)}catch(e){}})()<\/script>`;

	// Shown once per page and visit (translationNoticeShown)
	let missingTranslationNotice: { lang: string; path: string } | null = null;

	// Hreflang only for pages that really exist in the language (no guessed URLs → no 404s for search engines)
	$: verifiedAlternates = allAlternates.filter((alt) => alt.verified);
	$: seoAlternates =
		verifiedAlternates.length > 1
			? verifiedAlternates.map((alt) => ({
					lang: alt.lang,
					href: `${cleanBaseUrl}${alt.href}`
				}))
			: [];
	$: xDefaultAlternate = seoAlternates.length
		? verifiedAlternates.find((a) => a.lang === dynamicDefaultLang)
		: undefined;

	// --- VARIABLES / TOKEN MAP ---
	// Nur updaten wenn sich der Inhalt wirklich geändert hat (verhindert Re-Render-Kaskade).
	// Nach dem ersten Geo-Override wird dieser bei späteren Änderungen ebenfalls neu angewendet.
	// Page-level tokens injected from E-Commerce fields:
	//   {{Preis}}            – base price
	//   {{Rabatt}}           – discount %
	//   {{Anzahlung}}        – deposit %
	//   {{PreisRabatt}}      – Preis × (1 − Rabatt/100)
	//   {{AnzahlungBetrag}}  – PreisRabatt × Anzahlung/100
	//   {{Restbetrag}}       – PreisRabatt − AnzahlungBetrag
	$: richVariables.set(data.richVariables ?? {});
	let _prevVarsStr = '{}';
	$: {
		const base = data.variables ?? {};
		const pd = $page.data?.page?.data ?? {};
		const price: number | null = pd.ecommerce_price_chf ?? null;
		const discountPct: number | null = pd.ecommerce_discount_percent ?? null;
		const globalDepositPct: number | null =
			(data.settings?.data as any)?.global_deposit_percent ?? null;
		const depositPct: number | null = pd.ecommerce_deposit_percent ?? globalDepositPct;
		const billingType: string | null = pd.ecommerce_billing_type ?? null;

		// Currency: use selected override if set, otherwise base currency from settings
		const baseCurrency =
			parseCurrencyCode((data.settings?.data as any)?.invoice_currency as string) || 'CHF';
		const sel = $currencySelection;
		const activeCurrency = sel?.code ?? baseCurrency;
		const rate = sel && sel.code !== baseCurrency ? (sel.rates[sel.code] ?? 1) : 1;
		function fmt(n: number) {
			return new Intl.NumberFormat('de-CH', { style: 'currency', currency: activeCurrency }).format(
				n * rate
			);
		}

		const pageTokens: Record<string, string> = {};
		if (billingType) {
			pageTokens['Abrechnungsart'] = billingType;
		}
		if (price != null) {
			pageTokens['Preis'] = fmt(price);
			const priceAfterDiscount = discountPct != null ? price * (1 - discountPct / 100) : price;
			if (discountPct != null) {
				pageTokens['Rabatt'] = String(discountPct);
				pageTokens['PreisRabatt'] = fmt(priceAfterDiscount);
			}
			if (depositPct != null) {
				pageTokens['Anzahlung'] = String(depositPct);
				const depositAmount = (priceAfterDiscount * depositPct) / 100;
				pageTokens['AnzahlungBetrag'] = fmt(depositAmount);
				pageTokens['Restbetrag'] = fmt(priceAfterDiscount - depositAmount);
			}
			// Total = main price + all addon prices (only injected when addons exist)
			const rawAddons: Array<{ displayAmount: number | null }> = $page.data?.addonRows ?? [];
			if (rawAddons.length > 0) {
				const addonSum = rawAddons.reduce((s, a) => s + (a.displayAmount ?? 0), 0);
				pageTokens['Total'] = fmt(priceAfterDiscount + addonSum);
			}
		}

		const v = Object.keys(pageTokens).length > 0 ? { ...base, ...pageTokens } : base;
		const s = JSON.stringify(v);
		if (s !== _prevVarsStr) {
			_prevVarsStr = s;
			variables.set(v);
		}
	}

	// Addon rows for Preisaufstellung slice — populated from page server data
	$: {
		const raw: Array<{ label: string; displayAmount: number | null; billingType: string | null }> =
			$page.data?.addonRows ?? [];
		const sel = $currencySelection;
		const baseCurrency =
			parseCurrencyCode((data.settings?.data as any)?.invoice_currency as string) || 'CHF';
		const activeCurrency = sel?.code ?? baseCurrency;
		const rate = sel && sel.code !== baseCurrency ? (sel.rates[sel.code] ?? 1) : 1;
		addonRows.set(
			raw
				.filter((a) => a.displayAmount != null)
				.map((a) => ({
					label: a.label,
					price: new Intl.NumberFormat('de-CH', {
						style: 'currency',
						currency: activeCurrency
					}).format((a.displayAmount as number) * rate),
					billingType: a.billingType
				}))
		);
	}

	// --- THEME & FONTS ---
	// Sofort synchron ausführen (verhindert Flash beim ersten Render)
	updateTheme(data);
	// Reaktiv bei Datenänderungen (z.B. Seitennavigation)
	$: {
		updateTheme(data);
	}
	// Page-level Farbüberschreibung: überschreibt globale Theme-Farben pro Seite
	// Läuft bei jeder Navigation ($page.data ändert sich immer).
	// Ohne Override: globale Farben explizit zurücksetzen (layout `data` ändert
	// sich bei Client-Navigation nicht zwingend, daher kein Verlassen auf Block 1).
	$: {
		const pd = $page.data?.page?.data ?? {};
		const overrideBg: string | null = pd.page_bg_color ?? null;
		const overrideColor: string | null = pd.page_color ?? null;
		const overrideLinkColor: string | null = pd.page_link_color ?? null;
		if (overrideBg || overrideColor || overrideLinkColor) {
			theme.update((t) => ({
				...t,
				...(overrideBg ? { pageBgColor: overrideBg } : {}),
				...(overrideColor ? { pageColor: overrideColor } : {}),
				...(overrideLinkColor ? { pageLinkColor: overrideLinkColor } : {})
			}));
			if (typeof document !== 'undefined') {
				if (overrideBg) document.documentElement.style.setProperty('--page-bg-color', overrideBg);
				if (overrideColor)
					document.documentElement.style.setProperty('--page-color', overrideColor);
				if (overrideLinkColor)
					document.documentElement.style.setProperty('--page-link-color', overrideLinkColor);
			}
		} else {
			// Keine seiten-spezifischen Farben → globale Theme-Farben wiederherstellen.
			// Wichtig: CSS-Variablen ZUERST löschen, sonst liest updateTheme via
			// getCssVar() den alten Override-Wert zurück (zirkuläre Überschreibung).
			if (typeof document !== 'undefined') {
				document.documentElement.style.removeProperty('--page-color');
				document.documentElement.style.removeProperty('--page-bg-color');
				document.documentElement.style.removeProperty('--page-link-color');
			}
			updateTheme(data);
		}
	}
	// Text colors with enough contrast on panels/buttons (follows page-level overrides too)
	$: updateContrastColors($theme.pageColor, $theme.pageBgColor);
	$: pageFontName =
		prismicTheme?.data?.page_font?.data?.name ||
		fonts?.find((f: any) => f.id === prismicTheme?.data?.page_font?.id)?.data?.name ||
		$theme.pageFont ||
		'';
	$: if (typeof document !== 'undefined') {
		document.body.style.fontFamily = pageFontName ? `'${pageFontName}', sans-serif` : '';
	}
	$: cssMobileSize = getFontSize(prismicTheme?.data?.base_font_size_mobile);
	$: cssDesktopSize = getFontSize(prismicTheme?.data?.base_font_size_desktop);

	$: if (typeof document !== 'undefined') {
		document.documentElement.style.setProperty('--global-size-mobile', cssMobileSize);
		document.documentElement.style.setProperty('--global-size-desktop', cssDesktopSize);
	}

	$: pOffsetMobile = prismicTheme?.data?.p_font_offset_mobile ?? 0;
	$: pOffsetDesktop = prismicTheme?.data?.p_font_offset_desktop ?? 0;
	$: if (typeof document !== 'undefined') {
		document.documentElement.style.setProperty('--p-font-offset-mobile', `${pOffsetMobile}px`);
		document.documentElement.style.setProperty('--p-font-offset-desktop', `${pOffsetDesktop}px`);
	}

	// Self-hosted (scripts/self-host-fonts.js) — visitors never contact Google
	$: localFontUrls = Array.isArray(fonts)
		? fonts
				.filter((f: any) => ['Google', 'Lokal'].includes(f?.data?.provider) && f?.data?.name)
				.map((f: any) => localFontCss(f.data.name))
		: [];

	$: hasBannerOverlap = $page.data?.page?.data?.slices?.some(
		(s: any) =>
			(s.slice_type === 'hero' ||
				s.slice_type === 'galerie' ||
				(s.slice_type === 'p5_grafik' && s.variation === 'mitTitelbereich') ||
				(s.slice_type === 'text_with_image' && s.variation === 'titelbereich')) &&
			s.primary?.banner_overlap === true
	);
	// Default page «Website im Aufbau» (home redirect) is always a landing page
	$: isUnderConstruction =
		$page.route.id === '/[[lang=lang]]/im-aufbau' || $page.data?.underConstruction === true;
	$: isLandingPage =
		$page.data?.page?.data?.landing_page === true ||
		$errorPageLanding ||
		!!$page.error ||
		isUnderConstruction;
	$: isFullscreenP5LandingPage =
		isLandingPage &&
		$page.data?.page?.data?.slices?.length === 1 &&
		$page.data?.page?.data?.slices?.[0]?.slice_type === 'p5_grafik' &&
		$page.data?.page?.data?.slices?.[0]?.variation === 'mitTitelbereich';
	$: isFullscreenTextWithImageLandingPage =
		isLandingPage &&
		$page.data?.page?.data?.slices?.length === 1 &&
		$page.data?.page?.data?.slices?.[0]?.slice_type === 'text_with_image' &&
		$page.data?.page?.data?.slices?.[0]?.variation !== 'default' &&
		$page.data?.page?.data?.slices?.[0]?.primary?.fullscreen === true;
	$: isSlicePreview = $page.url.pathname.startsWith('/slice-preview/');
	$: isDokuPage = $page.url.pathname.startsWith('/doku');
	$: isNoChrome = !building && $page.url.searchParams.get('no_chrome') === 'true';
	// Admin area (after login): neutral tool UI like a landing page — no site header/footer/chat.
	// The login page /admin itself keeps the site look.
	$: isAdminPage =
		$page.url.pathname.startsWith('/admin/') ||
		// Agency editor: login keeps the site look, the editor itself is neutral
		(/^\/agency(\/|$)/.test($page.url.pathname) && $page.data?.authenticated === true);
	// System pages for individual recipients (e.g. payslip confirmation /assistenz/lohn/<token>):
	// landing-page principle without any bar — no header, footer, legal bar or chat
	const SYSTEM_PAGE_PREFIXES = ['/assistenz/'];
	// Confirmation pages (after booking, order, newsletter, cancellation) and reference pages:
	// same layout, the only way back is HomeButton.svelte / BackButton.svelte
	const SYSTEM_ROUTES = [
		'/termin-gebucht',
		'/termin-stornieren',
		'/newsletter/bestaetigen',
		'/newsletter/abmelden',
		'/[[lang=lang]]/beauftragung/bestaetigung',
		'/[[lang=lang]]/prismic-feldreferenz'
	];
	$: isSystemPage =
		SYSTEM_PAGE_PREFIXES.some((prefix) => $page.url.pathname.startsWith(prefix)) ||
		SYSTEM_ROUTES.includes($page.route.id ?? '');
	// Legal page opened from a landing page (legal bar links with ?landing): landing style too.
	// Only in the browser — prerendered pages cannot read query parameters on the server;
	// legalLandingScript (head) hides the navigation before hydration.
	$: isLegalLanding =
		browser &&
		($page.route.id ?? '').includes('[legal=legal]') &&
		$page.url.searchParams.has('landing');
	$: if (browser) document.documentElement.classList.toggle('legal-landing', isLegalLanding);
	$: hideChrome =
		isLandingPage ||
		isLegalLanding ||
		isSlicePreview ||
		isDokuPage ||
		isNoChrome ||
		isAdminPage ||
		isSystemPage;
	// Landing pages hide header and footer — except the legal links (unless switched off per page)
	$: hideLegalBar = $page.data?.page?.data?.hide_legal_bar === true;
	$: showLegalBarOnly =
		(isLandingPage || isLegalLanding) &&
		!hideLegalBar &&
		!isSlicePreview &&
		!isDokuPage &&
		!isNoChrome &&
		!isAdminPage &&
		!isSystemPage;
	$: stickyHeader = !hideChrome && (prismicTheme?.data?.sticky_header ?? false);
	// Pages built in code (not from Prismic slices) end without spacing → gap to the footer here.
	// Prismic pages control it per slice (y_padding); routes rendering only a SliceZone are excluded
	const SLICE_ROUTES = ['/[[lang=lang]]', '/[[lang=lang]]/[uid]'];
	$: codePageSpacing = !hideChrome && !SLICE_ROUTES.includes($page.route.id ?? '');

	let studioOpen = false;

	// Service worker: only SvelteKit's /service-worker.js (feature pwa, svelte.config.js).
	// The old /sw.js is no longer registered (both replaced each other → hanging tabs).
	// Dev server: no service worker at all — remove any installed one (e.g. from another branch,
	// all branches share localhost:5173), otherwise it intercepts and caches the Vite modules.
	onMount(() => {
		if (!dev || !('serviceWorker' in navigator)) return;
		navigator.serviceWorker.getRegistrations().then((registrations) => {
			if (!registrations.length) return;
			Promise.all(registrations.map((r) => r.unregister()))
				.then(() => caches.keys())
				.then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
				.then(() => console.info('[dev] Service Worker entfernt (im Dev-Server deaktiviert)'));
		});
	});

	onMount(() => {
		function onKeydown(e: KeyboardEvent) {
			if (klapstudioActive && e.ctrlKey && e.shiftKey && e.key === 'K') {
				e.preventDefault();
				studioOpen = !studioOpen;
			}
			if (studioOpen && e.key === 'Escape') {
				e.preventDefault();
				studioOpen = false;
			}
			if (e.altKey && e.shiftKey && e.key === 'A') {
				e.preventDefault();
				goto('/admin');
			}
		}
		window.addEventListener('keydown', onKeydown);
		return () => window.removeEventListener('keydown', onKeydown);
	});
	afterNavigate(() => {
		currencySelection.set(null);
	});
</script>

<svelte:head>
	<title>{finalTitle}</title>
	<meta name="description" content={finalDesc} />
	<link rel="icon" href={faviconUrl} />
	{#if appleTouchIconUrl}<link rel="apple-touch-icon" href={appleTouchIconUrl} />{/if}
	{#if pwaActive}
		<!-- Feature pwa only: a manifest alone makes browsers offer to install the site -->
		<link rel="manifest" href="/manifest.webmanifest" />
		<meta name="mobile-web-app-capable" content="yes" />
		<meta name="apple-mobile-web-app-capable" content="yes" />
		<meta name="apple-mobile-web-app-status-bar-style" content="default" />
	{/if}
	{#if pwaThemeColor}<meta name="theme-color" content={pwaThemeColor} />{/if}
	<link rel="canonical" href={currentUrl} />

	{#if noIndex}<meta name="robots" content="noindex, follow" />{/if}

	{#if showSwitcher}
		{#each seoAlternates as alt}
			<link rel="alternate" hreflang={alt.lang} href={alt.href} />
		{/each}
		{#if xDefaultAlternate}
			<link rel="alternate" hreflang="x-default" href={cleanBaseUrl + xDefaultAlternate.href} />
		{/if}
		{#if seoAlternates.length}
			<!-- Remembered language: redirect before the first paint (no flash of the main language).
			     Only on main language URLs, target from the hreflang tags above (real translations). -->
			{@html rememberedLangScript}
		{/if}
	{/if}
	{@html legalLandingScript}

	<meta property="og:title" content={finalTitle} />
	<meta property="og:description" content={finalDesc} />
	{#if finalImage}
		<meta property="og:image" content={finalImage} />
		<meta property="og:image:width" content="1200" />
		<meta property="og:image:height" content="630" />
	{/if}
	<meta property="og:url" content={currentUrl} />
	<meta property="og:type" content="website" />
	<meta name="twitter:card" content={finalImage ? 'summary_large_image' : 'summary'} />
	<meta name="twitter:title" content={finalTitle} />
	<meta name="twitter:description" content={finalDesc} />
	{#if finalImage}<meta name="twitter:image" content={finalImage} />{/if}

	{#each localFontUrls as href}<link rel="stylesheet" {href} />{/each}
</svelte:head>

<a href="#main-content" class="skip-link">{$_('Zum Inhalt springen')}</a>

<!-- Sticky footer: column fills the screen, <main> grows → footer at the bottom on short pages -->
<div class="site-shell bg-page-bg">
	{#if !hideChrome}
		<Header
			navigation={chromeNavigation}
			settings={chromeSettings}
			{prismicTheme}
			lang={chromeLang}
			{locales}
			{allAlternates}
			{showSwitcher}
			mainLang={data.mainLang}
			{userBackendActive}
			{user}
		/>
	{/if}

	<!-- Search index (Pagefind, feature «suche»): only public content pages, never password-protected ones -->
	<main
		id="main-content"
		data-pagefind-body={searchIndexed ? '' : undefined}
		class={`${isUnderConstruction ? 'flex flex-col' : isLandingPage && !isFullscreenP5LandingPage && !isFullscreenTextWithImageLandingPage ? 'pb-24' : ''} ${codePageSpacing ? 'pb-20 md:pb-28' : ''} ${stickyHeader ? 'header-is-sticky' : ''}`}
	>
		{#if $page.data?.title && !hasBannerOverlap && !isDokuPage}
			<Bounded class="bg-page-bg text-page" as="section">
				<!--Seiten Titel Page Title-->
				<h1 use:reveal={titleAnimation} class="tracking-tight mt-12 mb-4 first:mt-0">
					{$page.data?.title}
				</h1>
			</Bounded>
		{/if}

		{#key $page.url.pathname}
			<slot />
		{/key}
	</main>

	{#if !hideChrome}
		<Footer
			navigation={chromeNavigation}
			settings={chromeSettings}
			lang={chromeLang}
			mainLang={data.mainLang}
		/>
	{:else if showLegalBarOnly && chromeSettings}
		<!-- Landing page: the legal links stay (privacy, legal notice, cookie settings) -->
		<Bounded tag="footer" yPadding="none" class="footer-body footer-legal-bar text-center">
			<FooterLegalLinks
				settings={chromeSettings}
				lang={chromeLang}
				mainLang={data.mainLang}
				landing
			/>
		</Bounded>
	{/if}
</div>

{#if missingTranslationNotice?.path === $page.url.pathname}
	<MissingTranslationModal
		lang={missingTranslationNotice.lang}
		mainLang={dynamicDefaultLang}
		on:close={() => (missingTranslationNotice = null)}
	/>
{/if}

<PageUpButton />
<CookieBanner lang={chromeLang} mainLang={data.mainLang} />

<PrismicPreview {repositoryName} />
<PreviewNotice />
{#if klapstudioActive}
	<KlapStudio bind:open={studioOpen} />
{/if}
{#if chatActive && !isAdminPage && !isSystemPage}
	<ChatWidget botName={chatBotName} greeting={chatGreeting} lang={chromeLang} />
{/if}

<!-- Dev-Overlay: Fadenkreuz für Bildschirmmitte -->
{#if process.env.NODE_ENV !== 'production'}
	<style>
		@import '$lib/components/CrosshairDevTool.css';
	</style>
	<button
		class="fixed [top:8px] [right:8px] [z-index:1000001] [width:28px] [height:28px] p-0 [background:#fff] [border:1px_solid_#ccc] [border-radius:50%] [box-shadow:0_2px_8px_#0001] [font-size:18px] [line-height:26px] cursor-pointer [opacity:0.7] flex items-center justify-center"
		on:click={() => showCrosshair.update((v) => !v)}
		aria-label={$showCrosshair ? 'Fadenkreuz ausblenden' : 'Fadenkreuz einblenden'}
	>
		+
	</button>
	<CrosshairDevTool />
{/if}
