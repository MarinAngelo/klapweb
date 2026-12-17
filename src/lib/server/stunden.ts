/**
 * Time sheet (feature `stundenabrechnung`): one Netlify Blob per entry, store `stunden`.
 *
 * Entered via the Formular variation «Stundenabrechnung» on a password-protected page
 * (/api/stunden), listed and edited under /admin/stunden.
 * Times are local times of the site (Europe/Zurich) as entered: «YYYY-MM-DDTHH:MM».
 * Logged-in customers (Kundenkonto): the entry stores their e-mail → listed in «Mein Konto»
 * (belongsToAccount; older entries without e-mail are matched by the name).
 */
import { getBlobStore } from '$lib/server/blobStore';
import { env } from '$env/dynamic/private';
import { randomUUID } from 'crypto';

export type StundenEintrag = {
	id: string;
	/** Start and end, local time «YYYY-MM-DDTHH:MM» */
	von: string;
	bis: string;
	/** Day or night hours (missing in older entries = day) */
	art?: StundenArt;
	/** Customer account (lower case) if the person was logged in → shown in «Mein Konto» */
	email?: string;
	/** Who worked (missing in older entries) */
	name?: string;
	/** Former field «Projekt / Kunde» (removed from the form, only in older entries) */
	projekt?: string;
	taetigkeit: string;
	/** Expenses in the site currency (CHF), 0 = none */
	spesen: number;
	/** What the expenses were for (e.g. «Zugbillett»); missing in older entries */
	spesenText?: string;
	createdAt: string;
	updatedAt?: string;
	/** Billed: time of the billing and its id (all entries billed together share it) */
	abgerechnetAm?: string;
	abrechnung?: string;
};

export type StundenArt = 'tag' | 'nacht';
/** Day/night of an entry; older entries without the field count as day hours */
export const stundenArt = (e: Pick<StundenEintrag, 'art'>): StundenArt =>
	e.art === 'nacht' ? 'nacht' : 'tag';

export const isAbgerechnet = (e: Pick<StundenEintrag, 'abrechnung'>) => !!e.abrechnung;

export type StundenInput = Pick<
	StundenEintrag,
	'von' | 'bis' | 'name' | 'email' | 'art' | 'taetigkeit' | 'spesen' | 'spesenText'
>;

const LOCAL_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const TEXT_MAX = 500;
/** One entry may last at most this long (typing errors like a wrong year) */
const MAX_MINUTES = 24 * 60;

function getStundenStore() {
	const siteID = env.NETLIFY_SITE_ID;
	const token = env.NETLIFY_TOKEN;
	if (!siteID || !token) {
		throw new Error(
			`Netlify Blobs: NETLIFY_SITE_ID=${siteID ? 'gesetzt' : 'fehlt'}, NETLIFY_TOKEN=${token ? 'gesetzt' : 'fehlt'}`
		);
	}
	return getBlobStore({ name: 'stunden', siteID, token, consistency: 'strong' });
}

/** Minutes between two local times (both in the same time zone → plain difference) */
export function dauerMinuten(von: string, bis: string): number {
	const start = Date.parse(`${von}:00Z`);
	const end = Date.parse(`${bis}:00Z`);
	return Number.isFinite(start) && Number.isFinite(end) ? Math.round((end - start) / 60000) : 0;
}

/**
 * Validates and normalises a form or admin input.
 * Returns the cleaned values or an i18n key of the error.
 */
export function parseStundenInput(raw: Record<string, unknown>): StundenInput | { error: string } {
	const text = (v: unknown) =>
		String(v ?? '')
			.trim()
			.slice(0, TEXT_MAX);
	const name = text(raw.name).slice(0, 100);
	if (!name) return { error: 'Bitte deinen Namen eintragen.' };
	// Optional; assigns the entry to a customer account («Mein Konto»)
	const email = text(raw.email).slice(0, 200).toLowerCase();
	if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
		return { error: 'Bitte eine gültige E-Mail-Adresse eingeben' };
	}
	const von = text(raw.von);
	const bis = text(raw.bis);
	if (!LOCAL_DATETIME.test(von) || !LOCAL_DATETIME.test(bis)) {
		return { error: 'Bitte «Von» und «Bis» mit Datum und Uhrzeit ausfüllen.' };
	}
	const minutes = dauerMinuten(von, bis);
	if (minutes <= 0) return { error: '«Bis» muss nach «Von» liegen.' };
	if (minutes > MAX_MINUTES) return { error: 'Ein Eintrag darf höchstens 24 Stunden dauern.' };

	const spesenRaw = String(raw.spesen ?? '')
		.trim()
		.replace(',', '.');
	const spesen = spesenRaw === '' ? 0 : Number(spesenRaw);
	if (!Number.isFinite(spesen) || spesen < 0 || spesen > 100000) {
		return { error: 'Spesen: bitte einen Betrag wie 12.50 eingeben.' };
	}
	return {
		von,
		bis,
		name,
		email: email || undefined,
		art: raw.art === 'nacht' ? 'nacht' : 'tag',
		taetigkeit: text(raw.taetigkeit),
		spesen: Math.round(spesen * 100) / 100,
		spesenText: text(raw.spesenText)
	};
}

