/**
 * Assistenz (feature `assistenz`): storage in Netlify Blobs, store `assistenz`.
 *   `config`         → persons, rates/deductions, start month of the year (AssistenzConfig)
 *   `monat-YYYY-MM`  → hours of all persons in that month (MonatsStunden)
 * Calculation: $lib/assistenz.ts. Admin pages: /admin/assistenz (protected in hooks.server.ts).
 */
import { getBlobStore } from '$lib/server/blobStore';
import { env } from '$env/dynamic/private';
import { randomUUID } from 'crypto';
import {
	ABZUG_FELDER,
	DEFAULT_CONFIG,
	KONTINGENT_FELDER,
	FERIEN_MIN,
	isMonat,
	istFerienSatz,
	parseStunden,
	rappen,
	type Abzug,
	type AssistenzConfig,
	type Kontingent,
	type Monat,
	type MonatsStunden,
	type Person,
	type PersonDetail,
	PERSON_DETAILS,
	CHECKED_DETAILS,
	type Saetze,
	type StundenEintrag
} from '$lib/assistenz';
import { ARBEITGEBER_FELDER, DEFAULT_VERTRAG, type Arbeitgeber } from '$lib/assistenzVertrag';
import { decryptDetails, encryptDetails, needsEncryption } from '$lib/server/assistenzCrypto';

const CONFIG_KEY = 'config';
const monatKey = (monat: Monat) => `monat-${monat}`;

export function getAssistenzStore() {
	const siteID = env.NETLIFY_SITE_ID;
	const token = env.NETLIFY_TOKEN;
	if (!siteID || !token) {
		throw new Error(
			`Netlify Blobs: NETLIFY_SITE_ID=${siteID ? 'gesetzt' : 'fehlt'}, NETLIFY_TOKEN=${token ? 'gesetzt' : 'fehlt'}`
		);
	}
	return getBlobStore({ name: 'assistenz', siteID, token, consistency: 'strong' });
}

/** AHV number and IBAN of the persons are stored encrypted (assistenzCrypto.ts) */
export async function loadConfig(): Promise<AssistenzConfig> {
	const stored = (await getAssistenzStore().get(CONFIG_KEY, {
		type: 'json'
	})) as Partial<AssistenzConfig> | null;
	const config: AssistenzConfig = {
		jahresbeginn: stored?.jahresbeginn ?? DEFAULT_CONFIG.jahresbeginn,
		personen: (stored?.personen ?? []).map(decryptDetails),
		saetze: stored?.saetze ?? [],
		arbeitgeber: stored?.arbeitgeber ? decryptDetails(stored.arbeitgeber) : undefined,
		vertragVorlage: stored?.vertragVorlage
	};
	// Key set up after details were stored in plain text → encrypt them once
	if (
		(stored?.personen ?? []).some(needsEncryption) ||
		(stored?.arbeitgeber && needsEncryption(stored.arbeitgeber))
	) {
		await saveConfig(config);
	}
	return config;
}

export async function saveConfig(config: AssistenzConfig) {
	await getAssistenzStore().setJSON(CONFIG_KEY, {
		...config,
		personen: config.personen.map(encryptDetails),
		arbeitgeber: config.arbeitgeber ? encryptDetails(config.arbeitgeber) : undefined
	});
}

/** Employer data from the settings form (AHV number checked like the persons') */
export async function saveArbeitgeber(form: Record<string, unknown>): Promise<string | null> {
	const arbeitgeber: Arbeitgeber = {};
	for (const { key } of ARBEITGEBER_FELDER) {
		const value = text(form[key]);
		if (value) arbeitgeber[key] = value;
	}
	for (const key of ['ahvNr', 'geburtsdatum'] as const) {
		const value = arbeitgeber[key];
		const rule = CHECKED_DETAILS[key];
		if (!value || !rule) continue;
		const error = rule.error(value);
		if (error) return error;
		arbeitgeber[key] = rule.format(value);
	}
	const config = await loadConfig();
	config.arbeitgeber = arbeitgeber;
	await saveConfig(config);
	return null;
}

