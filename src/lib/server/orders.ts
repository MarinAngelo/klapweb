/**
 * Order intake (/admin/bestellungen): every shop order (cart, buy button; «gegen Rechnung» and
 * «bar») is stored in the blob store `bestellungen` by /api/invoice.
 *
 * Invoice:
 * - setting «Rechnung erst bei erledigter Bestellung» off: created at checkout (invoiceId set)
 * - on: created when the order is set to «Erledigt» (completeOrder), «gegen Rechnung» mailed to
 *   the customer, «bar» stored as open receipt without mail
 * Once «Erledigt» with invoice, the order can only become «Storniert» (the open invoice is cancelled too).
 * Event tickets and appointment bookings have their own admin areas.
 */
import { getStore } from '@netlify/blobs';
import { env } from '$env/dynamic/private';
import {
	createInvoice,
	loadInvoiceSettings,
	sendInvoiceMail,
	type InvoiceItem,
	type InvoiceRecipient
} from '$lib/server/invoicing';
import { getManualInvoice, updateManualInvoice } from './invoices';
import { checkoutInvoiceMail, type MailTemplate } from './invoiceMails';
import { getTextStyle } from './mailFrom';
import { loadMailTheme } from '$lib/mailLayout.js';
import { createClient } from '$lib/prismicio';

export type OrderStatus = 'neu' | 'in_arbeit' | 'erledigt' | 'storniert';
export const ORDER_STATUSES: OrderStatus[] = ['neu', 'in_arbeit', 'erledigt', 'storniert'];

export interface OrderRecord {
	id: string;
	/** «B-<timestamp>», shown to the customer */
	orderNumber: string;
	date: string;
	status: OrderStatus;
	paymentMethod: 'rechnung' | 'bar';
	recipient: InvoiceRecipient;
	/** Positions incl. discount line, prices resolved on the server */
	items: InvoiceItem[];
	currency: string;
	/** Short label of the order («Paket X + 2 weitere») */
	label: string;
	/** Project name (registered domain at checkout or set in the order intake); on the invoice */
	project?: string;
	/** Ordered refs ("page:<uid>", "leistung:<uid>") — package check (packageCheck.ts) */
	orderRefs: string[];
	/** Invoice once created */
	invoiceId?: string;
	invoiceNumber?: string;
	/** Mail tokens of the order (invoice mail at «Erledigt» uses the same values) */
	tokens?: Record<string, string>;
}

function getOrderStore() {
	const siteID = env.NETLIFY_SITE_ID;
	const token = env.NETLIFY_TOKEN;
	if (!siteID || !token) {
		throw new Error(
			`Netlify Blobs: NETLIFY_SITE_ID=${siteID ? 'gesetzt' : 'fehlt'}, NETLIFY_TOKEN=${token ? 'gesetzt' : 'fehlt'}`
		);
	}
	return getStore({ name: 'bestellungen', siteID, token });
}

export async function saveOrder(record: Omit<OrderRecord, 'id'>): Promise<string> {
	const id = `${Date.now()}_${crypto.randomUUID()}`;
	await getOrderStore().setJSON(id, { id, ...record });
	return id;
}

export async function getOrder(id: string): Promise<OrderRecord | null> {
	return ((await getOrderStore().get(id, { type: 'json' })) as OrderRecord | null) ?? null;
}

async function updateOrder(
	id: string,
	patch: Partial<Omit<OrderRecord, 'id'>>
): Promise<OrderRecord> {
	const existing = await getOrder(id);
	if (!existing) throw new Error('Bestellung nicht gefunden');
	const next = { ...existing, ...patch, id };
	await getOrderStore().setJSON(id, next);
	return next;
}

/** All orders, newest first */
export async function listOrders(): Promise<OrderRecord[]> {
	const store = getOrderStore();
	const { blobs } = await store.list();
	const records = await Promise.all(
		blobs.map((b) => store.get(b.key, { type: 'json' }) as Promise<OrderRecord | null>)
	);
	return records.filter((r): r is OrderRecord => !!r).sort((a, b) => b.date.localeCompare(a.date));
}

/** Number of orders with status «Neu» (dashboard tile); 0 if the store is not reachable */
export async function countNewOrders(): Promise<number> {
	try {
		return (await listOrders()).filter((o) => o.status === 'neu').length;
	} catch {
		return 0;
	}
}

export const orderTotal = (order: OrderRecord) =>
	Math.round(order.items.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0) * 100) / 100;

/**
 * Allowed statuses: «Erledigt» with invoice can only become «Storniert»; «Storniert» with invoice
 * is final (the invoice is cancelled). Otherwise free — also with an invoice created at checkout.
 */
