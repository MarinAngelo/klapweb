import type { PageServerLoad } from './$types';
import { error } from '@sveltejs/kit';
import { FEATURE_ASSISTENZ } from '$lib/server/features';
import { jahrVonMonat, monateDesJahres, type AssistenzConfig } from '$lib/assistenz';
import { loadConfig, loadMonate } from '$lib/server/assistenz';
import { countAntraege } from '$lib/server/assistenzAntraege';

export const prerender = false;

/** Current month in Swiss time, «YYYY-MM» */
const aktuellerMonat = () =>
	new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Zurich' }).slice(0, 7);

// Access: /admin/* is protected centrally in hooks.server.ts (admin session)
export const load: PageServerLoad = async ({ url }) => {
	if (!FEATURE_ASSISTENZ) throw error(404, 'Nicht gefunden');
	try {
		const config: AssistenzConfig = await loadConfig();
		const param = Number(url.searchParams.get('jahr'));
		const jahr =
			Number.isInteger(param) && param > 2000 && param < 2200
				? param
				: jahrVonMonat(aktuellerMonat(), config.jahresbeginn);
		const [daten, antraege] = await Promise.all([
			loadMonate(monateDesJahres(jahr, config.jahresbeginn)),
			countAntraege()
		]);
		return { config, jahr, daten, antraege, aktuellerMonat: aktuellerMonat(), loadError: null };
	} catch (e) {
		console.error('[admin/assistenz] Laden fehlgeschlagen:', e);
		return {
			config: null,
			jahr: 0,
			daten: {},
			antraege: 0,
			aktuellerMonat: aktuellerMonat(),
			loadError: e instanceof Error ? e.message : String(e)
		};
	}
};
