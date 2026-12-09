import { redirect, error } from '@sveltejs/kit';
import { dev } from '$app/environment';
import smConfig from '../../../slicemachine.config.json';
import { createClient } from '$lib/prismicio';
import { asText, asLink, isFilled } from '@prismicio/client'; // Importiere den Helper

// Der CMS-Redirect muss als HTTP-Redirect ausgeliefert werden, damit Social-Crawler folgen.
export const prerender = false;

// Local dev only: test the real home page without switching the redirect off in Prismic
// (that would trigger a deploy). Production always follows Prismic.
const localRedirectDisabled =
	dev && (smConfig as { home_redirect_disabled?: boolean }).home_redirect_disabled === true;

// Home is a server function (redirect above). Cache its response (page or redirect) in the
// Netlify CDN: every Prismic publish triggers a deploy, which clears the CDN cache.
// Never for visitors with a session/preview cookie (customer name in the layout, preview content);
// Netlify-Vary keeps their requests apart from the cached anonymous response.
const PERSONAL_COOKIES = ['klap_user_session', 'io.prismic.preview'];
function cacheInCdn(
	setHeaders: (headers: Record<string, string>) => void,
	cookies: { get: (name: string) => string | undefined }
) {
	const vary = { 'Netlify-Vary': `query,cookie=${PERSONAL_COOKIES.join('|')}` };
	if (dev || PERSONAL_COOKIES.some((name) => cookies.get(name))) return setHeaders(vary);
	setHeaders({ ...vary, 'Netlify-CDN-Cache-Control': 'public, durable, s-maxage=31536000' });
}

/** @type {import('./$types').PageServerLoad} */
export async function load({ params, parent, fetch, cookies, url, setHeaders }) {
	// 1. Wir holen die 'lang' vom Layout (Sicherheits-Feature von SvelteKit)
	const { lang, mainLang, settings } = await parent();

	// CMS-controlled home redirect (dev-only override via slicemachine.config.json: home_redirect_disabled)
	const sd = settings?.data as Record<string, unknown>;
	const redirectActive = sd?.home_redirect_active === true;
	const redirectLink = sd?.home_redirect_url as
		| import('@prismicio/client').LinkField
		| null
		| undefined;
	// Prismic preview (/preview) always shows the real home page, so editors can check it
	// while visitors are still redirected
	const isPreview = url.pathname === '/preview' || url.pathname.startsWith('/preview/');
	if (redirectActive && !localRedirectDisabled && !isPreview) {
		// No target page chosen → default page «Website im Aufbau» in the visitor's language
		const langPrefix = lang && mainLang && lang !== mainLang ? `/${lang}` : '';
		const redirectUrl = isFilled.link(redirectLink)
			? asLink(redirectLink)
			: `${langPrefix}/im-aufbau`;
		if (redirectUrl) {
			cacheInCdn(setHeaders, cookies);
			throw redirect(302, redirectUrl);
		}
	}
	// cookies → Prismic-Vorschau (enableAutoPreviews liest das Vorschau-Cookie)
	const client = createClient({ fetch, cookies });

	try {
		const page = await client.getByUID('page', 'home', { lang });
		cacheInCdn(setHeaders, cookies);

		return {
			page,
			title: asText(page.data.title) || '',
			meta_title: page.data.meta_title || '',
			meta_description: page.data.meta_description
		};
	} catch (e) {
		console.error(`[Page Load Error] Seite 'home' für Sprache ${lang} nicht gefunden.`);
		// Wenn 'home' nicht existiert, werfen wir einen 404
		throw error(404, {
			message: `Startseite 'home' für Sprache ${lang} nicht gefunden.`
		});
	}
}
