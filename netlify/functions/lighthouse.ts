/**
 * Scheduled function: Google PageSpeed Insights (Lighthouse, mobile) for the home page, daily.
 * Stores the scores in the blob store «lighthouse» (key «latest») → Inhalts-Element
 * «Lighthouse-Werte» via /api/lighthouse. A measurement takes ~20 s: too long for a page
 * request, hence here (scheduled functions may run 30 s). Without PAGESPEED_API_KEY nothing happens.
 * Run once by hand: Netlify › Functions › lighthouse › «Run now».
 *
 * Required env vars: PAGESPEED_API_KEY, URL (set by Netlify). Blobs access: src/lib/blobAccess.js.
 */
import type { Config } from '@netlify/functions';
import { getStore } from '@netlify/blobs';
import { blobAccess } from '../../src/lib/blobAccess.js';
import { readFileSync } from 'fs';

/**
 * Blob region of this branch — same rule as src/lib/blobRegion.js (slicemachine.config.json
 * «blobRegion», default us-east-2). Read here because functions have no $lib and no JSON import.
 */
function blobRegion(): string {
	try {
		const region = JSON.parse(readFileSync('slicemachine.config.json', 'utf-8')).blobRegion;
		return region || 'us-east-2';
	} catch (e) {
		console.error('[lighthouse] slicemachine.config.json nicht lesbar — Region us-east-2:', e);
		return 'us-east-2';
	}
}

export const config: Config = {
	// 04:40 UTC = early morning in Switzerland
	schedule: '40 4 * * *'
};

const CATEGORIES = ['performance', 'accessibility', 'best-practices', 'seo'];

export default async function handler() {
	const apiKey = process.env.PAGESPEED_API_KEY;
	const base = process.env.URL;
	const access = blobAccess(process.env);
	if (!apiKey || !base || !access) {
		console.log('[lighthouse] übersprungen (PAGESPEED_API_KEY, URL oder Blobs-Zugang fehlt)');
		return;
	}

	const url = base.replace(/\/$/, '') + '/';
	const api = new URL('https://www.googleapis.com/pagespeedonline/v5/runPagespeed');
	api.searchParams.set('url', url);
	api.searchParams.set('strategy', 'mobile');
	for (const c of CATEGORIES) api.searchParams.append('category', c);
	api.searchParams.set('key', apiKey);

	const res = await fetch(api, { signal: AbortSignal.timeout(28_000) }).catch((e) => {
		console.error('[lighthouse] Abfrage fehlgeschlagen:', e?.message ?? e);
		return null;
	});
	if (!res?.ok) {
		if (res)
			console.error('[lighthouse] PageSpeed-Fehler', res.status, (await res.text()).slice(0, 300));
		return;
	}
	const data = await res.json();
	const categories = data.lighthouseResult?.categories ?? {};
	const score = (id: string) =>
		categories[id]?.score != null ? Math.round(categories[id].score * 100) : null;

	const result = {
		url,
		measuredAt: data.lighthouseResult?.fetchTime ?? new Date().toISOString(),
		formFactor: 'mobile',
		scores: {
			performance: score('performance'),
			accessibility: score('accessibility'),
			bestPractices: score('best-practices'),
			seo: score('seo')
		}
	};
	// `region` works at runtime, the type of getStore() lacks it (@netlify/blobs v10)
	await getStore({
		name: 'lighthouse',
		...access.credentials,
		consistency: 'strong',
		region: blobRegion()
	} as Parameters<typeof getStore>[0]).setJSON('latest', result);
	// `Blobs-Zugang: netlify` = works without NETLIFY_TOKEN
	console.log('[lighthouse]', JSON.stringify(result.scores), `Blobs-Zugang: ${access.source}`);
}
