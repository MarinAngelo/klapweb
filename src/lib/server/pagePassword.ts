/**
 * Seiten-Passwort (passwortgeschützte Seiten): set in the admin (`/admin/seiten`), stored only as
 * scrypt hash in the blob store `seiten_passwort` (key `current`) — never in Prismic, whose
 * Content API is public (the old field «Seiten-Passwort» `settings.page_password` could be read
 * by anyone).
 *
 * Transition: as long as no password is set in the admin, the Prismic field still applies, so
 * protected pages stay protected after the update. «Inhalte prüfen» reports a filled Prismic
 * field (`page_password_prismic`); setting the password in the admin takes precedence.
 *
 * `signKey` goes into the signature of the access cookie (pageAuth.ts): changing the password
 * invalidates all previous access.
 */
import { env } from '$env/dynamic/private';
import { randomBytes, scrypt, timingSafeEqual, createHmac } from 'node:crypto';
import { promisify } from 'node:util';
import { getBlobStore } from '$lib/server/blobStore';

const scryptAsync = promisify(scrypt) as (
	password: string,
	salt: Buffer,
	keylen: number
) => Promise<Buffer>;

const KEY = 'current';
const KEY_LENGTH = 32;
export const PAGE_PASSWORD_MIN_LENGTH = 8;

type StoredPassword = { hash: string; salt: string; updatedAt: string };

export type PagePassword = {
	/** Protected pages can be unlocked (a password is set) */
	active: boolean;
	/** Where the password comes from: admin (blob store) or the old Prismic field */
	source: 'admin' | 'prismic' | null;
	/** Key for the access cookie signature; changes with the password */
	signKey: string | null;
	updatedAt: string | null;
	verify(input: string): Promise<boolean>;
};

function getStore() {
	const siteID = env.NETLIFY_SITE_ID;
	const token = env.NETLIFY_TOKEN;
	if (!siteID || !token) throw new Error('Netlify Blobs: NETLIFY_SITE_ID / NETLIFY_TOKEN fehlt');
	return getBlobStore({ name: 'seiten_passwort', siteID, token, consistency: 'strong' });
}

// Per instance: the password is read on every protected page view
const CACHE_MS = 30_000;
let cache: { at: number; value: StoredPassword | null } | null = null;

async function readStored(): Promise<StoredPassword | null> {
	if (cache && Date.now() - cache.at < CACHE_MS) return cache.value;
	const value = (await getStore().get(KEY, { type: 'json' })) as StoredPassword | null;
	cache = { at: Date.now(), value };
	return value;
}

function sameText(a: string, b: string): boolean {
	const digest = (v: string) => createHmac('sha256', 'page-login').update(v).digest();
	return timingSafeEqual(digest(a), digest(b));
}

/**
 * Current page password. `settingsData` = Prismic settings (main language) for the transition;
 * blob store not reachable → Prismic field (logged), so protected pages never open up.
 */
export async function loadPagePassword(
	settingsData?: Record<string, unknown> | null
): Promise<PagePassword> {
	let stored: StoredPassword | null = null;
	// Without Blobs access (e.g. build without Netlify env) only the Prismic field applies
	if (env.NETLIFY_SITE_ID && env.NETLIFY_TOKEN) {
		try {
			stored = await readStored();
		} catch (error) {
			console.error('[seiten-passwort] Speicher nicht erreichbar:', error);
		}
	}
	if (stored) {
		return {
			active: true,
			source: 'admin',
			signKey: `admin:${stored.hash}`,
			updatedAt: stored.updatedAt,
			async verify(input) {
				if (!input) return false;
				const hash = await scryptAsync(input, Buffer.from(stored!.salt, 'base64'), KEY_LENGTH);
				return timingSafeEqual(hash, Buffer.from(stored!.hash, 'base64'));
			}
		};
	}
	const legacy = (settingsData?.page_password as string | null | undefined) || null;
	return {
		active: !!legacy,
		source: legacy ? 'prismic' : null,
		signKey: legacy,
		updatedAt: null,
		async verify(input) {
			return !!legacy && !!input && sameText(input, legacy);
		}
	};
}

/** Set or change the password (admin); invalidates all previous access */
export async function savePagePassword(password: string): Promise<void> {
	if (password.length < PAGE_PASSWORD_MIN_LENGTH) throw new Error('too_short');
	const salt = randomBytes(16);
	const hash = await scryptAsync(password, salt, KEY_LENGTH);
	const value: StoredPassword = {
		hash: hash.toString('base64'),
		salt: salt.toString('base64'),
		updatedAt: new Date().toISOString()
	};
	await getStore().setJSON(KEY, value);
	cache = { at: Date.now(), value };
}

/** Remove the admin password (the Prismic field applies again if it is still filled) */
export async function deletePagePassword(): Promise<void> {
	await getStore().delete(KEY);
	cache = { at: Date.now(), value: null };
}
