import type { RequestHandler } from './$types';
import { BlockedTargetError, publicFetch } from '$lib/server/publicFetch';
import { SAFE_IMAGE_TYPES, safeImageResponse } from '$lib/server/safeImage';

/**
 * Preview image (og:image) of another website, loaded by our server for the «LinkListe».
 * Only JPEG, PNG and WebP (safeImage.ts): SVG from a foreign website could run scripts here.
 */
const MAX_BYTES = 8 * 1024 * 1024;

export const GET: RequestHandler = async ({ url }) => {
	const imageUrl = url.searchParams.get('url');
	if (!imageUrl || !URL.canParse(imageUrl)) return new Response(null, { status: 400 });

	try {
		const res = await publicFetch(imageUrl, {
			headers: { 'User-Agent': 'Mozilla/5.0', Accept: SAFE_IMAGE_TYPES.join(',') },
			timeoutMs: 8000,
			maxBytes: MAX_BYTES
		});
		if (!res.ok) return new Response(null, { status: res.status >= 400 ? res.status : 502 });
		if (res.tooLarge) return new Response(null, { status: 413 });
		return (
			safeImageResponse(res.data, 'public, max-age=86400') ?? new Response(null, { status: 415 })
		);
	} catch (e) {
		return new Response(null, { status: e instanceof BlockedTargetError ? 403 : 502 });
	}
};
