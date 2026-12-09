import type { Actions, PageServerLoad } from './$types';
import { error, fail } from '@sveltejs/kit';
import { FEATURE_ASSISTENZ } from '$lib/server/features';
import { encryptionActive } from '$lib/server/assistenzCrypto';
import { loadConfig } from '$lib/server/assistenz';
import {
	approveAntrag,
	deleteAntrag,
	isValidAntragId,
	listAntraege
} from '$lib/server/assistenzAntraege';
import {
	angabenError,
	createVertrag,
	parseAngaben,
	sendVertrag
} from '$lib/server/assistenzVertrag';

export const prerender = false;

// Access: /admin/* is protected centrally in hooks.server.ts (admin session)
export const load: PageServerLoad = async () => {
	if (!FEATURE_ASSISTENZ) throw error(404, 'Nicht gefunden');
	const [antraege, config] = await Promise.all([listAntraege(), loadConfig()]);
	return {
		antraege,
		personen: config.personen.map((p) => ({ id: p.id, name: p.name })),
		encryptionActive: encryptionActive(),
		hatArbeitgeber: !!config.arbeitgeber?.name
	};
};

const guard = () => {
	if (!FEATURE_ASSISTENZ) throw error(404, 'Nicht gefunden');
};

export const actions: Actions = {
	approve: async ({ request, url, fetch }) => {
		guard();
		const form = Object.fromEntries(await request.formData());
		if (!isValidAntragId(form.id)) return fail(400, { error: 'Antrag nicht gefunden.' });
		// Contract details checked before adopting (nothing half done)
		const withVertrag = form.vertrag === 'on';
		const angaben = parseAngaben(form);
		const angabenErr = withVertrag ? angabenError(angaben) : null;
		if (angabenErr) return fail(400, { error: angabenErr, id: form.id });

		const result = await approveAntrag(form.id, form);
		if ('error' in result) return fail(400, { error: result.error, id: form.id });
		if (!withVertrag) return { approved: true, personId: result.personId };

		// Adopted in any case; contract or mail problems are reported, fixable on the person page
		const created = await createVertrag(result.personId, angaben);
		if ('error' in created) {
			return { approved: true, personId: result.personId, vertragError: created.error };
		}
		const sendErr = await sendVertrag(result.personId, created.doc.id, url.origin, fetch);
		return {
			approved: true,
			personId: result.personId,
			vertragSent: !sendErr,
			...(sendErr && { vertragError: sendErr })
		};
	},

	reject: async ({ request }) => {
		guard();
		const id = (await request.formData()).get('id');
		if (!isValidAntragId(id)) return fail(400, { error: 'Antrag nicht gefunden.' });
		await deleteAntrag(id);
		return { rejected: true };
	}
};
