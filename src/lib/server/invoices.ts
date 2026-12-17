/**
 * Manual invoice storage via Netlify Blobs.
 *
 * Each manual invoice creates one blob (key = `${Date.now()}_${uuid}`).
 * Never store all invoices in a single blob — race conditions on concurrent writes.
 *
 * Required Netlify environment variables:
 *   NETLIFY_SITE_ID  — Site Settings → General → Site ID
 *   NETLIFY_TOKEN    — User Settings → Applications → Personal access tokens (expiry: never)
 *
 * Admin view: /admin/rechnungen (Login unter /admin)
 *
 * Create invoices only via src/lib/server/invoicing (createInvoice: PDF incl. QR bill + storage);
 * this file is the storage layer.
 */
import { getBlobStore } from '$lib/server/blobStore';
import { env } from '$env/dynamic/private';

export interface InvoiceLineItem {
	description: string;
	quantity: number;
	/** Negative = discount line */
	unitPrice: number;
	/** «Einmalig» / «Jährlich» / «Monatlich» (separate totals without VAT) */
	billingType?: string | null;
}

/** Feature that issued the invoice; missing = older invoice (checkout or admin) */
export type InvoiceSource =
	| 'checkout'
	| 'admin'
	| 'terminbuchung'
	| 'event'
	| 'bar'
	| 'wiederkehrend';

/** Recurring invoice (template): a copy is created and mailed on nextDate (src/lib/server/recurringInvoices.ts) */
export interface InvoiceRecurrence {
	interval: 'jaehrlich';
	/** YYYY-MM-DD (Swiss time) */
	nextDate: string;
	active: boolean;
}

export interface ManualInvoiceRecord {
	id: string;
	invoiceNumber: string;
	date: string;
	status: 'gespeichert' | 'gesendet';
	/** 'storniert' = no longer payable (e.g. booking cancelled) */
	/** 'gemahnt' = still unpaid, at least one reminder sent (dunning) */
	paymentStatus: 'offen' | 'gemahnt' | 'bezahlt' | 'storniert';
	paymentMethod?: 'rechnung' | 'bar';
	source?: InvoiceSource;
	/** Id in the source feature, e.g. booking terminId */
	relatedId?: string;
	/** Shop order of this invoice (order intake, «B-…»): shown on the PDF and in the list */
	orderNumber?: string;
	/** Checkout: ordered items as cart refs ("page:<uid>", "leistung:<uid>"), see packageCheck.ts */
	orderRefs?: string[];
	/** Payment reference of the QR bill (RF… or 27-digit QR reference) */
	reference?: string;
	// Billing address / contact
	vorname: string;
	nachname: string;
	firma?: string;
	email?: string;
	adresse?: string;
	plz?: string;
	ort?: string;
	land?: string;
	/** Additional lines below the address (e.g. «Projektname: …»), so the PDF can be rebuilt */
	extraLines?: string[];
	// Line items
	items: InvoiceLineItem[];
	// Optional notes
	notes?: string;
	// Delivery metadata
	emailSentAt?: string | null;
	currency?: string;
	recurrence?: InvoiceRecurrence;
	/** Total incl. VAT at creation (older records: recalculated, see buchhaltung.ts) */
	total?: number;
	/** Reminders sent (src/lib/server/dunning.ts): level 1/2, when, new due date (YYYY-MM-DD), mailed */
	dunning?: { level: number; at: string; dueDate: string; sent: boolean }[];
	/** Operator notified that the invoice is still unpaid after the last reminder */
	dunningDone?: boolean;
	/** When the invoice was paid (set when paymentStatus becomes 'bezahlt'); income date in «Buchhaltung» */
	paidAt?: string;
}

function getInvoiceStore() {
	const siteID = env.NETLIFY_SITE_ID;
	const token = env.NETLIFY_TOKEN;
	if (!siteID || !token) {
		throw new Error(
			`Netlify Blobs: NETLIFY_SITE_ID=${siteID ? 'gesetzt' : 'fehlt'}, NETLIFY_TOKEN=${token ? 'gesetzt' : 'fehlt'}`
		);
	}
	return getBlobStore({ name: 'manuelle_rechnungen', siteID, token });
}

export async function saveManualInvoice(record: Omit<ManualInvoiceRecord, 'id'>): Promise<string> {
	const store = getInvoiceStore();
	const id = `${Date.now()}_${crypto.randomUUID()}`;
	await store.setJSON(id, { id, ...record });
	return id;
}

export async function deleteManualInvoice(id: string): Promise<void> {
	const store = getInvoiceStore();
	await store.delete(id);
}

export async function listManualInvoices(): Promise<ManualInvoiceRecord[]> {
	const store = getInvoiceStore();
	const { blobs } = await store.list();
	const records = await Promise.all(
		blobs.map((b) => store.get(b.key, { type: 'json' }) as Promise<ManualInvoiceRecord>)
	);
	return records
		.filter(Boolean)
		.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

export async function getManualInvoice(id: string): Promise<ManualInvoiceRecord | null> {
	const store = getInvoiceStore();
	return (await store.get(id, { type: 'json' })) as ManualInvoiceRecord | null;
}

export async function updateManualInvoice(
	id: string,
	record: Partial<Omit<ManualInvoiceRecord, 'id'>>
): Promise<void> {
	const store = getInvoiceStore();
	const existing = await getManualInvoice(id);
	if (!existing) throw new Error('Rechnung nicht gefunden');
	const next = { ...existing, ...record };
	// Payment date for «Buchhaltung»: set when it becomes paid, removed when it is no longer paid
	if (next.paymentStatus === 'bezahlt' && !next.paidAt) next.paidAt = new Date().toISOString();
	if (next.paymentStatus !== 'bezahlt') delete next.paidAt;
	await store.setJSON(id, next);
}
