/**
 * Customer account (/konto): data of the areas, shared by the dashboard (tiles with key figures)
 * and the area pages (/konto/termine, /konto/stunden).
 *
 * New area: route /konto/<bereich> + loader here + tile in /konto/+page.server.ts (KontoKachel)
 */
import { error, redirect } from '@sveltejs/kit';
import { asText } from '@prismicio/client';
import { listBookingsByEmail, type BookingRecord } from '$lib/server/bookings';
import {
	FEATURE_KUNDENKONTO,
	FEATURE_STUNDENABRECHNUNG,
	FEATURE_TERMINBUCHUNG
} from '$lib/server/features';
import { belongsToAccount, dauerMinuten, listStunden, stundenArt } from '$lib/server/stunden';
import { createClient } from '$lib/prismicio';

export type KontoUser = NonNullable<App.Locals['user']>;

/** Logged-in customer (locals.user: confirmed accounts only, hooks.server.ts) or redirect to the login */
export function requireKontoUser(locals: App.Locals): KontoUser {
	if (!FEATURE_KUNDENKONTO) throw error(404, 'Funktion nicht verfügbar');
	if (!locals.user) throw redirect(303, '/konto/anmelden');
	return locals.user;
}

// ── Termine ──────────────────────────────────────────────────────────────────

type Ort = { name: string; adresse: string } | null;

/** Only what the page shows: page data is readable in the browser (never cancelToken, meetingUrl …) */
export type KontoBooking = Pick<BookingRecord, 'titel' | 'datum' | 'uhrzeit'> & { ort: Ort };

export const toKontoBooking = (b: BookingRecord, ort: Ort = null): KontoBooking => ({
	titel: b.titel,
	datum: b.datum,
	uhrzeit: b.uhrzeit,
	ort
});

export const termineActive = FEATURE_TERMINBUCHUNG;

/** Bookings of the account (by e-mail) with location of the offer; [] without the feature */
export async function loadKontoTermine(
	user: KontoUser,
	fetchFn: typeof fetch
): Promise<KontoBooking[]> {
	if (!FEATURE_TERMINBUCHUNG) return [];
	let bookings: BookingRecord[] = [];
	let ortByAngebot = new Map<string, Ort>();
	try {
		bookings = await listBookingsByEmail(user.email);
	} catch {
		return []; // Blobs not available
	}

	// Location (name + address) per booking
	if (bookings.some((b) => b.angebotId)) {
		try {
			const client = createClient({ fetch: fetchFn });
			const dynamicClient = client as any;
			const [offers, orte] = await Promise.all([
				dynamicClient.getAllByType('angebot').catch(() => []),
				dynamicClient.getAllByType('ort').catch(() => [])
			]);
			const ortByUid = new Map<string, any>(orte.map((o: any) => [o.uid, o]));
			ortByAngebot = new Map(
				offers.map((o: any) => {
					const ortLink = (o.data as any)?.ort;
					const ortDoc = ortLink?.uid ? ortByUid.get(ortLink.uid) : null;
					const d = ortDoc?.data as any;
					const adresse = d?.adresse
						? Array.isArray(d.adresse)
							? asText(d.adresse)
							: String(d.adresse)
						: '';
					return [o.uid as string, ortDoc ? { name: d?.name ?? '', adresse } : null] as const;
				})
			);
		} catch {
			// Prismic not reachable → bookings without location
		}
	}
	return bookings.map((b) =>
		toKontoBooking(b, (b.angebotId && ortByAngebot.get(b.angebotId)) || null)
	);
}

// ── Stunden ──────────────────────────────────────────────────────────────────

export type KontoStunde = {
	id: string;
	von: string;
	bis: string;
	minuten: number;
	art: 'tag' | 'nacht';
	taetigkeit: string;
	spesen: number;
	spesenText: string;
	abgerechnet: boolean;
};

export const stundenActive = FEATURE_STUNDENABRECHNUNG;

/** Time sheet entries of the account (belongsToAccount: e-mail), newest first */
export async function loadKontoStunden(user: KontoUser): Promise<KontoStunde[]> {
	if (!FEATURE_STUNDENABRECHNUNG) return [];
	try {
		return (await listStunden())
			.filter((e) => belongsToAccount(e, user))
			.reverse()
			.map((e) => ({
				id: e.id,
				von: e.von,
				bis: e.bis,
				minuten: dauerMinuten(e.von, e.bis),
				art: stundenArt(e),
				taetigkeit: e.taetigkeit,
				spesen: e.spesen,
				spesenText: e.spesenText ?? '',
				abgerechnet: !!e.abrechnung
			}));
	} catch {
		return [];
	}
}
