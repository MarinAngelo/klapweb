/**
 * Discount codes («Rabatt-Codes», settings tab «Rechnungen», field `discount_codes`) —
 * shared by the shop checkout (/api/invoice) and the appointment booking (/api/buche-termin).
 * Check only here: case-insensitive, expiry date included.
 */

export type DiscountCode = { code: string; percent: number; expiresAt?: string };

export type DiscountCheck =
	| { ok: true; code: string; percent: number }
	| { ok: false; reason: 'invalid' | 'expired' };

/** Valid entries (code + percent > 0) of the settings document */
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
	const expiry = match.expiresAt ? new Date(match.expiresAt).getTime() : NaN;
	if (!isNaN(expiry) && expiry < now) return { ok: false, reason: 'expired' };
	return { ok: true, code: match.code, percent: match.percent };
}

/** Price after the discount, whole cents (same rounding as the checkout) */
export const discountedPrice = (price: number, percent: number) =>
	Math.round(price * (1 - percent / 100) * 100) / 100;
