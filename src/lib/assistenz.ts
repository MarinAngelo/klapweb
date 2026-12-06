/**
 * Assistenz (feature `assistenz`): monthly hours of the assistants → wages and deductions.
 *
 * Pure calculation, shared by server (CSV export) and browser (live totals while typing).
 * Storage: $lib/server/assistenz.ts, admin pages: /admin/assistenz.
 *
 * Per person and month: day hours × day rate + night hours × night rate, plus holiday pay
 * (percentage of it: person's own value or the standard of the rates) = gross wage, deductions = gross × percentage (each rounded to 5 Rappen), net = gross − deductions.
 * Rates and deductions are versioned («gültig ab» month), so a rate change never
 * recalculates earlier months.
 */

/** «YYYY-MM» */
export type Monat = string;

import { formatIban, isValidIban } from './qrBill.js';

import type { Arbeitgeber } from '$lib/assistenzVertrag';

export type Person = {
	id: string;
	name: string;
	/** Free text as in the former spreadsheet: «Fix», «Springer», «Springerin» … */
	anstellung: string;
	/** First and last month with work (inclusive); empty = open */
	aktivAb?: Monat;
	aktivBis?: Monat;
	/**
	 * Own holiday pay in percent (one of FERIEN_SAETZE); not set = standard of the rates
	 * (Saetze.ferien). Not versioned: a change applies to all months of the person.
	 */
	ferien?: number;
} & Partial<Record<PersonDetail, string>>;

/** Selectable own holiday pay rates: 5 and 6 weeks (a person cannot have none) */
export const FERIEN_SAETZE = [
	{ prozent: 10.64, wochen: 5 },
	{ prozent: 13.04, wochen: 6 }
] as const;
/** Legal minimum holiday pay (4 weeks, Art. 329a OR), lower bound of the standard rate */
export const FERIEN_MIN = 8.33;
/** Mandatory minimum until the completed 20th year of age (5 weeks, Art. 329a OR) */
export const FERIEN_MIN_U20 = 10.64;

export const istFerienSatz = (v: number) => FERIEN_SAETZE.some((s) => s.prozent === v);

/** Holiday pay percent of a person in a month: own value, otherwise the standard of the rates */
export const ferienProzent = (person: Pick<Person, 'ferien'> | undefined, saetze: Saetze | null) =>
	person?.ferien ?? saetze?.ferien ?? 0;

/** Completed years of age on a date (both YYYY-MM-DD); undefined without valid birth date */
export function alterAm(geburtsdatum: string | undefined, datum: string): number | undefined {
	if (!geburtsdatum || !/^\d{4}-\d{2}-\d{2}$/.test(geburtsdatum)) return undefined;
	const [gj, gm, gt] = geburtsdatum.split('-').map(Number);
	const [j, m, t] = datum.split('-').map(Number);
	return j - gj - (m < gm || (m === gm && t < gt) ? 1 : 0);
}

/**
 * True if the person is under 20 at the start of the month but gets less than the mandatory
 * holiday pay (FERIEN_MIN_U20) — only a warning, the calculation uses the stored rate
 */
export function ferienUnterMinimum(
	person: Pick<Person, 'ferien' | 'geburtsdatum'>,
	saetze: Saetze | null,
	monat: Monat
): boolean {
	const alter = alterAm(person.geburtsdatum, `${monat}-01`);
	return alter !== undefined && alter < 20 && ferienProzent(person, saetze) < FERIEN_MIN_U20;
}

/**
 * Personal details of an assistant (for payslips), all optional free text. `name` above stays the
 * display name (tables, import matching); these fields are only stored and shown in the settings.
 * Sensitive (AHV number, bank) → never in mails, CSV exports or logs.
 */
