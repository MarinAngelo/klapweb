import { error } from '@sveltejs/kit';
import { rethrowUnlessNotFound } from '$lib/server/prismicErrors';
import { building, dev } from '$app/environment';
import smConfig from '../../../slicemachine.config.json';
import { createClient } from '$lib/prismicio';
import { asText, isFilled } from '@prismicio/client';
import type { PrismicDocument } from '@prismicio/client';

// Home is prerendered ('/' = static file); languages not reached by the crawler fall back to the
// server function. Every Prismic publish triggers a deploy, so the file is always current.
export const prerender = 'auto';

// Local dev only: test the real home page without switching the placeholder off in Prismic
// (that would trigger a deploy). Production always follows Prismic.
const localPlaceholderDisabled =
	dev && (smConfig as { home_redirect_disabled?: boolean }).home_redirect_disabled === true;

// Server-function fallback: cache the response in the Netlify CDN (cleared by every deploy).
// Never for visitors with a session/preview cookie (customer name in the layout, preview content);
// Netlify-Vary keeps their requests apart from the cached anonymous response.
const PERSONAL_COOKIES = ['klap_user_session', 'io.prismic.preview'];
function cacheInCdn(
	setHeaders: (headers: Record<string, string>) => void,
	cookies: { get: (name: string) => string | undefined }
) {
	if (building) return;
	const vary = { 'Netlify-Vary': `query,cookie=${PERSONAL_COOKIES.join('|')}` };
	if (dev || PERSONAL_COOKIES.some((name) => cookies.get(name))) return setHeaders(vary);
	setHeaders({ ...vary, 'Netlify-CDN-Cache-Control': 'public, durable, s-maxage=31536000' });
}

/** Placeholder page shown at the home URL: its translations count as «home» (hreflang, switcher) */
function asHome(page: PrismicDocument): PrismicDocument {
	return {
		...page,
		uid: 'home',
		alternate_languages: page.alternate_languages.map((alt) => ({ ...alt, uid: 'home' }))
	};
}

function pageData(page: PrismicDocument) {
	return {
		page,
		title: asText(page.data.title) || '',
		meta_title: page.data.meta_title || '',
		meta_description: page.data.meta_description
	};
}

/** @type {import('./$types').PageServerLoad} */
export async function load({ parent, fetch, cookies, url, setHeaders }) {
	const { lang, settings } = await parent();
	// cookies → Prismic-Vorschau (enableAutoPreviews liest das Vorschau-Cookie)
	const client = createClient({ fetch, cookies });

	// Settings «Platzhalter statt Startseite» (home_redirect_active): while the website is being built, the home URL shows a
	// placeholder instead of the real home page — the content of «Platzhalter-Seite», or the default
	// page «Website im Aufbau» when empty. No redirect: same URL, prerenderable.
	// Only the home page; all other pages stay reachable.
	const sd = settings?.data as Record<string, unknown>;
	const placeholderActive = sd?.home_redirect_active === true;
	const placeholderLink = sd?.home_redirect_url as
		| import('@prismicio/client').ContentRelationshipField
		| null
		| undefined;
	// Prismic preview (/preview) always shows the real home page, so editors can check it
	const isPreview = url.pathname === '/preview' || url.pathname.startsWith('/preview/');
	if (placeholderActive && !localPlaceholderDisabled && !isPreview) {
		cacheInCdn(setHeaders, cookies);
		// The field only allows page documents (settings base.json)
		if (isFilled.contentRelationship(placeholderLink)) {
			try {
				const chosen = await client.getByID(placeholderLink.id);
				// Placeholder in the visitor's language if translated, otherwise as chosen
				const translation = chosen.alternate_languages.find((alt) => alt.lang === lang);
				const page = translation ? await client.getByID(translation.id) : chosen;
				return pageData(asHome(page));
			} catch {
				// Placeholder page deleted/unpublished → default page below
			}
		}
		return { underConstruction: true, no_index: true, title: '', meta_title: '' };
	}

	try {
		const page = await client.getByUID('page', 'home', { lang });
		cacheInCdn(setHeaders, cookies);
		return pageData(page);
	} catch (e) {
		rethrowUnlessNotFound(e, `Startseite ${lang}`);
		console.error(`[Page Load Error] Seite 'home' für Sprache ${lang} nicht gefunden.`);
		throw error(404, {
			message: `Startseite 'home' für Sprache ${lang} nicht gefunden.`
		});
	}
}
