import { redirect, error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { listBookingsByEmail } from '$lib/server/bookings';
import {
	FEATURE_KUNDENKONTO,
	FEATURE_STUNDENABRECHNUNG,
	FEATURE_TERMINBUCHUNG
} from '$lib/server/features';
import { belongsToAccount, dauerMinuten, listStunden, stundenArt } from '$lib/server/stunden';
import { createClient } from '$lib/prismicio';
import { asText } from '@prismicio/client';

export const prerender = false;

export const load: PageServerLoad = async ({ locals, fetch }) => {
	if (!FEATURE_KUNDENKONTO) throw error(404, 'Funktion nicht verfügbar');
	if (!locals.user) throw redirect(303, '/konto/anmelden');

	let bookings: Awaited<ReturnType<typeof listBookingsByEmail>> = [];
	// Termine gibt es nur mit dem Feature Terminbuchung — das Konto funktioniert auch ohne
	if (FEATURE_TERMINBUCHUNG) {
		try {
			bookings = await listBookingsByEmail(locals.user.email);
		} catch {
			// Blobs nicht verfügbar
		}
	}

	// Ort (Name + Adresse) pro Buchung auflösen
	const angebotIds = [...new Set(bookings.map((b) => b.angebotId).filter(Boolean))] as string[];
	if (angebotIds.length > 0) {
		try {
			const client = createClient({ fetch });
			const dynamicClient = client as any;
			const [offers, orte] = await Promise.all([
				dynamicClient.getAllByType('angebot').catch(() => []),
				dynamicClient.getAllByType('ort').catch(() => [])
			]);
			const ortByUid = new Map<string, any>(orte.map((o: any) => [o.uid, o]));
			const ortByAngebot = new Map(
				offers.map((o: any) => {
					const ortLink = (o.data as any)?.ort;
					const ortDoc = ortLink?.uid ? ortByUid.get(ortLink.uid) : null;
					const d = ortDoc?.data as any;
					const adresse = d?.adresse
						? Array.isArray(d.adresse)
							? asText(d.adresse)
							: String(d.adresse)
						: '';
					return [o.uid, ortDoc ? { name: d?.name ?? '', adresse } : null];
				})
			);
			bookings = bookings.map((b) => ({
				...b,
				ort: b.angebotId ? (ortByAngebot.get(b.angebotId) ?? null) : null
			}));
		} catch {
			// Prismic nicht erreichbar — Buchungen ohne Ort anzeigen
		}
	}

	// Time sheet entries of this person (feature stundenabrechnung): by the account e-mail
	// (entered while logged in), older entries by the name; newest first; null = feature off
	let stunden:
		| {
				id: string;
				von: string;
				bis: string;
				minuten: number;
				art: 'tag' | 'nacht';
				taetigkeit: string;
				spesen: number;
				spesenText: string;
				abgerechnet: boolean;
		  }[]
		| null = null;
	if (FEATURE_STUNDENABRECHNUNG) {
		const account = locals.user;
		try {
			stunden = (await listStunden())
				.filter((e) => belongsToAccount(e, account))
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
			stunden = [];
		}
	}

	return {
		user: locals.user,
		bookings,
		stunden
	};
};
