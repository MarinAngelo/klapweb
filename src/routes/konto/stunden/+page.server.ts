import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { loadKontoStunden, requireKontoUser, stundenActive } from '$lib/server/konto';

export const prerender = false;

/** Customer account › Stunden: own time sheet entries (newest first) */
export const load: PageServerLoad = async ({ locals }) => {
	const user = requireKontoUser(locals);
	if (!stundenActive) throw error(404, 'Nicht gefunden');
	return { stunden: await loadKontoStunden(user) };
};
