/**
 * Limit of requests per visitor (IP) for public endpoints that send mails or cost money.
 * Counts over all server instances (Netlify Blobs, store `rate_limits`).
 *
 * One entry per request (`<scope>/<hash of the IP>/<time>-<random>`), nothing is ever overwritten:
 * a shared counter would lose parallel requests, because conditional writes are not enforced (see
 * CLAUDE.md). Every request writes its entry first and then reads the list; only the first `max`
 * entries of the window pass. Requests at exactly the same moment may not see each other yet, so
 * a few more can pass (measured: 22 of 45 parallel requests with a limit of 20).
 *
 * The IP is never stored, only an HMAC. IPv6 counts per /64 network. In front of it a counter in
 * memory: stops loops without a store access and stays the only limit if the store is not
 * reachable — an outage must not block orders.
 */
import { dev } from '$app/environment';
import { env } from '$env/dynamic/private';
import { createHmac, randomBytes } from 'node:crypto';
import { getBlobStore } from '$lib/server/blobStore';
import { clientNetwork } from '$lib/server/loginThrottle';

const LIMITS = {
	/** Orders and event tickets (/api/invoice) */
	checkout: { max: 10, windowMs: 10 * 60_000 },
	/** Questions to the chat bot */
	chat: { max: 20, windowMs: 10 * 60_000 },
	/** Form «Personalien Assistenz» */
	assistenz_antrag: { max: 5, windowMs: 60 * 60_000 },
	// Mails to an address nobody has confirmed yet: could be used to flood strangers
	konto_registrierung: { max: 10, windowMs: 60 * 60_000 },
	konto_passwort: { max: 10, windowMs: 60 * 60_000 },
	/** Higher: many people may sign up at an event over the same Wi-Fi */
	newsletter: { max: 20, windowMs: 60 * 60_000 },
	/** Code for known customers in the checkout */
	kunde_code: { max: 10, windowMs: 10 * 60_000 },
	/** Bookings: mail to the visitor and the operator, block slots */
	termin: { max: 10, windowMs: 10 * 60_000 },
	ressource: { max: 10, windowMs: 10 * 60_000 },
	/** Mailed login code of the admin (adminCode.ts): mails per IP and in total, tries per code */
	admin_code: { max: 5, windowMs: 15 * 60_000 },
	admin_code_total: { max: 20, windowMs: 60 * 60_000 },
	admin_code_try: { max: 5, windowMs: 10 * 60_000 },
	/** Contact form (/api/form), mail to the operator */
	formular: { max: 10, windowMs: 10 * 60_000 }
};
export type RateScope = keyof typeof LIMITS;

const STORE_TIMEOUT_MS = 4000;
/** Share of the requests that also remove expired entries of all visitors */
const SWEEP_SHARE = 0.05;
const SWEEP_MAX = 100;

const memory = new Map<string, number[]>();

function memoryLimited(key: string, max: number, windowMs: number, now: number): boolean {
	if (memory.size > 5000) memory.clear();
	const recent = (memory.get(key) ?? []).filter((t) => now - t < windowMs);
	const limited = recent.length >= max;
	if (!limited) recent.push(now);
	memory.set(key, recent);
	return limited;
}

const timeOf = (key: string) => Number(key.slice(key.lastIndexOf('/') + 1).split('-')[0]);

async function storeLimited(
	scope: RateScope,
	id: string,
	max: number,
	windowMs: number,
	now: number
): Promise<boolean> {
	const siteID = env.NETLIFY_SITE_ID;
	const token = env.NETLIFY_TOKEN;
	if (!siteID || !token) throw new Error('NETLIFY_SITE_ID / NETLIFY_TOKEN fehlt');
	// strong: with eventual reads the entries of the other instances would be missing
	const store = getBlobStore({ name: 'rate_limits', siteID, token, consistency: 'strong' });
	const remove = (keys: string[]) => Promise.all(keys.map((key) => store.delete(key)));

	const prefix = `${scope}/${id}/`;
	const own = `${prefix}${now}-${randomBytes(6).toString('hex')}`;
	await store.set(own, '');
	const keys = (await store.list({ prefix })).blobs.map((b) => b.key);
	const isExpired = (key: string) => now - timeOf(key) >= windowMs;
	const earlier = keys.filter((key) => !isExpired(key) && key < own).length;
	const limited = earlier >= max;

	// Refused requests do not count, otherwise the block would never end
	const obsolete = keys.filter(isExpired);
	if (limited) obsolete.push(own);
	else if (Math.random() < SWEEP_SHARE) {
		const all = (await store.list({ prefix: `${scope}/` })).blobs.map((b) => b.key);
		obsolete.push(...all.filter((key) => isExpired(key) && !key.startsWith(prefix)));
	}
	await remove(obsolete.slice(-SWEEP_MAX)).catch(() => {});
	return limited;
}

/** Counts this request; true = too many, answer with 429 */
export async function isRateLimited(scope: RateScope, ip: string): Promise<boolean> {
	// Browser tests (tests/e2e) book far more than a visitor; no mail is sent there
	if (dev && env.MAIL_CAPTURE_DIR) return false;
	const { max, windowMs } = LIMITS[scope];
	const now = Date.now();
	const id = createHmac('sha256', env.ADMIN_SECRET || 'rate-limit')
		.update(`rate-limit:${clientNetwork(ip)}`)
		.digest('hex')
		.slice(0, 32);
	if (memoryLimited(`${scope}/${id}`, max, windowMs, now)) return true;

	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		return await Promise.race([
			storeLimited(scope, id, max, windowMs, now),
			new Promise<never>((_, reject) => {
				timer = setTimeout(() => reject(new Error('Zeitüberschreitung')), STORE_TIMEOUT_MS);
			})
		]);
	} catch (error) {
		console.error('Anfragelimit: Speicher nicht verfügbar, zählt nur pro Instanz:', error);
		return false;
	} finally {
		clearTimeout(timer);
	}
}
