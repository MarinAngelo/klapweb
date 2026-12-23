import { createClient } from '$lib/prismicio';
import { loadPagePassword } from '$lib/server/pagePassword';
import { pageGutter } from '$lib/utils/pageGutter';
import { getFontSize } from '$lib/utils/fontMapper';
import { addressFormDu, senderFormIch } from '$lib/addressForm';
import { error } from '@sveltejs/kit';
import { PRISMIC_UNREACHABLE, rethrowUnlessNotFound } from '$lib/server/prismicErrors';
import { buildTokenMap } from '$lib/utils/buildTokenMap.server';
import { loadVariablesData } from '$lib/variables.js';
import {
	FEATURE_ASSISTENZ,
	FEATURE_CHATBOT,
	FEATURE_ECOMMERCE,
	FEATURE_ERWEITERTE_GESTALTUNG,
	FEATURE_KLAPSTUDIO,
	FEATURE_KUNDENKONTO,
	FEATURE_PWA,
	FEATURE_RESSOURCENBUCHUNG,
	FEATURE_TERMINBUCHUNG
} from '$lib/server/features';
import type { ConsentRequirement } from '$lib/consent/services';

// SVG-Inhalte aus Bild-URLs cachen (pro Prozess, Icons ändern sich selten)
const _svgCache = new Map<string, string>();
async function fetchSvgFromUrl(url: string): Promise<string | null> {
	if (_svgCache.has(url)) return _svgCache.get(url)!;
	try {
		const resp = await fetch(url);
		if (!resp.ok) return null;
		const text = await resp.text();
		if (text.includes('<svg')) {
			_svgCache.set(url, text);
			return text;
		}
	} catch {}
	return null;
}

// Repo-Infos (Sprachen) ändern sich selten — einmal pro Prozess cachen.
// Eliminiert einen seriellen API-Call (~300–500 ms) bei jedem Page-Request.
let _repoCache: { mainLang: string; allLocales: string[]; at: number } | null = null;
const REPO_CACHE_TTL_MS = 5 * 60 * 1000; // 5 Minuten

async function getRepoInfo(client: ReturnType<typeof createClient>) {
	const now = Date.now();
	if (_repoCache && now - _repoCache.at < REPO_CACHE_TTL_MS) return _repoCache;
	const repo = await client.getRepository();
	const mainLang =
		repo.languages.find((l: any) => l.is_master === true)?.id ?? repo.languages[0].id;
	const allLocales = repo.languages.map((l: any) => l.id);
	_repoCache = { mainLang, allLocales, at: now };
	return _repoCache;
}

export const prerender = 'auto';

