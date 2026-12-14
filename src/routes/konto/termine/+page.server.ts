import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { loadKontoTermine, requireKontoUser, termineActive } from '$lib/server/konto';

export const prerender = false;

/** Customer account › Termine: own bookings (upcoming + past) */
export const load: PageServerLoad = async ({ locals, fetch }) => {
	const user = requireKontoUser(locals);
	if (!termineActive) throw error(404, 'Nicht gefunden');
	return { bookings: await loadKontoTermine(user, fetch) };
};
