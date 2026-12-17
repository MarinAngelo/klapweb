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
import { getBlobStore } from '$lib/server/blobStore';
import { env } from '$env/dynamic/private';
import {
	createInvoice,
	documentFromRecord,
	loadInvoiceSettings,
	renderInvoicePdf,
	sendInvoiceMail,
	type InvoiceItem,
	type InvoiceRecipient
} from '$lib/server/invoicing';
import { getManualInvoice, updateManualInvoice } from './invoices';
import {
	checkoutInvoiceMail,
	completionMail,
	completionMailDraft,
	type MailTemplate
} from './invoiceMails';
import { listCustomers, updateCustomer, type CustomerRecord } from './customers';
import { listPackagePages, type PackagePage } from './packageCheck';
import { textStyleFrom } from '$lib/addressForm';
import { invoiceSettingsFrom } from './invoicing/settings';
import { getMailFrom, getTextStyle } from './mailFrom';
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
	/** When the customer mail at «Erledigt» was sent (also resends), ISO times */
	mailsSent?: string[];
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
	return getBlobStore({ name: 'bestellungen', siteID, token });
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

/** Completion mail edited in the order intake (first package order) */
export type CompletionInput = {
	subject: string;
	text: string;
	cmsUrl: string;
	cmsUsername: string;
	/** Only for this mail — never stored */
	cmsPassword: string;
};

/**
 * Creates the invoice of an order without invoice. Mail: the edited completion mail if given
 * (invoice attached for «gegen Rechnung»), else the standard invoice mail («gegen Rechnung» only).
 */
