import type { PageServerLoad } from './$types';
import {
	loadKontoStunden,
	loadKontoTermine,
	requireKontoUser,
	stundenActive,
	termineActive
} from '$lib/server/konto';

export const prerender = false;

/**
 * Dashboard of the customer account: one key figure per area (tiles → /konto/<bereich>).
 * null = area not available (feature off). New area: see $lib/server/konto.ts
 */
export const load: PageServerLoad = async ({ locals, fetch }) => {
	const user = requireKontoUser(locals);
	const today = new Date().toISOString().slice(0, 10);

	const [bookings, stunden] = await Promise.all([
		termineActive ? loadKontoTermine(user, fetch) : Promise.resolve(null),
		stundenActive ? loadKontoStunden(user) : Promise.resolve(null)
	]);

	const upcoming = (bookings ?? [])
		.filter((b) => b.datum >= today)
		.sort((a, b) => `${a.datum}${a.uhrzeit}`.localeCompare(`${b.datum}${b.uhrzeit}`));
	const offen = (stunden ?? []).filter((e) => !e.abgerechnet);

	return {
		user,
		termine: bookings
			? {
					upcoming: upcoming.length,
					next: upcoming[0]
						? { titel: upcoming[0].titel, datum: upcoming[0].datum, uhrzeit: upcoming[0].uhrzeit }
						: null
				}
			: null,
		stunden: stunden
			? {
					offenMinuten: offen.reduce((sum, e) => sum + e.minuten, 0),
					offenEintraege: offen.length,
					eintraege: stunden.length
				}
			: null
	};
};