/**
 * `accountEmail` = customer account of the logged-in person: used when the form field
 * «E-Mail» is empty (assignment in «Mein Konto»)
 */
export async function addStunden(
	input: StundenInput,
	accountEmail?: string
): Promise<StundenEintrag> {
	const email = input.email || accountEmail;
	// Key starts with the start time → listing is already chronological
	const id = `${input.von.replace(/\D/g, '')}_${randomUUID().slice(0, 8)}`;
	const entry: StundenEintrag = {
		id,
		...input,
		...(email ? { email: email.trim().toLowerCase() } : {}),
		createdAt: new Date().toISOString()
	};
	await getStundenStore().setJSON(id, entry);
	return entry;
}

export async function listStunden(): Promise<StundenEintrag[]> {
	const store = getStundenStore();
	const { blobs } = await store.list();
	const entries = await Promise.all(
		blobs.map((b) => store.get(b.key, { type: 'json' }) as Promise<StundenEintrag | null>)
	);
	return entries.filter((e): e is StundenEintrag => !!e).sort((a, b) => a.von.localeCompare(b.von));
}

export async function getStunden(id: string): Promise<StundenEintrag | null> {
	return (await getStundenStore().get(id, { type: 'json' })) as StundenEintrag | null;
}

export async function updateStunden(id: string, input: StundenInput): Promise<boolean> {
	const store = getStundenStore();
	const existing = await getStunden(id);
	if (!existing) return false;
	await store.setJSON(id, { ...existing, ...input, updatedAt: new Date().toISOString() });
	return true;
}

/**
 * Bills all open entries of a person (name, case-insensitive) in one go.
 * Returns the id of the billing and the number of entries.
 */
export async function abrechnen(name: string): Promise<{ abrechnung: string; count: number }> {
	const store = getStundenStore();
	const key = name.trim().toLowerCase();
	const open = (await listStunden()).filter(
		(e) => !isAbgerechnet(e) && (e.name ?? '').trim().toLowerCase() === key
	);
	const now = new Date().toISOString();
	const abrechnung = `${now.slice(0, 19).replace(/\D/g, '')}_${randomUUID().slice(0, 8)}`;
	await Promise.all(open.map((e) => store.setJSON(e.id, { ...e, abgerechnetAm: now, abrechnung })));
	return { abrechnung, count: open.length };
}

/** Undoes a billing: its entries are open again */
export async function abrechnungZuruecksetzen(abrechnung: string): Promise<number> {
	const store = getStundenStore();
	const billed = (await listStunden()).filter((e) => e.abrechnung === abrechnung);
	await Promise.all(
		billed.map((e) => {
			const { abgerechnetAm: _am, abrechnung: _id, ...rest } = e;
			return store.setJSON(e.id, rest);
		})
	);
	return billed.length;
}

export const isValidAbrechnungId = (value: unknown): value is string =>
	typeof value === 'string' && /^\d{14}_[a-f0-9]{8}$/.test(value);

export async function deleteStunden(id: string): Promise<void> {
	await getStundenStore().delete(id);
}

export const isValidStundenId = (value: unknown): value is string =>
	typeof value === 'string' && /^\d{12}_[a-f0-9]{8}$/.test(value);

/**
 * Entry of a customer account: by e-mail (entries made while logged in), older entries
 * without e-mail by the name (case-insensitive)
 */
export function belongsToAccount(
	e: Pick<StundenEintrag, 'email' | 'name'>,
	account: { email: string; name?: string }
): boolean {
	if (e.email) return e.email === account.email.trim().toLowerCase();
	const name = (account.name ?? '').trim().toLowerCase();
	return !!name && (e.name ?? '').trim().toLowerCase() === name;
}
