/**
 * GET /api/aufgaben?buchungId=...
 *
 * Gibt alle Annahmen der Buchung zurück.
 */
import type { RequestHandler } from '@sveltejs/kit';
import { listAnnahmenFuerBuchung } from '$lib/server/aufgaben';
import { lookupReferenz } from '$lib/server/buchungsReferenz';

export const GET: RequestHandler = async ({ url, getClientAddress }) => {
	const buchungId = url.searchParams.get('buchungId');

	if (!buchungId) {
		return new Response(JSON.stringify({ error: 'buchungId erforderlich' }), { status: 400 });
	}

	// Buchung per Referenz-Code oder vollständiger ID suchen
	try {
		const { buchung, response } = await lookupReferenz(buchungId, getClientAddress());
		if (response) return response;
		if (!buchung)
			return new Response(JSON.stringify({ error: 'Buchung nicht gefunden' }), { status: 404 });
	} catch {
		return new Response(JSON.stringify({ error: 'Buchung konnte nicht geladen werden' }), {
			status: 500
		});
	}

	try {
		const annahmen = await listAnnahmenFuerBuchung(buchungId);
		return new Response(JSON.stringify(annahmen), {
			headers: { 'Content-Type': 'application/json' }
		});
	} catch (e) {
		console.error('GET /api/aufgaben Fehler:', e);
		return new Response(JSON.stringify([]), { status: 500 });
	}
};
