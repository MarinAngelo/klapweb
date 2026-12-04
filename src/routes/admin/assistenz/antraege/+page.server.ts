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

export const prerender = false;

// Access: /admin/* is protected centrally in hooks.server.ts (admin session)
export const load: PageServerLoad = async () => {
	if (!FEATURE_ASSISTENZ) throw error(404, 'Nicht gefunden');
	const [antraege, config] = await Promise.all([listAntraege(), loadConfig()]);
	return {
		antraege,
		personen: config.personen.map((p) => ({ id: p.id, name: p.name })),
		encryptionActive: encryptionActive()
	};
};

const guard = () => {
	if (!FEATURE_ASSISTENZ) throw error(404, 'Nicht gefunden');
};

export const actions: Actions = {
	approve: async ({ request }) => {
		guard();
		const form = Object.fromEntries(await request.formData());
		if (!isValidAntragId(form.id)) return fail(400, { error: 'Antrag nicht gefunden.' });
		const err = await approveAntrag(form.id, form);
		return err ? fail(400, { error: err, id: form.id }) : { approved: true };
	},

	reject: async ({ request }) => {
		guard();
		const id = (await request.formData()).get('id');
		if (!isValidAntragId(id)) return fail(400, { error: 'Antrag nicht gefunden.' });
		await deleteAntrag(id);
		return { rejected: true };
	}
};
