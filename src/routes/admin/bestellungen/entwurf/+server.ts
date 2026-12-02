import { error, json } from '@sveltejs/kit';
import { FEATURE_ECOMMERCE } from '$lib/server/features';
import { loadCompletionDraft } from '$lib/server/orders';

export const prerender = false;

/** Draft of the completion mail for the order intake (/admin/* is protected in hooks.server.ts) */
export async function GET({ url, fetch }) {
	if (!FEATURE_ECOMMERCE) throw error(404, 'Nicht gefunden');
	const id = url.searchParams.get('id') ?? '';
	if (!id) throw error(400, 'Bestellung fehlt');
	try {
		return json(await loadCompletionDraft(id, fetch));
	} catch (e) {
		console.error('Entwurf Abschluss-Mail fehlgeschlagen:', e);
		throw error(500, 'Entwurf konnte nicht erstellt werden');
	}
}
