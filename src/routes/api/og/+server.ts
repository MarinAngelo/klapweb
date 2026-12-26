import { json } from '@sveltejs/kit';
import { BlockedTargetError, publicFetch } from '$lib/server/publicFetch';

type OgData = { image: string | null; title: string | null };
const cache = new Map<string, OgData>();

const MAX_CACHE = 500;
/** Page head incl. large inline scripts; the rest of the page is not needed */
const MAX_HTML_BYTES = 2 * 1024 * 1024;

const ENTITIES: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' };

/** Attribute values in HTML: «&amp;» in an image address is «&» */
function decodeEntities(value: string): string {
	return value.replace(
		/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(amp|quot|apos|lt|gt));/gi,
		(all, dec, hex, name) => {
			if (name) return ENTITIES[name.toLowerCase()];
			const code = dec ? Number(dec) : parseInt(hex, 16);
			return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
		}
	);
}

function extractOgImage(html: string, base: string): string | null {
	const patterns = [
		/<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]+content=["']([^"']+)["']/i,
		/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image(?::secure_url)?["']/i,
		/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i,
		/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image["']/i,
		/<link[^>]+rel=["']image_src["'][^>]+href=["']([^"']+)["']/i
	];
	for (const re of patterns) {
		const m = html.match(re);
		if (m?.[1]) {
			const img = decodeEntities(m[1].trim());
			if (!img.startsWith('http')) {
				try {
					return new URL(img, base).href;
				} catch {
					continue;
				}
			}
			return img;
		}
	}
	return null;
}

function extractOgTitle(html: string): string | null {
	const patterns = [
		/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i,
		/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i,
		/<meta[^>]+name=["']twitter:title["'][^>]+content=["']([^"']+)["']/i,
		/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:title["']/i,
		/<title[^>]*>([^<]+)<\/title>/i
	];
	for (const re of patterns) {
		const m = html.match(re);
		if (m?.[1]?.trim()) return decodeEntities(m[1]).split(' · ')[0].trim();
	}
	return null;
}

export async function GET({ url }) {
	const target = url.searchParams.get('url');
	if (!target) return json({ image: null, title: null });

	let parsed: URL;
	try {
		parsed = new URL(target);
	} catch {
		return json({ image: null, title: null });
	}

	if (!['http:', 'https:'].includes(parsed.protocol)) return json({ image: null, title: null });

	if (cache.has(target)) {
		return json(cache.get(target), { headers: { 'Cache-Control': 'public, max-age=86400' } });
	}

	const userAgents = [
		'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
		'WhatsApp/2.23.24.76 A',
		'Twitterbot/1.0',
		'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'
	];

	for (const ua of userAgents) {
		try {
			const res = await publicFetch(target, {
				headers: {
					'User-Agent': ua,
					Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
					'Accept-Language': 'de-CH,de;q=0.9,en;q=0.8'
				},
				timeoutMs: 8000,
				maxBytes: MAX_HTML_BYTES,
				truncate: true
			});
			if (!res.ok) continue;

			const html = new TextDecoder().decode(res.data);
			const image = extractOgImage(html, res.url);
			const title = extractOgTitle(html);

			if (image || title) {
				const data: OgData = {
					image: image ? `/api/og-proxy?url=${encodeURIComponent(image)}` : null,
					title
				};
				if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value!);
				cache.set(target, data);
				return json(data, { headers: { 'Cache-Control': 'public, max-age=86400' } });
			}
		} catch (e) {
			if (e instanceof BlockedTargetError) break;
			/* nächsten UA versuchen */
		}
	}

	return json({ image: null, title: null });
}
