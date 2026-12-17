/**
 * Checkout «Bekannte Kunden»: step 1 asks only for the e-mail address. If a customer (store
 * `kunden`) or an earlier order (store `bestellungen`) exists, a 6-digit code is mailed; with the
 * code the stored data fills the form (/api/checkout/kunde-daten). Without proof of the mailbox
 * no data is ever shown (DSG) — and the answer is always neutral, so nobody learns who is a
 * customer.
 *
 * Store `checkout_codes`: key = SHA-256 of the e-mail, { hash, expires, attempts, sentAt }.
 */
import { getBlobStore } from '$lib/server/blobStore';
import { env } from '$env/dynamic/private';
import { createHash, randomInt } from 'node:crypto';
import { listCustomers } from './customers';
import { listOrders } from './orders';

const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;
/** No new code within this time (protects the mailbox from flooding) */
const RESEND_SECONDS = 60;

export type KnownCustomerData = Partial<
	Record<
		'vorname' | 'nachname' | 'firma' | 'email' | 'adresse' | 'plz' | 'ort' | 'land' | 'tel',
		string
	>
>;

type CodeRecord = { hash: string; expires: number; attempts: number; sentAt: number };

function getCodeStore() {
	const siteID = env.NETLIFY_SITE_ID;
	const token = env.NETLIFY_TOKEN;
	if (!siteID || !token) throw new Error('Netlify Blobs: NETLIFY_SITE_ID / NETLIFY_TOKEN fehlt');
	return getBlobStore({ name: 'checkout_codes', siteID, token });
}

const normalize = (email: string) => email.trim().toLowerCase();
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const keyOf = (email: string) => sha256(normalize(email));
const codeHash = (email: string, code: string) => sha256(`${normalize(email)}:${code}`);

/** Stored data of a known customer: latest order (incl. phone) over the customer record */
export async function findKnownCustomer(email: string): Promise<KnownCustomerData | null> {
	const mail = normalize(email);
	if (!mail) return null;
	const [customers, orders] = await Promise.all([
		listCustomers().catch(() => []),
		listOrders().catch(() => [])
	]);
	const customer = customers.find((c) => c.email?.toLowerCase() === mail);
	const order = orders.find((o) => o.recipient.email?.toLowerCase() === mail); // newest first
	if (!customer && !order) return null;

	const pick = (key: keyof KnownCustomerData): string | undefined =>
		((order?.recipient as Record<string, unknown> | undefined)?.[key] as string | undefined) ||
		((customer as Record<string, unknown> | undefined)?.[key] as string | undefined) ||
		undefined;
	const data: KnownCustomerData = {};
	for (const key of [
		'vorname',
		'nachname',
		'firma',
		'adresse',
		'plz',
		'ort',
		'land',
		'tel'
	] as const) {
		const value = pick(key);
		if (value) data[key] = value;
	}
	data.email = email.trim();
	return data;
}

/**
 * Creates a code for a known customer. Returns the code (to be mailed) or null
 * (unknown address, or a code was sent less than a minute ago).
 */
export async function createCheckoutCode(email: string): Promise<string | null> {
	if (!(await findKnownCustomer(email))) return null;
	const store = getCodeStore();
	const key = keyOf(email);
	const existing = (await store.get(key, { type: 'json' }).catch(() => null)) as CodeRecord | null;
	if (existing && Date.now() - existing.sentAt < RESEND_SECONDS * 1000) return null;

	const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
	await store.setJSON(key, {
		hash: codeHash(email, code),
		expires: Date.now() + CODE_MINUTES * 60_000,
		attempts: 0,
		sentAt: Date.now()
	} satisfies CodeRecord);
	return code;
}

/** Checks the code (max. 5 attempts, 10 minutes); on success the code is used up */
export async function verifyCheckoutCode(
	email: string,
	code: string
): Promise<KnownCustomerData | null> {
	const store = getCodeStore();
	const key = keyOf(email);
	const record = (await store.get(key, { type: 'json' }).catch(() => null)) as CodeRecord | null;
	if (!record || record.expires < Date.now() || record.attempts >= MAX_ATTEMPTS) return null;

	if (record.hash !== codeHash(email, code.trim())) {
		await store.setJSON(key, { ...record, attempts: record.attempts + 1 });
		return null;
	}
	await store.delete(key);
	return findKnownCustomer(email);
}

export const CHECKOUT_CODE_MINUTES = CODE_MINUTES;