export function allowedStatuses(order: Pick<OrderRecord, 'status' | 'invoiceId'>): OrderStatus[] {
	if (!order.invoiceId) return ORDER_STATUSES;
	if (order.status === 'storniert') return ['storniert'];
	if (order.status === 'erledigt') return ['erledigt', 'storniert'];
	return ORDER_STATUSES;
}

/** Creates (and for «gegen Rechnung» mails) the invoice of an order without invoice */
async function completeOrder(
	order: OrderRecord,
	fetch: typeof globalThis.fetch
): Promise<Partial<OrderRecord>> {
	const settings = await loadInvoiceSettings(fetch);
	const created = await createInvoice({
		source: order.paymentMethod === 'bar' ? 'bar' : 'checkout',
		orderNumber: order.orderNumber,
		orderRefs: order.orderRefs,
		recipient: {
			...order.recipient,
			extraLines: order.project ? [`Projektname: ${order.project}`] : []
		},
		items: order.items,
		currency: order.currency,
		paymentMethod: order.paymentMethod,
		settings,
		fetch
	});
	if (order.paymentMethod === 'rechnung' && order.recipient.email) {
		const template = await loadCheckoutTemplate(fetch);
		const mail = checkoutInvoiceMail({
			invoiceNumber: created.invoiceNumber,
			name: [order.recipient.vorname, order.recipient.nachname].filter(Boolean).join(' '),
			companyName: settings.name,
			style: await getTextStyle(),
			theme: await loadMailTheme(createClient({ fetch })).catch(() => null),
			template,
			tokens: { ...(order.tokens ?? {}), Rechnungsnummer: created.invoiceNumber }
		});
		await sendInvoiceMail({
			id: created.id,
			invoiceNumber: created.invoiceNumber,
			pdf: created.pdf,
			to: order.recipient.email,
			...mail
		});
	}
	return { invoiceId: created.id ?? undefined, invoiceNumber: created.invoiceNumber };
}

/** Settings «Rechnung E-Mail: Betreff/Text» (Online-Handel) */
async function loadCheckoutTemplate(fetch: typeof globalThis.fetch): Promise<MailTemplate> {
	try {
		const d = (await createClient({ fetch }).getSingle('settings')).data as Record<string, unknown>;
		return {
			subject: (d.payment_rechnung_email_subject as string) || null,
			body: Array.isArray(d.payment_rechnung_email_body)
				? (d.payment_rechnung_email_body as Array<{ text?: string }>)
				: null
		};
	} catch {
		return { subject: null, body: null };
	}
}

/**
 * Changes the order status:
 * - «Erledigt» without invoice → invoice is created (and mailed for «gegen Rechnung»)
 * - «Storniert» with invoice → an unpaid invoice is cancelled; a paid one stays (refund by hand)
 * Returns a hint for the admin (i18n key) or null.
 */
export async function setOrderStatus(
	id: string,
	status: OrderStatus,
	fetch: typeof globalThis.fetch
): Promise<string | null> {
	if (!ORDER_STATUSES.includes(status)) throw new Error(`Unbekannter Status: ${status}`);
	const order = await getOrder(id);
	if (!order) throw new Error('Bestellung nicht gefunden');
	if (!allowedStatuses(order).includes(status)) {
		throw new Error('Erledigt mit Rechnung: nur noch «Storniert» möglich');
	}

	let patch: Partial<OrderRecord> = { status };
	let hint: string | null = null;
	if (status === 'erledigt' && !order.invoiceId) {
		patch = { ...patch, ...(await completeOrder(order, fetch)) };
		hint =
			order.paymentMethod === 'bar'
				? 'Quittung erstellt (offen).'
				: 'Rechnung erstellt und an den Kunden gesendet.';
	}
	if (status === 'storniert' && order.invoiceId) {
		const invoice = await getManualInvoice(order.invoiceId).catch(() => null);
		if (invoice?.paymentStatus === 'bezahlt') {
			hint = 'Die Rechnung ist bereits bezahlt: Rückerstattung prüfen.';
		} else if (invoice && invoice.paymentStatus !== 'storniert') {
			await updateManualInvoice(order.invoiceId, { paymentStatus: 'storniert' });
			hint = 'Rechnung storniert.';
		}
	}
	await updateOrder(id, patch);
	return hint;
}

/** Project name of an order — only before the invoice exists (it is printed on the invoice) */
export async function setOrderProject(id: string, project: string): Promise<void> {
	const order = await getOrder(id);
	if (!order) throw new Error('Bestellung nicht gefunden');
	if (order.invoiceId) throw new Error('Rechnung bereits erstellt');
	const value = project.trim().slice(0, 200);
	await updateOrder(id, { project: value || undefined });
}
