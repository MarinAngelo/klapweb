/**
 * Checks for the public checkout endpoint /api/invoice, which sends mails to the address entered
 * in the form: valid single recipient, limited field sizes, no line breaks or links in the fields
 * that appear in the customer mail and on the invoice.
 */

const MAX_FIELDS = 60;
const MAX_KEY = 100;
const MAX_TEXT = 5000;
const MAX_LINE = 200;
const MAX_NAME = 80;

const NAME_FIELDS = new Set(['vorname', 'nachname', 'name']);
const LINE_FIELDS = new Set([
	...NAME_FIELDS,
	'firma',
	'email',
	'tel',
	'adresse',
	'plz',
	'ort',
	'land',
	'projektname'
]);
/** One address, no list («a@x.ch,b@y.ch») and no «Name <address>» */
const EMAIL_RE = /^[^\s@,;<>()"]+@[^\s@,;<>()"]+\.[^\s@,;<>()"]+$/;

const singleLine = (s: string) => s.replace(/[\s\p{Cc}\u2028\u2029]+/gu, ' ').trim();
const isRecord = (v: unknown): v is Record<string, unknown> =>
	!!v && typeof v === 'object' && !Array.isArray(v);

export type CheckoutFields =
	| { ok: true; data: Record<string, string>; labels: Record<string, string> }
	/** error = i18n key */
	| { ok: false; error: string };

export function cleanCheckoutFields(rawData: unknown, rawLabels: unknown): CheckoutFields {
	const invalid = { ok: false, error: 'Bitte prüfen Sie Ihre Angaben.' } as const;
	if (!isRecord(rawData)) return invalid;
	const entries = Object.entries(rawData).filter(([, v]) => v !== null && v !== undefined);
	if (entries.length > MAX_FIELDS) return invalid;

	const data: Record<string, string> = {};
	for (const [key, raw] of entries) {
		if (key.length > MAX_KEY || !['string', 'number', 'boolean'].includes(typeof raw))
			return invalid;
		const value = LINE_FIELDS.has(key) ? singleLine(String(raw)) : String(raw);
		const max = NAME_FIELDS.has(key) ? MAX_NAME : LINE_FIELDS.has(key) ? MAX_LINE : MAX_TEXT;
		if (value.length > max) return invalid;
		if (LINE_FIELDS.has(key) && value.includes('://')) return invalid;
		if (NAME_FIELDS.has(key) && /www\.|[/@<>]/i.test(value)) return invalid;
		data[key] = value;
	}
	if (!EMAIL_RE.test(data.email ?? '')) {
		return { ok: false, error: 'Bitte gültige E-Mail eingeben' };
	}

	// Labels only for submitted fields (mail to the operator)
	const labels: Record<string, string> = {};
	for (const key of Object.keys(data)) {
		const label = isRecord(rawLabels) ? rawLabels[key] : undefined;
		if (typeof label === 'string') labels[key] = singleLine(label).slice(0, MAX_LINE);
	}
	return { ok: true, data, labels };
}

/** Prismic locale of the request, `undefined` = main language */
export const cleanLang = (lang: unknown): string | undefined =>
	typeof lang === 'string' && /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(lang) ? lang : undefined;

// Rate limit per IP (in-memory, per instance)
const RATE_WINDOW_MS = 10 * 60_000;
const RATE_MAX = 10;
const requestLog = new Map<string, number[]>();

export function checkoutRateLimited(ip: string, now = Date.now()): boolean {
	for (const [key, times] of requestLog) {
		if (now - times[times.length - 1] >= RATE_WINDOW_MS) requestLog.delete(key);
	}
	const recent = (requestLog.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
	if (recent.length >= RATE_MAX) return true;
	requestLog.set(ip, [...recent, now]);
	return false;
}