async function completeOrder(
	order: OrderRecord,
	fetch: typeof globalThis.fetch,
	completion?: CompletionInput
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
	if (completion && order.recipient.email) {
		await sendCompletionMail(order, completion, fetch, {
			invoiceNumber: created.invoiceNumber,
			id: created.id,
			pdf: order.paymentMethod === 'rechnung' ? created.pdf : null
		});
	} else if (order.paymentMethod === 'rechnung' && order.recipient.email) {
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

/** Tokens of the completion mail (placeholders left in the draft) */
const completionTokens = (order: OrderRecord, c: CompletionInput, invoiceNumber: string) => ({
	...(order.tokens ?? {}),
	Rechnungsnummer: invoiceNumber,
	'CMS-URL': c.cmsUrl,
	'CMS-Benutzername': c.cmsUsername,
	'CMS-Passwort': c.cmsPassword
});

/** Sends the edited completion mail (with the invoice PDF if given) */
async function sendCompletionMail(
	order: OrderRecord,
	c: CompletionInput,
	fetch: typeof globalThis.fetch,
	invoice: { invoiceNumber: string; id: string | null; pdf: Uint8Array | null }
): Promise<void> {
	const theme = await loadMailTheme(createClient({ fetch })).catch(() => null);
	const mail = completionMail(
		{ subject: c.subject, text: c.text },
		completionTokens(order, c, invoice.invoiceNumber),
		theme
	);
	const to = order.recipient.email!;
	if (invoice.pdf) {
		await sendInvoiceMail({
			id: invoice.id,
			invoiceNumber: invoice.invoiceNumber,
			pdf: invoice.pdf,
			to,
			...mail
		});
		return;
	}
	const resendKey = env.RESEND_API_KEY;
	const from = await getMailFrom();
	if (!resendKey || !from) throw new Error('E-Mail-Konfiguration fehlt');
	const { Resend } = await import('resend');
	const { error } = await new Resend(resendKey).emails.send({ from, to, ...mail });
	if (error) throw new Error(`Abschluss-Mail fehlgeschlagen: ${JSON.stringify(error)}`);
}

const hasPackageRef = (refs: string[] | undefined, packages: PackagePage[]) =>
	!!refs?.some((ref) => ref.startsWith('page:') && packages.some((p) => `page:${p.uid}` === ref));

/**
 * First package order of a customer → completion mail is edited in the order intake
 * (CMS access). Not when an earlier, not cancelled order of this e-mail had a package or the
 * customer is marked «Hat ein Paket».
 */
export function isFirstPackageOrder(
	order: OrderRecord,
	all: OrderRecord[],
	packages: PackagePage[],
	customers: CustomerRecord[]
): boolean {
	if (!hasPackageRef(order.orderRefs, packages)) return false;
	const mail = order.recipient.email?.toLowerCase();
	if (!mail) return false;
	if (customers.some((c) => c.email?.toLowerCase() === mail && c.hasPackage === true)) return false;
	return !all.some(
		(o) =>
			o.id !== order.id &&
			o.date < order.date &&
			o.status !== 'storniert' &&
			o.recipient.email?.toLowerCase() === mail &&
			hasPackageRef(o.orderRefs, packages)
	);
}

/** Context for isFirstPackageOrder (one load per page) */
export async function loadFirstOrderContext(fetch: typeof globalThis.fetch) {
	const [all, packages, customers] = await Promise.all([
		listOrders(),
		listPackagePages(createClient({ fetch }) as never).catch(() => []),
		listCustomers().catch(() => [])
	]);
	return { all, packages, customers };
}

/** Draft of the completion mail + CMS access stored with the customer */
export async function loadCompletionDraft(id: string, fetch: typeof globalThis.fetch) {
	const order = await getOrder(id);
	if (!order) throw new Error('Bestellung nicht gefunden');
	const client = createClient({ fetch });
	const [settingsDoc, customers] = await Promise.all([
		client.getSingle('settings').catch(() => null),
		listCustomers().catch(() => [])
	]);
	const d = (settingsDoc?.data ?? {}) as Record<string, unknown>;
	const customer = customers.find(
		(c) => c.email?.toLowerCase() === order.recipient.email?.toLowerCase()
	);
	// Resend after «Erledigt»: the existing invoice is attached («gegen Rechnung»)
	const resend = order.status === 'erledigt';
	const withInvoice =
		order.paymentMethod === 'rechnung' && (resend ? !!order.invoiceId : !order.invoiceId);
	const ctx = await loadFirstOrderContext(fetch);
	const firstPackage = isFirstPackageOrder(order, ctx.all, ctx.packages, ctx.customers);
	const name = [order.recipient.vorname, order.recipient.nachname].filter(Boolean).join(' ');
	const companyName = invoiceSettingsFrom(d).name;
	const style = textStyleFrom(d);
	const draft = firstPackage
		? completionMailDraft({
				name,
				companyName,
				style,
				template: {
					subject: (d.completion_email_subject as string) || null,
					body: Array.isArray(d.completion_email_body)
						? (d.completion_email_body as Array<{ text?: string }>)
						: null
				},
				tokens: order.tokens ?? {},
				withInvoice
			})
		: (({ subject, text }) => ({ subject, text }))(
				checkoutInvoiceMail({
					invoiceNumber: '{{Rechnungsnummer}}',
					name,
					companyName,
					style,
					template: {
						subject: (d.payment_rechnung_email_subject as string) || null,
						body: Array.isArray(d.payment_rechnung_email_body)
							? (d.payment_rechnung_email_body as Array<{ text?: string }>)
							: null
					},
					tokens: Object.fromEntries(
						Object.entries(order.tokens ?? {}).filter(([k]) => k !== 'Rechnungsnummer')
					)
				})
			);
	return {
		...draft,
		resend,
		withInvoice,
		cms: firstPackage,
		to: order.recipient.email ?? '',
		cmsUrl: customer?.cmsUrl ?? '',
		cmsUsername: customer?.cmsUsername ?? order.recipient.email ?? ''
	};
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
	fetch: typeof globalThis.fetch,
	completion?: CompletionInput
): Promise<string | null> {
	if (!ORDER_STATUSES.includes(status)) throw new Error(`Unbekannter Status: ${status}`);
	const order = await getOrder(id);
	if (!order) throw new Error('Bestellung nicht gefunden');
	if (!allowedStatuses(order).includes(status)) {
		throw new Error('Erledigt mit Rechnung: nur noch «Storniert» möglich');
	}

	let patch: Partial<OrderRecord> = { status };
	let hint: string | null = null;
	if (status === 'erledigt' && order.status !== 'erledigt') {
		// First package order: only with the edited completion mail (CMS access)
		if (!completion) {
			const ctx = await loadFirstOrderContext(fetch);
			if (isFirstPackageOrder(order, ctx.all, ctx.packages, ctx.customers)) {
				throw new Error('completion_required');
			}
		}
		if (completion) {
			await rememberCmsAccess(order, completion);
			patch = { ...patch, mailsSent: [...(order.mailsSent ?? []), new Date().toISOString()] };
		}
		if (!order.invoiceId) {
			patch = { ...patch, ...(await completeOrder(order, fetch, completion)) };
			hint = completion
				? order.paymentMethod === 'bar'
					? 'Quittung erstellt (offen) und Abschluss-Mail gesendet.'
					: 'Rechnung erstellt und mit der Abschluss-Mail gesendet.'
				: order.paymentMethod === 'bar'
					? 'Quittung erstellt (offen).'
					: 'Rechnung erstellt und an den Kunden gesendet.';
		} else if (completion && order.recipient.email) {
			// Invoice was sent at checkout: completion mail without attachment
			await sendCompletionMail(order, completion, fetch, {
				invoiceNumber: order.invoiceNumber ?? '',
				id: null,
				pdf: null
			});
			hint = 'Abschluss-Mail gesendet.';
		}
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

/** CMS URL and user name go to the customer record (password never) */
async function rememberCmsAccess(order: OrderRecord, c: CompletionInput): Promise<void> {
	const mail = order.recipient.email?.toLowerCase();
	if (!mail) return;
	const customer = (await listCustomers().catch(() => [])).find(
		(x) => x.email?.toLowerCase() === mail
	);
	if (!customer) return;
	await updateCustomer(customer.id, {
		cmsUrl: c.cmsUrl.trim() || undefined,
		cmsUsername: c.cmsUsername.trim() || undefined
	}).catch((e) => console.error('CMS-Zugang beim Kunden speichern fehlgeschlagen:', e));
}

/**
 * Sends the customer mail of a completed order again (edited draft). «Gegen Rechnung»: the
 * existing invoice is attached, no new invoice is created.
 */
export async function resendOrderMail(
	id: string,
	input: CompletionInput,
	fetch: typeof globalThis.fetch
): Promise<void> {
	const order = await getOrder(id);
	if (!order) throw new Error('Bestellung nicht gefunden');
	if (order.status !== 'erledigt') throw new Error('Nur erledigte Bestellungen');
	if (!order.recipient.email) throw new Error('Keine E-Mail-Adresse');

	let pdf: Uint8Array | null = null;
	if (order.paymentMethod === 'rechnung' && order.invoiceId) {
		const record = await getManualInvoice(order.invoiceId);
		if (record) {
			pdf = await renderInvoicePdf(documentFromRecord(record), await loadInvoiceSettings(fetch));
		}
	}
	await rememberCmsAccess(order, input);
	await sendCompletionMail(order, input, fetch, {
		invoiceNumber: order.invoiceNumber ?? '',
		id: order.invoiceId ?? null,
		pdf
	});
	await updateOrder(id, { mailsSent: [...(order.mailsSent ?? []), new Date().toISOString()] });
}
