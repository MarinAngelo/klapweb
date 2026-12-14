import type { RequestHandler } from './$types';
import { error } from '@sveltejs/kit';
import { isMonat } from '$lib/assistenz';
import { FEATURE_ASSISTENZ } from '$lib/server/features';
import { isValidPersonId } from '$lib/server/assistenz';
import { loadLohnFile } from '$lib/server/assistenzLohn';

export const prerender = false;

// Access: /admin/* is protected centrally in hooks.server.ts (admin session)
export const GET: RequestHandler = async ({ params }) => {
	if (!FEATURE_ASSISTENZ || !isMonat(params.monat) || !isValidPersonId(params.personId)) {
		throw error(404, 'Nicht gefunden');
	}
	const file = await loadLohnFile(params.monat, params.personId);
	if (!file) throw error(404, 'Nicht gefunden');
	return new Response(Buffer.from(file.data), {
		headers: {
			'Content-Type': 'application/pdf',
			'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(file.abrechnung.fileName)}`,
			'Cache-Control': 'no-store'
		}
	});
};
