import { getBlobStore } from '$lib/server/blobStore';
import { env } from '$env/dynamic/private';
import bcrypt from 'bcryptjs';

export interface UserRecord {
	id: string;
	email: string;
	passwordHash: string;
	name: string;
	/** E-mail address proven (password was set via a link sent to it); without it no login */
	verified: boolean;
	createdAt: string;
	/** Sessions started before this time are invalid (missing in older accounts) */
	passwordChangedAt?: string;
}

function getUserStore() {
	const siteID = env.NETLIFY_SITE_ID;
	const token = env.NETLIFY_TOKEN;
	if (!siteID || !token) throw new Error('Netlify Blobs: NETLIFY_SITE_ID oder NETLIFY_TOKEN fehlt');
	// strong: a password change / new account must be readable immediately
	return getBlobStore({ name: 'users', siteID, token, consistency: 'strong' });
}

// Separater Store für kurzlebige Tokens (Registrierung + Passwort-Reset)
// Key = Token-UUID → direkte Lookup ohne store.list()
function getTokenStore() {
	const siteID = env.NETLIFY_SITE_ID;
	const token = env.NETLIFY_TOKEN;
	if (!siteID || !token) throw new Error('Netlify Blobs: NETLIFY_SITE_ID oder NETLIFY_TOKEN fehlt');
	// strong: the link from the mail is often opened within seconds (eventual = up to 60 s stale)
	return getBlobStore({ name: 'user_tokens', siteID, token, consistency: 'strong' });
}

interface TokenRecord {
	/** setup = registration (no account yet), reset = existing account */
	type: 'setup' | 'reset';
	email: string;
	/** Name from the registration (setup only) */
	name?: string;
	expiresAt: string;
}

const HOUR_MS = 60 * 60 * 1000;

function normalizeEmail(email: string): string {
	return email.trim().toLowerCase();
}

async function createToken(record: Omit<TokenRecord, 'expiresAt'>, ttlMs: number): Promise<string> {
	const token = crypto.randomUUID();
	await getTokenStore().setJSON(token, {
		...record,
		expiresAt: new Date(Date.now() + ttlMs).toISOString()
	} satisfies TokenRecord);
	return token;
}

/**
 * Registration: only a token for the mail link (24 h), no account yet. The account is created
 * when the password is set via that link (setPasswordByToken) — so nobody gets an account (and
 * the bookings) of an address whose mailbox they cannot read.
 * Address with a confirmed account → reset link instead (`existing`), same answer in the browser.
 */
export async function startRegistration(
	email: string,
	name: string
): Promise<{ token: string; name: string; existing: boolean }> {
	const key = normalizeEmail(email);
	const user = await getUserByEmail(key);
	if (user?.verified) {
		return {
			token: await createToken({ type: 'reset', email: key }, HOUR_MS),
			name: user.name,
			existing: true
		};
	}
	return {
		token: await createToken({ type: 'setup', email: key, name }, 24 * HOUR_MS),
		name,
		existing: false
	};
}

export async function getUserByEmail(email: string): Promise<UserRecord | null> {
	const store = getUserStore();
	return store.get(normalizeEmail(email), { type: 'json' }) as Promise<UserRecord | null>;
}

export async function verifyPassword(email: string, password: string): Promise<UserRecord | null> {
	const user = await getUserByEmail(email);
	if (!user) return null;
	const valid = await bcrypt.compare(password, user.passwordHash);
	return valid ? user : null;
}

/** Reset link (1 h); also confirms the address of older accounts that never did (setPasswordByToken) */
export async function setResetToken(
	email: string
): Promise<{ token: string; name: string } | null> {
	const user = await getUserByEmail(email);
	if (!user) return null;
	return {
		token: await createToken({ type: 'reset', email: user.email }, HOUR_MS),
		name: user.name
	};
}

/**
 * Sets the password via a mail link (registration or reset). The link proves the mailbox → the
 * account is confirmed; all sessions started before become invalid (isSessionValid).
 */
export async function setPasswordByToken(token: string, newPassword: string): Promise<boolean> {
	const tokenStore = getTokenStore();
	const record = (await tokenStore.get(token, { type: 'json' })) as TokenRecord | null;

	if (!record || (record.type !== 'reset' && record.type !== 'setup')) return false;
	if (new Date(record.expiresAt) < new Date()) {
		await tokenStore.delete(token).catch(() => {});
		return false;
	}

	const store = getUserStore();
	const existing = await getUserByEmail(record.email);
	if (!existing && record.type === 'reset') return false;

	const now = new Date().toISOString();
	const user: UserRecord = {
		id: existing?.id ?? crypto.randomUUID(),
		email: record.email,
		// Unconfirmed older account: its name may come from someone else
		name: (existing?.verified ? existing.name : record.name) ?? existing?.name ?? '',
		createdAt: existing?.createdAt ?? now,
		passwordHash: await bcrypt.hash(newPassword, 12),
		verified: true,
		passwordChangedAt: now
	};
	await store.setJSON(record.email, user);
	await tokenStore.delete(token);
	return true;
}

/** Session gives access: confirmed account, started after the last password change */
export function isSessionValid(
	session: { userId: string; createdAt: string },
	user: Pick<UserRecord, 'id' | 'verified' | 'passwordChangedAt'>
): boolean {
	return (
		user.verified === true &&
		session.userId === user.id &&
		(!user.passwordChangedAt || session.createdAt >= user.passwordChangedAt)
	);
}
