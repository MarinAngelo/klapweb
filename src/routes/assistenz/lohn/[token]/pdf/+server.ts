import type { RequestHandler } from './$types';
import { error } from '@sveltejs/kit';
import { FEATURE_ASSISTENZ } from '$lib/server/features';
import { lohnFileByToken } from '$lib/server/assistenzLohn';

export const prerender = false;

/**
 * Personal download link of a payslip (mail to the assistant, 30 days valid).
 * Contains AHV number and IBAN → never cached, never indexed.
 */
export const GET: RequestHandler = async ({ params }) => {
	if (!FEATURE_ASSISTENZ) throw error(404, 'Nicht gefunden');
	const file = await lohnFileByToken(params.token);
	if (!file) throw error(404, 'Nicht gefunden'); // unknown, expired or replaced
	return new Response(Buffer.from(file.data), {
		headers: {
			'Content-Type': 'application/pdf',
			'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.abrechnung.fileName)}`,
			'Cache-Control': 'no-store',
			'X-Robots-Tag': 'noindex',
			'Referrer-Policy': 'no-referrer'
		}
	});
};