export const PERSON_DETAILS = [
	{ key: 'anrede', label: 'Anrede' },
	{ key: 'vorname', label: 'Vorname' },
	{ key: 'nachname', label: 'Nachname' },
	{ key: 'geburtsdatum', label: 'Geburtsdatum' },
	{ key: 'zivilstand', label: 'Zivilstand' },
	{ key: 'nationalitaet', label: 'Nationalität' },
	{ key: 'email', label: 'E-Mail' },
	{ key: 'adresse', label: 'Adresse' },
	{ key: 'adresszusatz', label: 'Adresszusatz' },
	{ key: 'plz', label: 'PLZ' },
	{ key: 'ort', label: 'Ort' },
	{ key: 'ahvNr', label: 'AHV-Nr.' },
	{ key: 'bank', label: 'Bank-/Postverbindung (IBAN)' }
] as const;
export type PersonDetail = (typeof PERSON_DETAILS)[number]['key'];

/** Detail fields with a fixed choice (select); an older stored value stays selectable */
export const DETAIL_OPTIONS: Partial<Record<PersonDetail, readonly string[]>> = {
	anrede: ['Frau', 'Herr'],
	zivilstand: [
		'ledig',
		'verheiratet',
		'in eingetragener Partnerschaft',
		'getrennt',
		'geschieden',
		'verwitwet'
	]
};

/** Input type per detail field (default text); dates are stored as YYYY-MM-DD */
export const DETAIL_INPUT_TYPE: Partial<Record<PersonDetail, 'date' | 'email'>> = {
	geburtsdatum: 'date',
	email: 'email'
};

/** Placeholder per detail field */
export const DETAIL_PLACEHOLDER: Partial<Record<PersonDetail, string>> = {
	nationalitaet: 'z.B. Schweiz',
	ahvNr: '756.1234.5678.97',
	bank: 'CH93 0076 2011 6238 5295 7'
};

/** Swiss date 23.03.1985 from YYYY-MM-DD (other values unchanged) */
export const datumCh = (iso?: string) =>
	iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('.') : (iso ?? '');

/** Required in the application form (Formular «Personalien Assistenz») */
export const ANTRAG_REQUIRED: readonly PersonDetail[] = [
	'vorname',
	'nachname',
	'geburtsdatum',
	'zivilstand',
	'nationalitaet',
	'email',
	'adresse',
	'plz',
	'ort',
	'ahvNr',
	'bank'
];

/** Application from the website form, waiting for approval in the admin */
export type AssistenzAntrag = {
	id: string;
	createdAt: string;
	details: Partial<Record<PersonDetail, string>>;
	/** Desired employment (ANSTELLUNGEN) */
	anstellung?: string;
};

/** Employment types offered (application form, suggestions in the admin); Anstellung stays free text */
export const ANSTELLUNGEN = ['Fix', 'Springer*in'] as const;

/** Select options for Anstellung: the offered types + an older free-text value (e.g. «Springerin») */
export const anstellungOptionen = (current?: string): string[] =>
	current && !(ANSTELLUNGEN as readonly string[]).includes(current)
		? [...ANSTELLUNGEN, current]
		: [...ANSTELLUNGEN];

export const EMAIL_ERROR = 'Bitte eine gültige E-Mail-Adresse eingeben.';
export const DATE_ERROR = 'Bitte ein gültiges Datum eingeben.';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const AHV_FORMAT_ERROR = 'AHV-Nr.: 13 Ziffern, beginnt mit 756.';
export const AHV_CHECK_ERROR = 'AHV-Nr.: Prüfziffer (letzte Ziffer) stimmt nicht — Tippfehler?';

/** Error key (translations.ts) for an AHV number, null = valid */
export function ahvNrError(raw: string): string | null {
	const digits = raw.replace(/\D/g, '');
	if (!/^756\d{10}$/.test(digits)) return AHV_FORMAT_ERROR;
	const sum = [...digits.slice(0, 12)].reduce((s, d, i) => s + Number(d) * (i % 2 ? 3 : 1), 0);
	return (10 - (sum % 10)) % 10 === Number(digits[12]) ? null : AHV_CHECK_ERROR;
}

