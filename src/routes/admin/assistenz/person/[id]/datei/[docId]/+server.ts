import type { RequestHandler } from './$types';
import { error } from '@sveltejs/kit';
import { FEATURE_ASSISTENZ } from '$lib/server/features';
import { isValidPersonId } from '$lib/server/assistenz';
import { isValidDocId, loadVertragFile } from '$lib/server/assistenzVertrag';

// Access: /admin/* is protected centrally in hooks.server.ts (admin session)
export const GET: RequestHandler = async ({ params, url }) => {
	if (!FEATURE_ASSISTENZ || !isValidPersonId(params.id) || !isValidDocId(params.docId)) {
		throw error(404, 'Nicht gefunden');
	}
	const file = await loadVertragFile(params.id, params.docId);
	if (!file) throw error(404, 'Nicht gefunden');
	const disposition = url.searchParams.has('download') ? 'attachment' : 'inline';
	return new Response(Buffer.from(file.data), {
		headers: {
			'Content-Type': file.doc.contentType,
			'Content-Disposition': `${disposition}; filename*=UTF-8''${encodeURIComponent(file.doc.fileName)}`,
			'Cache-Control': 'no-store',
			'X-Robots-Tag': 'noindex'
		}
	});
};