/** Contract template; empty or identical to the standard → standard (follows later updates) */
export async function saveVertragVorlage(raw: unknown): Promise<string | null> {
	const vorlage = String(raw ?? '')
		.replace(/\r\n/g, '\n')
		.trim();
	if (vorlage.length > 60_000) return 'Die Vorlage ist zu lang.';
	const config = await loadConfig();
	config.vertragVorlage = vorlage && vorlage !== DEFAULT_VERTRAG.trim() ? vorlage : undefined;
	await saveConfig(config);
	return null;
}

export async function loadMonat(monat: Monat): Promise<MonatsStunden | null> {
	return (await getAssistenzStore().get(monatKey(monat), { type: 'json' })) as MonatsStunden | null;
}

export async function loadMonate(monate: Monat[]): Promise<Record<Monat, MonatsStunden | null>> {
	const list = await Promise.all(monate.map((m) => loadMonat(m)));
	return Object.fromEntries(monate.map((m, i) => [m, list[i]]));
}

/** All stored months (for «has this person hours anywhere?») */
async function loadAlleMonate(): Promise<MonatsStunden[]> {
	const store = getAssistenzStore();
	const { blobs } = await store.list({ prefix: 'monat-' });
	const list = await Promise.all(
		blobs.map((b) => store.get(b.key, { type: 'json' }) as Promise<MonatsStunden | null>)
	);
	return list.filter((m): m is MonatsStunden => !!m);
}

const TEXT_MAX = 80;
const text = (v: unknown, max = TEXT_MAX) =>
	String(v ?? '')
		.trim()
		.slice(0, max);

/** Parses «8,5» / «35.30»; empty → undefined, invalid → NaN */
function parseBetrag(raw: unknown): number | undefined {
	const s = text(raw).replace(',', '.');
	if (s === '') return undefined;
	const n = Number(s);
	return Number.isFinite(n) && n >= 0 && n <= 100000 ? n : NaN;
}

const optionalMonat = (raw: unknown): Monat | undefined | null => {
	const s = text(raw);
	if (!s) return undefined;
	return isMonat(s) ? s : null;
};

// ── Hours of a month ─────────────────────────────────────────────────────────

/**
 * Saves the hours of a month from the form fields `tag_<personId>` / `nacht_<personId>`.
 * Only known persons; empty fields are dropped. Returns an i18n error key or null.
 */
export async function saveMonatAusFormular(
	monat: Monat,
	form: Record<string, unknown>
): Promise<string | null> {
	const config = await loadConfig();
	const stunden: Record<string, StundenEintrag> = {};
	for (const p of config.personen) {
		const tag = parseStunden(form[`tag_${p.id}`]);
		const nacht = parseStunden(form[`nacht_${p.id}`]);
		if (Number.isNaN(tag) || Number.isNaN(nacht)) {
			return 'Stunden: bitte Zahlen wie 8 oder 8.5 eingeben.';
		}
		if (tag !== undefined || nacht !== undefined) {
			stunden[p.id] = {
				...(tag !== undefined && { tag }),
				...(nacht !== undefined && { nacht })
			};
		}
	}
	await saveMonat(monat, stunden);
	return null;
}

/** Stores the hours of a month (no hours → the month is removed) */
export async function saveMonat(monat: Monat, stunden: Record<string, StundenEintrag>) {
	const store = getAssistenzStore();
	if (Object.keys(stunden).length === 0) {
		await store.delete(monatKey(monat));
	} else {
		await store.setJSON(monatKey(monat), {
			monat,
			stunden,
			updatedAt: new Date().toISOString()
		} satisfies MonatsStunden);
	}
}

/** New person id (8 hex characters, see isValidPersonId) */
export const neuePersonId = () => randomUUID().slice(0, 8);

// ── Persons ──────────────────────────────────────────────────────────────────

/** Personal details from a form (settings, application form): trimmed, checked, formatted */
export function parseDetails(
	form: Record<string, unknown>
): Partial<Record<PersonDetail, string>> | { error: string } {
	const details: Partial<Record<PersonDetail, string>> = {};
	for (const { key } of PERSON_DETAILS) {
		const value = text(form[key]);
		if (value) details[key] = value;
	}
	for (const [key, check] of Object.entries(CHECKED_DETAILS) as [
		PersonDetail,
		NonNullable<(typeof CHECKED_DETAILS)[PersonDetail]>
	][]) {
		const value = details[key];
		if (!value) continue;
		const fieldError = check.error(value);
		if (fieldError) return { error: fieldError };
		details[key] = check.format(value);
	}
	return details;
}

