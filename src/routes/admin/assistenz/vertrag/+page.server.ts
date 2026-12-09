import type { Actions, PageServerLoad } from './$types';
import { error, fail } from '@sveltejs/kit';
import { FEATURE_ASSISTENZ } from '$lib/server/features';
import { encryptionActive } from '$lib/server/assistenzCrypto';
import { loadConfig, saveArbeitgeber, saveVertragVorlage } from '$lib/server/assistenz';
import { DEFAULT_VERTRAG } from '$lib/assistenzVertrag';
import { deleteSignatur, loadSignatur, saveSignatur } from '$lib/server/assistenzVertrag';

export const prerender = false;

// Access: /admin/* is protected centrally in hooks.server.ts (admin session)
export const load: PageServerLoad = async () => {
	if (!FEATURE_ASSISTENZ) throw error(404, 'Nicht gefunden');
	const [config, signatur] = await Promise.all([loadConfig(), loadSignatur()]);
	return {
		hatUnterschrift: !!signatur,
		arbeitgeber: config.arbeitgeber ?? {},
		vorlage: config.vertragVorlage || DEFAULT_VERTRAG,
		istStandard: !config.vertragVorlage,
		encryptionActive: encryptionActive()
	};
};

const guard = () => {
	if (!FEATURE_ASSISTENZ) throw error(404, 'Nicht gefunden');
};

export const actions: Actions = {
	arbeitgeber: async ({ request }) => {
		guard();
		const err = await saveArbeitgeber(Object.fromEntries(await request.formData()));
		return err ? fail(400, { error: err }) : { saved: 'arbeitgeber' };
	},

	unterschrift: async ({ request }) => {
		guard();
		const file = (await request.formData()).get('datei');
		if (!(file instanceof File)) return fail(400, { error: 'Bitte eine Datei wählen.' });
		const err = await saveSignatur(file);
		return err ? fail(400, { error: err }) : { saved: 'unterschrift' };
	},

	unterschriftLoeschen: async () => {
		guard();
		await deleteSignatur();
		return { saved: 'unterschrift' };
	},

	vorlage: async ({ request }) => {
		guard();
		const form = await request.formData();
		const err = await saveVertragVorlage(form.get('standard') ? '' : form.get('vorlage'));
		return err ? fail(400, { error: err }) : { saved: 'vorlage' };
	}
};
