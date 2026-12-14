import type { RequestHandler } from './$types';
import { error } from '@sveltejs/kit';
import { FEATURE_ASSISTENZ } from '$lib/server/features';
import { loadSignatur } from '$lib/server/assistenzVertrag';

// Access: /admin/* is protected centrally in hooks.server.ts (admin session)
export const GET: RequestHandler = async () => {
	if (!FEATURE_ASSISTENZ) throw error(404, 'Nicht gefunden');
	const signatur = await loadSignatur();
	if (!signatur) throw error(404, 'Nicht gefunden');
	return new Response(Buffer.from(signatur.data), {
		headers: {
			'Content-Type': signatur.contentType,
			'Cache-Control': 'no-store',
			'X-Robots-Tag': 'noindex'
		}
	});
};