function parsePerson(form: Record<string, unknown>): Omit<Person, 'id'> | { error: string } {
	const name = text(form.name);
	if (!name) return { error: 'Bitte einen Namen eintragen.' };
	const aktivAb = optionalMonat(form.aktivAb);
	const aktivBis = optionalMonat(form.aktivBis);
	if (aktivAb === null || aktivBis === null) {
		return { error: 'Monat bitte im Format JJJJ-MM eingeben, z.B. 2026-09.' };
	}
	if (aktivAb && aktivBis && aktivBis < aktivAb) {
		return { error: '«Aktiv bis» muss nach «Aktiv ab» liegen.' };
	}
	const details = parseDetails(form);
	if ('error' in details) return details;
	// Holiday pay: empty = standard of the rates, otherwise one of FERIEN_SAETZE
	const ferien = parseBetrag(form.ferien);
	if (ferien !== undefined && !istFerienSatz(ferien)) {
		return { error: 'Ferienentschädigung: bitte einen Satz aus der Liste wählen.' };
	}
	return {
		name,
		anstellung: text(form.anstellung),
		...details,
		...(ferien !== undefined && { ferien }),
		...(aktivAb && { aktivAb }),
		...(aktivBis && { aktivBis })
	};
}

export async function addPerson(
	form: Record<string, unknown>
): Promise<{ error: string } | { id: string }> {
	const input = parsePerson(form);
	if ('error' in input) return input;
	const config = await loadConfig();
	const id = neuePersonId();
	// Newest person on top (settings table and month tables; order changeable with ↑/↓)
	config.personen.unshift({ id, ...input });
	await saveConfig(config);
	return { id };
}

export async function updatePerson(id: string, form: Record<string, unknown>) {
	const input = parsePerson(form);
	if ('error' in input) return input.error;
	const config = await loadConfig();
	const index = config.personen.findIndex((p) => p.id === id);
	if (index < 0) return 'Person nicht gefunden.';
	config.personen[index] = { id, ...input };
	await saveConfig(config);
	return null;
}

export async function movePerson(id: string, richtung: -1 | 1) {
	const config = await loadConfig();
	const i = config.personen.findIndex((p) => p.id === id);
	const j = i + richtung;
	if (i < 0 || j < 0 || j >= config.personen.length) return;
	[config.personen[i], config.personen[j]] = [config.personen[j], config.personen[i]];
	await saveConfig(config);
}

/** Only persons without any recorded hours (otherwise months would lose rows) */
export async function deletePerson(id: string): Promise<string | null> {
	const monate = await loadAlleMonate();
	const used = monate.some((m) => {
		const e = m.stunden[id];
		return !!e && ((e.tag ?? 0) > 0 || (e.nacht ?? 0) > 0);
	});
	if (used) {
		return 'Diese Person hat erfasste Stunden und kann nicht gelöscht werden. Stattdessen «Aktiv bis» setzen.';
	}
	const config = await loadConfig();
	config.personen = config.personen.filter((p) => p.id !== id);
	await saveConfig(config);
	return null;
}

// ── Rates and deductions ─────────────────────────────────────────────────────

