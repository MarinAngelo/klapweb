import type { RequestHandler } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { getBlobStore } from '$lib/server/blobStore';
import { dev } from '$app/environment';
import { createClient } from '$lib/prismicio';

// Public (Inhalts-Element «Lighthouse-Werte»): latest Google PageSpeed Insights scores, measured
// daily by netlify/functions/lighthouse.ts (blob store «lighthouse», key «latest»).
// Cache 1 h per instance + Netlify CDN, so visitors never read the blob store each.
const CACHE_MS = 60 * 60 * 1000;
let cached: { at: number; body: string } | null = null;

export const GET: RequestHandler = async ({ fetch }) => {
	if (cached && Date.now() - cached.at < CACHE_MS) return ok(cached.body);
	const siteID = env.NETLIFY_SITE_ID;
	const token = env.NETLIFY_TOKEN;
	if (!siteID || !token) {
		return json({ error: 'NETLIFY_SITE_ID oder NETLIFY_TOKEN nicht konfiguriert' }, 500);
	}

	const latest = await getBlobStore({ name: 'lighthouse', siteID, token })
		.get('latest', { type: 'json' })
		.catch(() => null);
	if (!latest) {
		// Dev server: the local .env points to another Netlify site → show the live website's values
		if (dev) {
			const live = await fetchLive(fetch);
			if (live) return ok(live);
		}
		return json({ error: 'Noch keine Messung vorhanden.' }, 404);
	}

	const body = JSON.stringify(latest);
	cached = { at: Date.now(), body };
	return ok(body);
};

/** Values of the live website (Settings «Domain»), only used by the dev server */
async function fetchLive(fetch: typeof globalThis.fetch): Promise<string | null> {
	try {
		const settings = await createClient({ fetch }).getSingle('settings');
		const domain = String((settings.data as Record<string, unknown>).domain || '').trim();
		if (!domain) return null;
		const base = (domain.startsWith('http') ? domain : `https://${domain}`).replace(/\/$/, '');
		const res = await globalThis.fetch(`${base}/api/lighthouse`);
		return res.ok ? await res.text() : null;
	} catch {
		return null;
	}
}

const json = (data: unknown, status: number) =>
	new Response(JSON.stringify(data), {
		status,
		headers: { 'Content-Type': 'application/json' }
	});

const ok = (body: string) =>
	new Response(body, {
		headers: {
			'Content-Type': 'application/json',
			'Cache-Control': 'public, max-age=300',
			'Netlify-CDN-Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400'
		}
	});
