/**
 * Discount codes («Rabatt-Codes», admin `/admin/rabatt-codes`, stored by discountCodeStore.ts) —
 * shared by the shop checkout (/api/invoice) and the appointment booking (/api/buche-termin).
 * Pure logic (tests in discountCodes.test.ts). Check only here: case-insensitive, expiry included.
 */

/** expiresAt: date «YYYY-MM-DD» (valid through that day, Swiss time) or an ISO timestamp (old Prismic field) */
export type DiscountCode = { code: string; percent: number; expiresAt?: string };

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** Today in Switzerland as «YYYY-MM-DD» */
export function zurichDate(now = Date.now()): string {
	return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Zurich' }).format(new Date(now));
}

function isExpired(expiresAt: string | undefined, now: number): boolean {
	if (!expiresAt) return false;
	if (DATE_ONLY.test(expiresAt)) return expiresAt < zurichDate(now);
	const expiry = new Date(expiresAt).getTime();
	return !isNaN(expiry) && expiry < now;
}

export type DiscountCheck =
	| { ok: true; code: string; percent: number }
	| { ok: false; reason: 'invalid' | 'expired' };

/** Valid entries (code + percent > 0) of the old Prismic field (settings › Rechnungen) */
export function discountCodesFrom(settingsData: Record<string, unknown> | null | undefined) {
	const raw = settingsData?.discount_codes;
	if (!Array.isArray(raw)) return [] as DiscountCode[];
	return raw
		.map((c: { code?: string; discount_percent?: number; expiry_date?: string }) => ({
			code: (c.code ?? '').trim(),
			percent: Number(c.discount_percent ?? 0),
			expiresAt: c.expiry_date || undefined
		}))
		.filter((c) => c.code && c.percent > 0);
}

export function checkDiscountCode(
	codes: DiscountCode[],
	input: string | null | undefined,
	now = Date.now()
): DiscountCheck {
	const wanted = (input ?? '').trim().toLowerCase();
	const match = wanted ? codes.find((c) => c.code.toLowerCase() === wanted) : undefined;
	if (!match) return { ok: false, reason: 'invalid' };
	if (isExpired(match.expiresAt, now)) return { ok: false, reason: 'expired' };
	return { ok: true, code: match.code, percent: match.percent };
}

/** Price after the discount, whole cents (same rounding as the checkout) */
export const discountedPrice = (price: number, percent: number) =>
	Math.round(price * (1 - percent / 100) * 100) / 100;

export type DiscountCodeInputError = 'empty_code' | 'percent' | 'date' | 'duplicate';

/**
 * Codes entered in the admin → clean list, or the first error with the row (1-based).
 * Empty rows are skipped; timestamps (old Prismic field) become the Swiss date.
 */
export function normalizeDiscountCodes(
	input: Array<{ code?: unknown; percent?: unknown; expiresAt?: unknown }>
): { ok: true; codes: DiscountCode[] } | { ok: false; error: DiscountCodeInputError; row: number } {
	const codes: DiscountCode[] = [];
	const seen = new Set<string>();
	for (const [i, raw] of input.entries()) {
		const row = i + 1;
		const code = String(raw.code ?? '').trim();
		const percentText = String(raw.percent ?? '').trim();
		let expiresAt = String(raw.expiresAt ?? '').trim();
		if (!code && !percentText && !expiresAt) continue;
		if (!code) return { ok: false, error: 'empty_code', row };
		const percent = Number(percentText);
		if (!Number.isFinite(percent) || percent <= 0 || percent > 100) {
			return { ok: false, error: 'percent', row };
		}
		if (expiresAt && !DATE_ONLY.test(expiresAt)) {
			const time = new Date(expiresAt).getTime();
			if (isNaN(time)) return { ok: false, error: 'date', row };
			expiresAt = zurichDate(time);
		}
		const key = code.toLowerCase();
		if (seen.has(key)) return { ok: false, error: 'duplicate', row };
		seen.add(key);
		codes.push({ code, percent, ...(expiresAt ? { expiresAt } : {}) });
	}
	return { ok: true, codes };
}
