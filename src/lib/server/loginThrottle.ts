/**
 * Protection against password guessing: logins with one shared secret (admin, agency,
 * Seiten-Passwort), the Kundenkonto (account…() functions below) and booking references.
 *
 * Per login (`scope`) and client IP: after MAX_FAILURES[scope] failed attempts within WINDOW_MS the
 * login is locked for this IP. Every further lock doubles (15 min → 30 min → … max. 24 h);
 * a correct password resets the counter. A locked IP gets no password check at all.
 * IPv6 counts per /64 network: one connection owns the whole network and could change its
 * address for every attempt.
 *
 * Store `login_attempts` (Netlify Blobs), key = `<scope>/<hash of the IP>` — the IP (and
 * e-mail address) itself is never stored. No conditional writes (not enforced via siteID+token, see CLAUDE.md): parallel
 * requests may count a little less, which does not matter against guessing.
 * Store not reachable → login stays possible (logged): a Blobs outage must not lock the admin out.
 */
import { getBlobStore } from '$lib/server/blobStore';
import { env } from '$env/dynamic/private';
import { createHash } from 'node:crypto';

export type LoginScope = 'admin' | 'agency' | 'page' | 'account' | 'account_ip' | 'booking_ref';

const MAX_FAILURES: Record<LoginScope, number> = {
	admin: 5,
	agency: 5,
	page: 5,
	/** One account from one IP */
	account: 5,
	/** All accounts from one IP (one password tried on many addresses); higher: shared networks */
	account_ip: 20,
	/** Booking reference (check-in, tasks): higher, guests of one house share the Wi-Fi */
	booking_ref: 10
};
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
	// strong: with eventual reads (up to 60 s stale) a lock would take effect too late
	return getBlobStore({ name: 'login_attempts', siteID, token, consistency: 'strong' });
}

/** IPv4 unchanged (also IPv4-mapped), IPv6 → its /64 network */
export function clientNetwork(ip: string): string {
	const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
	if (mapped) return mapped[1];
	if (!ip.includes(':')) return ip;
	const [head, tail] = ip.toLowerCase().split('%')[0].split('::');
	const left = head ? head.split(':') : [];
	const right = tail ? tail.split(':') : [];
	const groups =
		tail === undefined
			? left
			: [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
	return `${groups
		.slice(0, 4)
		.map((g) => g.replace(/^0+(?=.)/, ''))
		.join(':')}::/64`;
}

const keyOf = (scope: LoginScope, id: string) =>
	`${scope}/${createHash('sha256').update(`login-throttle:${id}`).digest('hex')}`;

async function read(scope: LoginScope, id: string): Promise<AttemptRecord | null> {
	const record = (await getAttemptStore().get(keyOf(scope, id), {
		type: 'json'
	})) as AttemptRecord | null;
	if (!record) return null;
	// Long quiet → forget the history
	return Date.now() - record.lastAt > RESET_MS ? null : record;
}

/** Minutes until the login is possible again, 0 = not locked */
async function lockedMinutes(scope: LoginScope, id: string): Promise<number> {
	try {
		const record = await read(scope, id);
		const rest = (record?.lockedUntil ?? 0) - Date.now();
		return rest > 0 ? Math.ceil(rest / 60_000) : 0;
	} catch (error) {
		console.error('Login-Schutz nicht verfügbar:', error);
		return 0;
	}
}

/** Count a wrong password; locks after MAX_FAILURES within WINDOW_MS */
async function countFailure(scope: LoginScope, id: string): Promise<void> {
	try {
		const now = Date.now();
		const previous = await read(scope, id);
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
		if (record.failures >= MAX_FAILURES[scope]) {
			record.lockedUntil = now + Math.min(LOCK_MS * 2 ** record.locks, MAX_LOCK_MS);
			record.locks += 1;
			record.failures = 0;
			record.firstAt = now;
			console.warn(`Login-Schutz: ${scope}-Anmeldung für eine IP gesperrt (${record.locks}. Mal)`);
		}
		await getAttemptStore().setJSON(keyOf(scope, id), record);
	} catch (error) {
		console.error('Login-Schutz nicht verfügbar:', error);
	}
}

/** Correct password → forget the failed attempts */
async function forget(scope: LoginScope, id: string): Promise<void> {
	try {
		await getAttemptStore().delete(keyOf(scope, id));
	} catch (error) {
		console.error('Login-Schutz nicht verfügbar:', error);
	}
}

// ── Logins with one shared password: per IP ───────────────────────────────────

type SharedScope = 'admin' | 'agency' | 'page';

export const loginLockedMinutes = (scope: SharedScope, ip: string) =>
	lockedMinutes(scope, clientNetwork(ip));
export const loginFailed = (scope: SharedScope, ip: string) =>
	countFailure(scope, clientNetwork(ip));
export const loginSucceeded = (scope: SharedScope, ip: string) => forget(scope, clientNetwork(ip));

// ── Kundenkonto ───────────────────────────────────────────────────────────────
// Per e-mail address + IP, so a stranger cannot lock a customer out from elsewhere, plus per IP
// over all addresses. A successful login resets only the first one: otherwise a guesser could
// reset the IP counter with an account of their own.

const accountId = (ip: string, email: string) => `${clientNetwork(ip)} ${email}`;

export async function accountLockedMinutes(ip: string, email: string): Promise<number> {
	return Math.max(
		...(await Promise.all([
			lockedMinutes('account', accountId(ip, email)),
			lockedMinutes('account_ip', clientNetwork(ip))
		]))
	);
}

export async function accountLoginFailed(ip: string, email: string): Promise<void> {
	await Promise.all([
		countFailure('account', accountId(ip, email)),
		countFailure('account_ip', clientNetwork(ip))
	]);
}

export async function accountLoginSucceeded(ip: string, email: string): Promise<void> {
	await forget('account', accountId(ip, email));
}

// ── Booking reference (buchungsReferenz.ts) ───────────────────────────────────

export const referenceLockedMinutes = (ip: string) =>
	lockedMinutes('booking_ref', clientNetwork(ip));
export const referenceFailed = (ip: string) => countFailure('booking_ref', clientNetwork(ip));

/** Message key for a locked login (translations.ts) */
export const LOCKED_MESSAGE = 'Zu viele Fehlversuche. Die Anmeldung ist vorübergehend gesperrt.';
