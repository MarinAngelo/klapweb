/**
 * Rabatt-Codes: set in the admin (`/admin/rabatt-codes`), stored in the blob store `rabatt_codes`
 * (key `current`) — never in Prismic, whose Content API is public (the old group «Rabatt-Codes»
 * `settings.discount_codes` could be read by anyone, including 100 % codes).
 *
 * Transition: until the list is saved once in the admin, the Prismic field still applies (the
 * admin shows those codes to take them over). «Inhalte prüfen» reports a filled Prismic field.
 */
import { env } from '$env/dynamic/private';
import { getBlobStore } from '$lib/server/blobStore';
import { discountCodesFrom, type DiscountCode } from '$lib/server/discountCodes';

const KEY = 'current';

type StoredCodes = { codes: DiscountCode[]; updatedAt: string };

export type DiscountCodes = {
	codes: DiscountCode[];
	/** admin = saved in the admin (also an empty list), prismic = old field, null = none */
	source: 'admin' | 'prismic' | null;
	updatedAt: string | null;
};

function getStore() {
	const siteID = env.NETLIFY_SITE_ID;
	const token = env.NETLIFY_TOKEN;
	if (!siteID || !token) throw new Error('Netlify Blobs: NETLIFY_SITE_ID / NETLIFY_TOKEN fehlt');
	return getBlobStore({ name: 'rabatt_codes', siteID, token, consistency: 'strong' });
}

/**
 * Current codes. `settingsData` = Prismic settings (main language) for the transition.
 * Store not reachable → error (checkout/booking must not silently ignore a code).
 */
export async function loadDiscountCodes(
	settingsData?: Record<string, unknown> | null
): Promise<DiscountCodes> {
	const stored = (await getStore().get(KEY, { type: 'json' })) as StoredCodes | null;
	if (stored) return { codes: stored.codes ?? [], source: 'admin', updatedAt: stored.updatedAt };
	const legacy = discountCodesFrom(settingsData);
	return { codes: legacy, source: legacy.length ? 'prismic' : null, updatedAt: null };
}

/** Save the whole list (already checked with normalizeDiscountCodes) */
export async function saveDiscountCodes(codes: DiscountCode[]): Promise<void> {
	const value: StoredCodes = { codes, updatedAt: new Date().toISOString() };
	await getStore().setJSON(KEY, value);
}