/** AHV number in the usual notation 756.1234.5678.97, null = invalid */
export function formatAhvNr(raw: string): string | null {
	if (ahvNrError(raw)) return null;
	const d = raw.replace(/\D/g, '');
	return `${d.slice(0, 3)}.${d.slice(3, 7)}.${d.slice(7, 11)}.${d.slice(11)}`;
}

export const IBAN_ERROR = 'IBAN ungültig — Tippfehler? (z.B. CH93 0076 2011 6238 5295 7)';

/**
 * Person details with a format check (settings form + server). `complete` = enough typed to check
 * while typing (otherwise only on leaving the field), `format` = stored notation.
 */
export const CHECKED_DETAILS: Partial<
	Record<
		PersonDetail,
		{
			error: (v: string) => string | null;
			format: (v: string) => string;
			complete: (v: string) => boolean;
		}
	>
> = {
	ahvNr: {
		error: ahvNrError,
		format: (v) => formatAhvNr(v) ?? v,
		complete: (v) => v.replace(/\D/g, '').length >= 13
	},
	geburtsdatum: {
		error: (v) => {
			const d = new Date(`${v}T00:00:00Z`);
			const ok = /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(d.getTime());
			return ok && v >= '1900-01-01' && d.getTime() < Date.now() ? null : DATE_ERROR;
		},
		format: (v) => v,
		complete: (v) => v.length >= 10
	},
	email: {
		error: (v) => (EMAIL_RE.test(v.trim()) ? null : EMAIL_ERROR),
		format: (v) => v.trim().toLowerCase(),
		// Only on leaving the field (no «complete» length)
		complete: () => false
	},
	bank: {
		error: (v) => (isValidIban(v) ? null : IBAN_ERROR),
		format: formatIban,
		// CH/LI IBANs have 21 characters; other countries only on leaving the field
		complete: (v) => /^(CH|LI)/i.test(v.trim()) && v.replace(/\s/g, '').length >= 21
	}
};

export type Abzug = { name: string; prozent: number };

/**
 * The deductions entered in the admin (fixed fields, same for all persons).
 * `name` is stored in the rates and shown as column title.
 */
export const ABZUG_FELDER = [
	{ key: 'ahv', name: 'AHV/IV/EO', placeholder: '5.3' },
	{ key: 'alv', name: 'ALV', placeholder: '1.1' },
	{ key: 'quellensteuer', name: 'Quellensteuer', placeholder: '5' }
] as const;

/**
 * Social insurance deductions (AHV/IV/EO, ALV …) as opposed to the withholding tax.
 * Unknown names from older versions count as social insurance.
 */
export const istSozialabzug = (name: string) => !/quellensteuer/i.test(name);

/**
 * Hour quotas granted by a payer (IV …), entered per rate version.
 * Day hours: maximum per month; night: maximum hours per night (× nights of the month).
 */
export const KONTINGENT_FELDER = [{ key: 'iv', name: 'IV' }] as const;

export type Kontingent = {
	name: string;
	/** Maximum day hours per month */
	tagMax?: number;
	/** Maximum hours per night */
	nachtProNacht?: number;
	/** Conversion rate night → day: extra day hours per unused night */
	umwandlung?: number;
};

/** Rates and deductions valid from a month until the next version */
export type Saetze = {
	gueltigAb: Monat;
	/** CHF per hour */
	tag: number;
	nacht: number;
	/**
	 * Standard holiday pay in percent of day + night wage (at least FERIEN_MIN, mandatory when
	 * saving; older imported versions may lack it), added to the gross wage; persons with an own
	 * value (Person.ferien) use theirs
	 */
	ferien?: number;
	abzuege: Abzug[];
	/** Hour quotas (KONTINGENT_FELDER), all persons together */
	kontingente?: Kontingent[];
};

export type AssistenzConfig = {
	/** Month the assistance year starts with (1–12), e.g. 9 = September to August */
	jahresbeginn: number;
	/** Order = display order */
	personen: Person[];
	saetze: Saetze[];
	/** Employer data for the employment contract (AHV number stored encrypted) */
	arbeitgeber?: Arbeitgeber;
	/** Contract template with placeholders (empty = DEFAULT_VERTRAG) */
	vertragVorlage?: string;
};

