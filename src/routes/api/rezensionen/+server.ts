import type { RequestHandler } from '@sveltejs/kit';
import { createClient } from '$lib/prismicio';
import { googleReviewsConfigured, loadGoogleReviews } from '$lib/server/googleReviews';

/**
 * Google reviews for one «Rezensionen» slice: ?doc=<document id>&slice=<slice id>.
 * The place comes from the slice in Prismic (field «Google-Ort»), never from the request —
 * otherwise anyone could run paid Google queries for any place.
 */
const json = (body: unknown, status = 200, cacheable = false) =>
	new Response(JSON.stringify(body), {
		status,
		headers: {
			'Content-Type': 'application/json',
			'Cache-Control': cacheable ? 'public, max-age=300' : 'no-store',
			// Netlify CDN: one Google call per hour and slice, stale copy while refreshing
			...(cacheable
				? { 'Netlify-CDN-Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400' }
				: {})
		}
	});

export const GET: RequestHandler = async ({ url, fetch, cookies }) => {
	const docId = url.searchParams.get('doc');
	const sliceId = url.searchParams.get('slice');
	if (!docId || !sliceId) return json({ error: 'doc und slice fehlen' }, 400);
	if (!googleReviewsConfigured()) return json({ google: null, error: 'not_configured' });

	try {
		// Preview cookie → draft content (editors check new slices before publishing)
		const doc = await createClient({ fetch, cookies }).getByID(docId, { lang: '*' });
		const slices = ((doc.data as Record<string, unknown>).slices ?? []) as Array<{
			id?: string;
			slice_type?: string;
			primary?: Record<string, unknown>;
		}>;
		const slice = slices.find((s) => s.id === sliceId && s.slice_type === 'rezensionen');
		const query = String(slice?.primary?.google_place ?? '').trim();
		// Never let the CDN keep a preview (draft) answer for everyone
		const cacheable = !cookies.get('io.prismic.preview');
		if (!query) return json({ google: null }, 200, cacheable);
		const google = await loadGoogleReviews(query, doc.lang);
		return json({ google }, 200, cacheable);
	} catch (e) {
		console.error('Rezensionen:', e instanceof Error ? e.message : e);
		return json({ google: null, error: 'unavailable' });
	}
};