/** Form: gueltigAb, tag, nacht, ferien (percent, mandatory) + one percent field per ABZUG_FELDER key */
function parseSaetze(form: FormData): Saetze | { error: string } {
	const gueltigAb = text(form.get('gueltigAb'));
	if (!isMonat(gueltigAb)) {
		return { error: 'Monat bitte im Format JJJJ-MM eingeben, z.B. 2026-09.' };
	}
	const tag = parseBetrag(form.get('tag'));
	const nacht = parseBetrag(form.get('nacht'));
	if (tag === undefined || nacht === undefined || Number.isNaN(tag) || Number.isNaN(nacht)) {
		return { error: 'Bitte die Stundensätze für Tag und Nacht eintragen, z.B. 35.30.' };
	}
	// Standard holiday pay in percent, mandatory: at least 4 weeks (FERIEN_MIN, Art. 329a OR)
	const ferien = parseBetrag(form.get('ferien'));
	if (ferien === undefined || Number.isNaN(ferien) || ferien < FERIEN_MIN || ferien > 100) {
		return {
			error: 'Ferienentschädigung Standard: Pflichtfeld, mindestens 8.33 % (4 Wochen Ferien).'
		};
	}
	// Fixed deduction fields (AHV/IV/EO, ALV, Quellensteuer), empty or 0 = no deduction
	const abzuege: Abzug[] = [];
	for (const feld of ABZUG_FELDER) {
		const prozent = parseBetrag(form.get(feld.key));
		if (prozent !== undefined && (Number.isNaN(prozent) || prozent > 100)) {
			return { error: 'Abzüge: Prozent bitte als Zahl zwischen 0 und 100 eingeben, z.B. 5.3.' };
		}
		if (prozent) abzuege.push({ name: feld.name, prozent: Math.round(prozent * 10000) / 10000 });
	}
	// Hour quotas: day hours per month, hours per night; empty = no quota
	const kontingente: Kontingent[] = [];
	for (const feld of KONTINGENT_FELDER) {
		const tagMax = parseBetrag(form.get(`kontingent_${feld.key}_tag`));
		const nachtProNacht = parseBetrag(form.get(`kontingent_${feld.key}_nacht`));
		const umwandlung = parseBetrag(form.get(`kontingent_${feld.key}_umwandlung`));
		if (tagMax !== undefined && (Number.isNaN(tagMax) || tagMax > 744)) {
			return {
				error: 'Kontingent: Tagesstunden pro Monat bitte als Zahl zwischen 0 und 744 eingeben.'
			};
		}
		if (nachtProNacht !== undefined && (Number.isNaN(nachtProNacht) || nachtProNacht > 24)) {
			return { error: 'Kontingent: Stunden je Nacht bitte als Zahl zwischen 0 und 24 eingeben.' };
		}
		if (umwandlung !== undefined && (Number.isNaN(umwandlung) || umwandlung > 24)) {
			return {
				error: 'Kontingent: Umwandlungssatz bitte als Zahl zwischen 0 und 24 eingeben, z.B. 1.67.'
			};
		}
		if (tagMax || nachtProNacht) {
			kontingente.push({
				name: feld.name,
				...(tagMax && { tagMax: rappen(tagMax) }),
				...(nachtProNacht && { nachtProNacht: rappen(nachtProNacht) }),
				...(umwandlung && { umwandlung: Math.round(umwandlung * 10000) / 10000 })
			});
		}
	}
	return {
		gueltigAb,
		tag: rappen(tag),
		nacht: rappen(nacht),
		ferien: Math.round(ferien * 10000) / 10000,
		abzuege,
		...(kontingente.length && { kontingente })
	};
}

/**
 * Creates or replaces the version with the same «gültig ab» month.
 * `original` = month of the edited version (changing «gültig ab» moves it).
 */
export async function saveSaetze(form: FormData): Promise<string | null> {
	const input = parseSaetze(form);
	if ('error' in input) return input.error;
	const original = text(form.get('original'));
	const config = await loadConfig();
	if (input.gueltigAb !== original && config.saetze.some((s) => s.gueltigAb === input.gueltigAb)) {
		return 'Für diesen Monat gibt es schon Sätze — bitte diese bearbeiten.';
	}
	config.saetze = [
		...config.saetze.filter((s) => s.gueltigAb !== original && s.gueltigAb !== input.gueltigAb),
		input
	].sort((a, b) => a.gueltigAb.localeCompare(b.gueltigAb));
	await saveConfig(config);
	return null;
}

export async function deleteSaetze(gueltigAb: string) {
	const config = await loadConfig();
	config.saetze = config.saetze.filter((s) => s.gueltigAb !== gueltigAb);
	await saveConfig(config);
}

export async function setJahresbeginn(raw: unknown): Promise<string | null> {
	const monat = Number(raw);
	if (!Number.isInteger(monat) || monat < 1 || monat > 12) return 'Ungültiger Monat.';
	const config = await loadConfig();
	config.jahresbeginn = monat;
	await saveConfig(config);
	return null;
}

export const isValidPersonId = (v: unknown): v is string =>
	typeof v === 'string' && /^[a-f0-9]{8}$/.test(v);
