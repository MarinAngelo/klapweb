import type { RequestHandler } from './$types';
import { error } from '@sveltejs/kit';
import { FEATURE_ASSISTENZ } from '$lib/server/features';
import { vertragByToken } from '$lib/server/assistenzVertrag';

export const prerender = false;

/**
 * Personal download link of an employment contract (mail to the assistant, 30 days valid).
 * Contains AHV number and IBAN → never cached, never indexed.
 */
export const GET: RequestHandler = async ({ params }) => {
	if (!FEATURE_ASSISTENZ) throw error(404, 'Nicht gefunden');
	const file = await vertragByToken(params.token);
	if (!file) throw error(404, 'Nicht gefunden'); // unknown or expired (30 days)
	return new Response(Buffer.from(file.data), {
		headers: {
			'Content-Type': file.doc.contentType,
			'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.doc.fileName)}`,
			'Cache-Control': 'no-store',
			'X-Robots-Tag': 'noindex',
			'Referrer-Policy': 'no-referrer'
		}
	});
};
