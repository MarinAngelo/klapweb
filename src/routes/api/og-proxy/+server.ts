import type { RequestHandler } from './$types';
import { readLimited, SAFE_IMAGE_TYPES, safeImageResponse } from '$lib/server/safeImage';

/**
 * Preview image (og:image) of another website, loaded by our server for the «LinkListe».
 * Only JPEG, PNG and WebP (safeImage.ts): SVG from a foreign website could run scripts here.
 */
const MAX_BYTES = 8 * 1024 * 1024;

function isPrivateHost(hostname: string): boolean {
	return (
		hostname === 'localhost' ||
		hostname.endsWith('.local') ||
		/^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(hostname)
	);
}

export const GET: RequestHandler = async ({ url }) => {
	const imageUrl = url.searchParams.get('url');
	if (!imageUrl) return new Response(null, { status: 400 });

	let parsed: URL;
	try {
		parsed = new URL(imageUrl);
	} catch {
		return new Response(null, { status: 400 });
	}

	if (!['http:', 'https:'].includes(parsed.protocol)) return new Response(null, { status: 403 });
	if (isPrivateHost(parsed.hostname)) return new Response(null, { status: 403 });

	try {
		const res = await fetch(imageUrl, {
			headers: { 'User-Agent': 'Mozilla/5.0', Accept: SAFE_IMAGE_TYPES.join(',') },
			signal: AbortSignal.timeout(8000)
		});
		if (!res.ok) return new Response(null, { status: res.status });

		const data = await readLimited(res, MAX_BYTES);
		if (!data) return new Response(null, { status: 413 });
		return safeImageResponse(data, 'public, max-age=86400') ?? new Response(null, { status: 415 });
	} catch {
		return new Response(null, { status: 502 });
	}
};
