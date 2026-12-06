import type { Actions, PageServerLoad } from './$types';
import { error, fail } from '@sveltejs/kit';
import { berechneMonat, isMonat } from '$lib/assistenz';
import { FEATURE_ASSISTENZ } from '$lib/server/features';
import {
	isValidPersonId,
	loadConfig,
	loadMonat,
	saveMonatAusFormular
} from '$lib/server/assistenz';
import { createAndSendLohn, loadLohnMonat } from '$lib/server/assistenzLohn';
import { lohnAktion } from '$lib/assistenzLohn';

export const prerender = false;

// Access: /admin/* is protected centrally in hooks.server.ts (admin session)
export const load: PageServerLoad = async ({ params }) => {
	if (!FEATURE_ASSISTENZ || !isMonat(params.monat)) throw error(404, 'Nicht gefunden');
	const [config, daten, lohn] = await Promise.all([
		loadConfig(),
		loadMonat(params.monat),
		loadLohnMonat(params.monat)
	]);
	return { monat: params.monat, config, daten, lohn };
};

export const actions: Actions = {
	save: async ({ params, request }) => {
		if (!FEATURE_ASSISTENZ || !isMonat(params.monat)) throw error(404, 'Nicht gefunden');
		const form = Object.fromEntries(await request.formData());
		const err = await saveMonatAusFormular(params.monat, form);
		if (err) return fail(400, { error: err });
		return { saved: true };
	},
	/**
	 * Payslips: one person (personId; with `nurSenden` send the existing one only, otherwise create
	 * and send) or all open ones (lohnAktion: create and send, or send only)
	 */
	lohn: async ({ params, request, url, fetch }) => {
		if (!FEATURE_ASSISTENZ || !isMonat(params.monat)) throw error(404, 'Nicht gefunden');
		const form = await request.formData();
		const personId = form.get('personId');
		if (isValidPersonId(personId)) {
			const ids = form.get('nurSenden') ? { senden: [personId] } : { erstellen: [personId] };
			return { lohnResult: await createAndSendLohn(params.monat, ids, url.origin, fetch) };
		}
		const [config, daten, lohn] = await Promise.all([
			loadConfig(),
			loadMonat(params.monat),
			loadLohnMonat(params.monat)
		]);
		const ids = { erstellen: [] as string[], senden: [] as string[] };
		for (const z of berechneMonat(config, params.monat, daten).zeilen) {
			if (z.leer) continue;
			const aktion = lohnAktion(lohn[z.person.id], z);
			if (aktion) ids[aktion].push(z.person.id);
		}
		if (!ids.erstellen.length && !ids.senden.length) {
			return fail(400, { lohnError: 'Alle Lohnabrechnungen sind erstellt und gesendet.' });
		}
		return { lohnResult: await createAndSendLohn(params.monat, ids, url.origin, fetch) };
	}
};