export async function load({ params, fetch, cookies, url, locals }) {
	// Slice-Preview-Route: nur Slice-Rendering, keine Prismic-Daten nötig
	// (/preview/… ist dagegen die Prismic-Vorschau und braucht alle Daten)
	if (url.pathname.startsWith('/slice-preview/')) {
		return {};
	}

	const client = createClient({ fetch, cookies });

	try {
		// 1. Repo-Infos (gecacht – kein serieller API-Call mehr bei jedem Request)
		const { mainLang, allLocales } = await getRepoInfo(client);

		// 2. Sprach-Ermittlung der aktuellen Route
		// Prismic-Vorschau (/preview/…): Präfix für die Sprach-Ermittlung ignorieren
		const segments = url.pathname.split('/').filter(Boolean);
		if (segments[0] === 'preview') segments.shift();
		const firstSegment = segments[0];
		const lang = allLocales.includes(firstSegment) ? firstSegment : params.lang || mainLang;
		// Correct <html lang> already in the server/prerendered HTML (screen readers, SEO, search index)
		locals.htmlLang = lang;

		// 3. Alle globalen Daten in einem einzigen parallelen Block laden.
		//    Master-Settings werden nur als Extra-Call geladen wenn Sprache ≠ Master.
		const [
			settings,
			navigation,
			themes,
			fonts,
			buttonStilDocs,
			iconDocs,
			variablenDoc,
			masterSettingsOrNull
		] = await Promise.all([
			client.getSingle('settings', { lang }).catch((e) => {
				rethrowUnlessNotFound(e, `Settings ${lang}`);
				throw error(
					404,
					`Übersetzung fehlt: Bitte erstelle das Dokument 'Settings' für die Sprache '${lang}'.`
				);
			}),
			client.getSingle('navigation', { lang }).catch((e) => {
				rethrowUnlessNotFound(e, `Navigation ${lang}`);
				throw error(
					404,
					`Übersetzung fehlt: Bitte erstelle das Dokument 'Navigation' für die Sprache '${lang}'.`
				);
			}),
			client.getAllByType('theme', { lang: '*' }).catch(() => []),
			client.getAllByType('font').catch(() => []),
			client.getAllByType('button_stil', { lang: '*' }).catch(() => []),
			client.getAllByType('icon', { lang: '*' }).catch(() => []),
			// All language versions (translation of the Variablen document, fallback main language)
			loadVariablesData(client, mainLang),
			// Master-Settings nur laden wenn Route-Sprache vom Master abweicht
			lang !== mainLang
				? client.getSingle('settings', { lang: mainLang }).catch(() => null)
				: Promise.resolve(null)
		]);

		// Bei gleicher Sprache sind Settings == baseSettings; sonst separater Call
		// SVG-Inhalt aus Bild-Feld nachladen wenn svg_code leer ist
		const iconDocsResolved = await Promise.all(
			(iconDocs as any[]).map(async (doc: any) => {
				if (!doc.data.svg_code && doc.data.image?.url) {
					const svgCode = await fetchSvgFromUrl(doc.data.image.url);
					if (svgCode) return { ...doc, data: { ...doc.data, svg_code: svgCode } };
				}
				return doc;
			})
		);

		const baseSettings = lang !== mainLang ? masterSettingsOrNull : settings;
		if (!baseSettings) {
			throw error(
				404,
				`Kritisches Dokument fehlt: Bitte erstelle das Dokument 'Settings' für die Hauptsprache '${mainLang}' in Prismic.`
			);
		}

		const isMultilangActive = baseSettings.data?.show_language_switcher ?? false;
		const userBackendActive =
			FEATURE_KUNDENKONTO && ((baseSettings.data as any)?.user_backend_active ?? false);
		const chatActive = FEATURE_CHATBOT && ((baseSettings.data as any)?.chat_active ?? false);
		// Empty → translated default in ChatWidget
		const chatBotName = (baseSettings.data as any)?.chat_bot_name || '';
		const chatGreeting = (baseSettings.data as any)?.chat_greeting || '';
		const klapstudioActive = FEATURE_KLAPSTUDIO;
		// Seiten-Passwort set (admin, transition: old Prismic field) → cookie klap_auth in use
		const { active: pagePasswordActive } = await loadPagePassword(
			baseSettings.data as Record<string, unknown>
		);
		// Cookie dialog / privacy page list only services of functions this website uses
		const consentInUse = (
			[
				userBackendActive && 'user_backend',
				pagePasswordActive && 'page_password',
				FEATURE_ECOMMERCE && 'cart',
				isMultilangActive && 'multilang',
				// Aufgabenliste belongs to the resource booking (gating.json slices.Aufgaben)
				FEATURE_RESSOURCENBUCHUNG && 'aufgaben',
				chatActive && 'ai_chat'
			] as (ConsentRequirement | false)[]
		).filter((r): r is ConsentRequirement => !!r);
		if (!isMultilangActive && lang !== mainLang) {
			throw error(404, `Sprache '${lang}' ist zurzeit deaktiviert.`);
		}

		// Token values in the page language (Prismic translation of Variablen, fallback main language)
		const { plain: variables, rich: richVariables } = buildTokenMap(variablenDoc, lang);

		// Aktives Theme bestimmen (Feld activ == true)
		const activeTheme = Array.isArray(themes) ? themes.find((t) => t.data?.activ === true) : null;

		// Resolve font content relationships server-side so font names are always available
		// without relying on fetchLinks or CSS variable state.
		function resolveFontLink(link: any) {
			if (!link?.id) return link;
			const doc = fonts.find((f: any) => f.id === link.id);
			return doc ? { ...link, data: doc.data } : link;
		}
		const prismicTheme = activeTheme && {
			...activeTheme,
			data: {
				...activeTheme.data,
				page_font: resolveFontLink(activeTheme.data?.page_font),
				site_title_font: resolveFontLink(activeTheme.data?.site_title_font),
				header_link_font: resolveFontLink(activeTheme.data?.header_link_font)
			}
		};

		// SSR-Theme-CSS in locals setzen – wird via hooks.server.ts injiziert
		if (prismicTheme?.data) {
			const d = prismicTheme.data;
			const headingOpacity =
				d.heading_opacity != null ? (d.heading_opacity / 100).toFixed(2) : null;
			const pageFont = (d as any).page_font?.data?.name || (d as any).preset_font;
			const siteTitleFont = (d as any).site_title_font?.data?.name;
			const headerLinkFont = (d as any).header_link_font?.data?.name;
			const containerWidthMap: Record<string, string> = {
				Schmal: '48rem',
				Normal: '56rem',
				Standard: '72rem',
				Weit: '80rem',
				'Sehr weit': '96rem'
			};
			const containerMaxWidth = containerWidthMap[(d as any).container_width ?? ''] ?? null;
			const vars = [
				// Seite – Farben
				d.page_color && `--page-color:${d.page_color}`,
				d.page_bg_color && `--page-bg-color:${d.page_bg_color}`,
				d.page_link_color && `--page-link-color:${d.page_link_color}`,
				d.page_link_hover_color && `--page-link-hover-color:${d.page_link_hover_color}`,
				(d as any).page_button_color && `--page-button-color:${(d as any).page_button_color}`,
				(d as any).page_button_bg_color &&
					`--page-button-bg-color:${(d as any).page_button_bg_color}`,
				(d as any).page_button_hover_color &&
					`--page-button-hover-color:${(d as any).page_button_hover_color}`,
				(d as any).page_button_hover_bg_color &&
					`--page-button-hover-bg-color:${(d as any).page_button_hover_bg_color}`,
				(d as any).page_link_active_color &&
					`--page-link-active-color:${(d as any).page_link_active_color}`,
				(d as any).page_link_visited_color &&
					`--page-link-visited-color:${(d as any).page_link_visited_color}`,
				// Seite – Schrift & Layout
				pageFont && `--page-font:${pageFont}`,
				containerMaxWidth && `--container-max-width:${containerMaxWidth}`,
				(d as any).page_gutter && `--page-gutter:${pageGutter((d as any).page_gutter)}`,
				// Grundschrift schon im ersten Bild (sonst springt der Text nach dem Laden)
				`--global-size-mobile:${getFontSize((d as any).base_font_size_mobile)}`,
				`--global-size-desktop:${getFontSize((d as any).base_font_size_desktop)}`,
				`--p-font-offset-mobile:${(d as any).p_font_offset_mobile ?? 0}px`,
				`--p-font-offset-desktop:${(d as any).p_font_offset_desktop ?? 0}px`,
				// Kopfzeile
				(d as any).site_title_font_size &&
					`--site-title-font-size:${(d as any).site_title_font_size}`,
				siteTitleFont && `--site-title-font:${siteTitleFont}`,
				(d as any).site_subtitle_font_size &&
					`--site-sub-title-font-size:${(d as any).site_subtitle_font_size}`,
				(d as any).header_font_size && `--header-font-size:${(d as any).header_font_size}`,
				(d as any).logo_height && `--logo-height:${(d as any).logo_height}`,
				d.header_color && `--header-color:${d.header_color}`,
				d.header_bg_color && `--header-bg-color:${d.header_bg_color}`,
				(d as any).header_link_color && `--header-link-color:${(d as any).header_link_color}`,
				(d as any).header_link_hover_color &&
					`--header-link-hover-color:${(d as any).header_link_hover_color}`,
				(d as any).header_link_hover_bg_color &&
					`--header-link-hover-bg-color:${(d as any).header_link_hover_bg_color}`,
				(d as any).header_link_font_size &&
					`--header-link-font-size:${(d as any).header_link_font_size}`,
				headerLinkFont && `--header-link-font:${headerLinkFont}`,
				// Fußzeile
				d.footer_color && `--footer-color:${d.footer_color}`,
				d.footer_bg_color && `--footer-bg-color:${d.footer_bg_color}`,
				(d as any).footer_font_size_top_bar &&
					`--footer-font-size-top-bar:${(d as any).footer_font_size_top_bar}`,
				(d as any).footer_font_size_button_bar &&
					`--footer-font-size-button-bar:${(d as any).footer_font_size_button_bar}`,
				(d as any).footer_link_color && `--footer-link-color:${(d as any).footer_link_color}`,
				(d as any).footer_link_hover_color &&
					`--footer-link-hover-color:${(d as any).footer_link_hover_color}`,
				// Sonstiges
				headingOpacity && `--heading-opacity:${headingOpacity}`
			].filter(Boolean);
			if (vars.length) locals.themeColorsCss = vars.join(';');
		}

		return {
			// Without «Seiten-Passwort» and «Rabatt-Codes»: layout data ends up in the page HTML
			settings: withoutSecrets(settings),
			navigation,
			prismicTheme,
			fonts,
			buttonStilDocs,
			iconDocs: iconDocsResolved,
			lang,
			mainLang,
			isMultilangActive,
			userBackendActive,
			chatActive,
			// «Ganze Website nicht indexieren» (Settings › SEO, main language): noindex on every page
			siteNoIndex: (baseSettings.data as any)?.no_index_site === true,
			// Default share image of the main language: fallback when page + current-language settings have none
			mainShareImage: (baseSettings.data as any)?.meta_image?.url || '',
			// «Anrede in Standardtexten» (main language) → Du form of the UI texts ($_ store)
			addressDu: addressFormDu(baseSettings.data),
			// «Absender in Standardtexten» (main language) → Ich form of the UI texts
			senderIch: senderFormIch(baseSettings.data),
			// Cancellation terms of the appointment booking (main language) → section in the AGB page
			bookingCancelTerms: FEATURE_TERMINBUCHUNG
				? {
						hours: Number((baseSettings.data as any)?.booking_cancel_free_hours) || 0,
						feePercent: Number((baseSettings.data as any)?.booking_cancel_fee_percent) || 0
					}
				: null,
			// Web app manifest only with feature pwa (otherwise browsers offer to install the site)
			pwaActive: FEATURE_PWA,
			// Privacy policy: section on personal details of assistants (feature assistenz)
			assistenzActive: FEATURE_ASSISTENZ,
			chatBotName,
			chatGreeting,
			klapstudioActive,
			// Cart icon only with feature ecommerce (local cart may stem from another branch on localhost)
			cartActive: FEATURE_ECOMMERCE,
			// Theme «Hintergrund unscharf bei offenem Menü» belongs to «Erweiterte Gestaltung»
			navDropdownBlurAllowed: FEATURE_ERWEITERTE_GESTALTUNG,
			consentInUse,
			locales: allLocales,
			variables,
			richVariables,
			user: locals.user ?? null
		};
	} catch (e: any) {
		// Reiche SvelteKit-Errors (404 mit unseren Nachrichten) direkt weiter
		if (e.status) throw e;

		console.error('Layout Load Error:', e);
		// Mostly no connection to Prismic (getRepository is the first request)
		throw error(503, { message: PRISMIC_UNREACHABLE });
	}
}

/** Old Prismic fields that must never reach the browser (now in the admin) */
const SECRET_SETTINGS_FIELDS = ['page_password', 'discount_codes'];

/** Settings document without secret fields (layout data ends up in every page's HTML) */
function withoutSecrets<T extends { data?: unknown }>(doc: T): T {
	const data = doc?.data as Record<string, unknown> | undefined;
	if (!data || !SECRET_SETTINGS_FIELDS.some((key) => key in data)) return doc;
	const rest = Object.fromEntries(
		Object.entries(data).filter(([key]) => !SECRET_SETTINGS_FIELDS.includes(key))
	);
	return { ...doc, data: rest };
}
