/**
 * Protection against password guessing for logins with one shared secret (admin, agency,
 * Seiten-Passwort).
 *
 * Per login (`scope`) and client IP: after MAX_FAILURES failed attempts within WINDOW_MS the
 * login is locked for this IP. Every further lock doubles (15 min → 30 min → … max. 24 h);
 * a correct password resets the counter. A locked IP gets no password check at all.
 *
 * Store `login_attempts` (Netlify Blobs), key = `<scope>/<hash of the IP>` — the IP itself is
 * never stored. No conditional writes (not enforced via siteID+token, see CLAUDE.md): parallel
 * requests may count a little less, which does not matter against guessing.
 * Store not reachable → login stays possible (logged): a Blobs outage must not lock the admin out.
 */
import { getBlobStore } from '$lib/server/blobStore';
import { env } from '$env/dynamic/private';
import { createHash } from 'node:crypto';

export type LoginScope = 'admin' | 'agency' | 'page';

const MAX_FAILURES = 5;
const WINDOW_MS = 15 * 60_000;
const LOCK_MS = 15 * 60_000;
const MAX_LOCK_MS = 24 * 60 * 60_000;
/** Quiet for this long → lock level starts again at 15 min */
const RESET_MS = 24 * 60 * 60_000;

type AttemptRecord = {
	/** Failed attempts in the current window */
	failures: number;
	firstAt: number;
	lastAt: number;
	lockedUntil: number;
	/** Locks so far (doubles the next lock) */
	locks: number;
};

function getAttemptStore() {
	const siteID = env.NETLIFY_SITE_ID;
	const token = env.NETLIFY_TOKEN;
	if (!siteID || !token) throw new Error('Netlify Blobs: NETLIFY_SITE_ID / NETLIFY_TOKEN fehlt');
	return getBlobStore({ name: 'login_attempts', siteID, token });
}

const keyOf = (scope: LoginScope, ip: string) =>
	`${scope}/${createHash('sha256').update(`login-throttle:${ip}`).digest('hex')}`;

async function read(scope: LoginScope, ip: string): Promise<AttemptRecord | null> {
	const record = (await getAttemptStore().get(keyOf(scope, ip), {
		type: 'json'
	})) as AttemptRecord | null;
	if (!record) return null;
	// Long quiet → forget the history
	return Date.now() - record.lastAt > RESET_MS ? null : record;
}

/** Minutes until the login is possible again for this IP, 0 = not locked */
export async function loginLockedMinutes(scope: LoginScope, ip: string): Promise<number> {
	try {
		const record = await read(scope, ip);
		const rest = (record?.lockedUntil ?? 0) - Date.now();
		return rest > 0 ? Math.ceil(rest / 60_000) : 0;
	} catch (error) {
		console.error('Login-Schutz nicht verfügbar:', error);
		return 0;
	}
}

/** Count a wrong password; locks the IP after MAX_FAILURES within WINDOW_MS */
export async function loginFailed(scope: LoginScope, ip: string): Promise<void> {
	try {
		const now = Date.now();
		const previous = await read(scope, ip);
		const record: AttemptRecord =
			previous && now - previous.firstAt <= WINDOW_MS
				? { ...previous, failures: previous.failures + 1, lastAt: now }
				: {
						failures: 1,
						firstAt: now,
						lastAt: now,
						lockedUntil: previous?.lockedUntil ?? 0,
						locks: previous?.locks ?? 0
					};
		if (record.failures >= MAX_FAILURES) {
			record.lockedUntil = now + Math.min(LOCK_MS * 2 ** record.locks, MAX_LOCK_MS);
			record.locks += 1;
			record.failures = 0;
			record.firstAt = now;
			console.warn(`Login-Schutz: ${scope}-Anmeldung für eine IP gesperrt (${record.locks}. Mal)`);
		}
		await getAttemptStore().setJSON(keyOf(scope, ip), record);
	} catch (error) {
		console.error('Login-Schutz nicht verfügbar:', error);
	}
}

/** Correct password → forget the failed attempts of this IP */
export async function loginSucceeded(scope: LoginScope, ip: string): Promise<void> {
	try {
		await getAttemptStore().delete(keyOf(scope, ip));
	} catch (error) {
		console.error('Login-Schutz nicht verfügbar:', error);
	}
}

/** Message key for a locked login (translations.ts) */
export const LOCKED_MESSAGE = 'Zu viele Fehlversuche. Die Anmeldung ist vorübergehend gesperrt.';