export type StundenEintrag = { tag?: number; nacht?: number };

export type MonatsStunden = {
	monat: Monat;
	/** Key = person id */
	stunden: Record<string, StundenEintrag>;
	updatedAt?: string;
};

export const MONAT_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
export const isMonat = (v: unknown): v is Monat => typeof v === 'string' && MONAT_RE.test(v);

export const DEFAULT_CONFIG: AssistenzConfig = { jahresbeginn: 9, personen: [], saetze: [] };

/** Rounds to Rappen (avoids 0.1 + 0.2 artefacts); for sums of already rounded amounts */
export const rappen = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * Rounds a computed CHF amount to 5 Rappen, .025 upwards (Swiss payroll practice,
 * e.g. 84.966 → 84.95, 34.125 → 34.15). The small offset absorbs float artefacts.
 */
export const fuenfRappen = (n: number) => Math.round(n * 20 + 1e-7) / 20;

export function addMonate(monat: Monat, delta: number): Monat {
	const [y, m] = monat.split('-').map(Number);
	const index = y * 12 + (m - 1) + delta;
	return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** First year of the assistance year that contains the month (Sept 2026 – Aug 2027 → 2026) */
export function jahrVonMonat(monat: Monat, jahresbeginn: number): number {
	const [y, m] = monat.split('-').map(Number);
	return m >= jahresbeginn ? y : y - 1;
}

/** The 12 months of an assistance year */
export function monateDesJahres(jahr: number, jahresbeginn: number): Monat[] {
	const start = `${jahr}-${String(jahresbeginn).padStart(2, '0')}`;
	return Array.from({ length: 12 }, (_, i) => addMonate(start, i));
}

/** Rates valid in the month: latest version with «gültig ab» ≤ month */
export function saetzeFuer(config: AssistenzConfig, monat: Monat): Saetze | null {
	return (
		[...config.saetze]
			.filter((s) => s.gueltigAb <= monat)
			.sort((a, b) => b.gueltigAb.localeCompare(a.gueltigAb))[0] ?? null
	);
}

export const personAktiv = (p: Person, monat: Monat) =>
	(!p.aktivAb || p.aktivAb <= monat) && (!p.aktivBis || p.aktivBis >= monat);

const hatStunden = (e?: StundenEintrag) => !!e && ((e.tag ?? 0) > 0 || (e.nacht ?? 0) > 0);

export type Betraege = {
	tag: number;
	nacht: number;
	stunden: number;
	taglohn: number;
	nachtlohn: number;
	/** Holiday pay (Ferienentschädigung) on day + night wage */
	ferien: number;
	/** Day + night wage + holiday pay; deductions are based on it */
	brutto: number;
	/** Per deduction name */
	abzuege: Record<string, number>;
	/** Sum of the social insurance deductions (without withholding tax) */
	sozialabzuege: number;
	abzuegeTotal: number;
	netto: number;
};

export type Zeile = Betraege & { person: Person; leer: boolean };

/** Quota of a month: maximum, used and remaining hours (negative rest = exceeded) */
export type KontingentStand = {
	name: string;
	/** `max` includes `zusatz` (day hours from unused nights × conversion rate) */
	tag: {
		max: number;
		genutzt: number;
		rest: number;
		zusatz: number;
		ungenutzteNaechte: number;
	} | null;
	nacht: { max: number; genutzt: number; rest: number; naechte: number } | null;
};

export type MonatsResultat = {
	monat: Monat;
	saetze: Saetze | null;
	zeilen: Zeile[];
	total: Betraege;
	kontingente: KontingentStand[];
	/** At least one value entered */
	erfasst: boolean;
};

const leereBetraege = (): Betraege => ({
	tag: 0,
	nacht: 0,
	stunden: 0,
	taglohn: 0,
	nachtlohn: 0,
	ferien: 0,
	brutto: 0,
	abzuege: {},
	sozialabzuege: 0,
	abzuegeTotal: 0,
	netto: 0
});

function addiere(ziel: Betraege, b: Betraege) {
	ziel.tag = rappen(ziel.tag + b.tag);
	ziel.nacht = rappen(ziel.nacht + b.nacht);
	ziel.stunden = rappen(ziel.stunden + b.stunden);
	ziel.taglohn = rappen(ziel.taglohn + b.taglohn);
	ziel.nachtlohn = rappen(ziel.nachtlohn + b.nachtlohn);
	ziel.ferien = rappen(ziel.ferien + b.ferien);
	ziel.brutto = rappen(ziel.brutto + b.brutto);
	for (const [name, betrag] of Object.entries(b.abzuege)) {
		ziel.abzuege[name] = rappen((ziel.abzuege[name] ?? 0) + betrag);
	}
	ziel.sozialabzuege = rappen(ziel.sozialabzuege + b.sozialabzuege);
	ziel.abzuegeTotal = rappen(ziel.abzuegeTotal + b.abzuegeTotal);
	ziel.netto = rappen(ziel.netto + b.netto);
}

export function berechneBetraege(
	eintrag: StundenEintrag | undefined,
	saetze: Saetze | null,
	person?: Pick<Person, 'ferien'>
): Betraege {
	const tag = Math.max(0, eintrag?.tag ?? 0);
	const nacht = Math.max(0, eintrag?.nacht ?? 0);
	// Every computed amount on 5 Rappen, like the payslips; sums of them stay exact
	const taglohn = saetze ? fuenfRappen(tag * saetze.tag) : 0;
	const nachtlohn = saetze ? fuenfRappen(nacht * saetze.nacht) : 0;
	const ferien = fuenfRappen(((taglohn + nachtlohn) * ferienProzent(person, saetze)) / 100);
	const brutto = rappen(taglohn + nachtlohn + ferien);
	const abzuege: Record<string, number> = {};
	for (const a of saetze?.abzuege ?? []) {
		abzuege[a.name] = rappen((abzuege[a.name] ?? 0) + fuenfRappen((brutto * a.prozent) / 100));
	}
	const abzuegeTotal = rappen(Object.values(abzuege).reduce((s, v) => s + v, 0));
	const sozialabzuege = rappen(
		Object.entries(abzuege)
			.filter(([name]) => istSozialabzug(name))
			.reduce((s, [, v]) => s + v, 0)
	);
	return {
		tag,
		nacht,
		stunden: rappen(tag + nacht),
		taglohn,
		nachtlohn,
		ferien,
		brutto,
		abzuege,
		sozialabzuege,
		abzuegeTotal,
		netto: rappen(brutto - abzuegeTotal)
	};
}

/** Number of days (= nights) of the month */
export function tageImMonat(monat: Monat): number {
	const [y, m] = monat.split('-').map(Number);
	return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/**
 * Quotas of the month compared with the hours of all persons:
 * night maximum = nights of the month × maximum hours per night.
 * Unused nights (unused night hours ÷ hours per night) × conversion rate enlarge the day quota,
 * e.g. 30 nights, 19 used → 11 × 1.67 = 18.37 extra day hours.
 */
export function berechneKontingente(
	saetze: Saetze | null,
	monat: Monat,
	total: Pick<Betraege, 'tag' | 'nacht'>
): KontingentStand[] {
	const naechte = tageImMonat(monat);
	return (saetze?.kontingente ?? [])
		.filter((k) => k.tagMax || k.nachtProNacht)
		.map((k) => {
			const nachtMax = k.nachtProNacht ? rappen(k.nachtProNacht * naechte) : 0;
			const nachtRest = rappen(nachtMax - total.nacht);
			const ungenutzteNaechte =
				k.nachtProNacht && nachtRest > 0 ? rappen(nachtRest / k.nachtProNacht) : 0;
			const zusatz = k.umwandlung ? rappen(ungenutzteNaechte * k.umwandlung) : 0;
			const tagMax = k.tagMax ? rappen(k.tagMax + zusatz) : 0;
			return {
				name: k.name,
				tag: tagMax
					? {
							max: tagMax,
							genutzt: total.tag,
							rest: rappen(tagMax - total.tag),
							zusatz,
							ungenutzteNaechte
						}
					: null,
				nacht: nachtMax ? { max: nachtMax, genutzt: total.nacht, rest: nachtRest, naechte } : null
			};
		});
}

/**
 * Rows of a month: every person active in the month, plus anybody with hours
 * in it (e.g. «aktiv bis» set later). Order of the person list.
 */
export function berechneMonat(
	config: AssistenzConfig,
	monat: Monat,
	daten: MonatsStunden | null | undefined
): MonatsResultat {
	const saetze = saetzeFuer(config, monat);
	const stunden = daten?.stunden ?? {};
	const total = leereBetraege();
	const zeilen: Zeile[] = config.personen
		.filter((p) => personAktiv(p, monat) || hatStunden(stunden[p.id]))
		.map((person) => {
			const b = berechneBetraege(stunden[person.id], saetze, person);
			addiere(total, b);
			return { ...b, person, leer: !hatStunden(stunden[person.id]) };
		});
	return {
		monat,
		saetze,
		zeilen,
		total,
		kontingente: berechneKontingente(saetze, monat, total),
		erfasst: zeilen.some((z) => !z.leer)
	};
}

export type JahresResultat = {
	jahr: number;
	monate: MonatsResultat[];
	/** Only persons with hours in the year */
	proPerson: { person: Person; total: Betraege }[];
	total: Betraege;
};

export function berechneJahr(
	config: AssistenzConfig,
	jahr: number,
	daten: Record<Monat, MonatsStunden | null>
): JahresResultat {
	const monate = monateDesJahres(jahr, config.jahresbeginn).map((m) =>
		berechneMonat(config, m, daten[m])
	);
	const total = leereBetraege();
	const proPerson = new Map<string, { person: Person; total: Betraege }>();
	for (const m of monate) {
		addiere(total, m.total);
		for (const z of m.zeilen) {
			if (z.leer) continue;
			const entry = proPerson.get(z.person.id) ?? { person: z.person, total: leereBetraege() };
			addiere(entry.total, z);
			proPerson.set(z.person.id, entry);
		}
	}
	// Order of the person list
	const order = new Map(config.personen.map((p, i) => [p.id, i]));
	return {
		jahr,
		monate,
		proPerson: [...proPerson.values()].sort(
			(a, b) => (order.get(a.person.id) ?? 0) - (order.get(b.person.id) ?? 0)
		),
		total
	};
}

/** All deduction names used in the given results (column order of first appearance) */
export function abzugNamen(monate: MonatsResultat[]): string[] {
	const names: string[] = [];
	for (const m of monate)
		for (const a of m.saetze?.abzuege ?? []) if (!names.includes(a.name)) names.push(a.name);
	return names;
}

/** Hours from a form value: «8,5» → 8.5; empty → undefined; invalid → NaN */
export function parseStunden(raw: unknown): number | undefined {
	const s = String(raw ?? '')
		.trim()
		.replace(',', '.');
	if (s === '') return undefined;
	const n = Number(s);
	return Number.isFinite(n) && n >= 0 && n <= 744 ? rappen(n) : NaN;
}

/** Month name for display, e.g. «September 2026» */
export const monatName = (monat: Monat, locale = 'de-CH') =>
	new Date(`${monat}-01T00:00:00Z`).toLocaleString(locale, {
		month: 'long',
		year: 'numeric',
		timeZone: 'UTC'
	});

export const fmtChf = (n: number) =>
	new Intl.NumberFormat('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

/** Hours without trailing zeros: 8 / 8.5 / 8.25 */
export const fmtStunden = (n: number) =>
	new Intl.NumberFormat('de-CH', { maximumFractionDigits: 2 }).format(n);
