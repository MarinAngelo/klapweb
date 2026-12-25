import type { RequestHandler } from '@sveltejs/kit';
import { checkDiscountCode, type DiscountCode } from '$lib/server/discountCodes';
import { loadDiscountCodes } from '$lib/server/discountCodeStore';
import { createClient } from '$lib/prismicio';
import { calcDisplayPrice } from '$lib/pricing';
import { fetchExchangeRates } from '$lib/utils/exchangeRates.server';
import { env } from '$env/dynamic/private';
import { FEATURE_ECOMMERCE, FEATURE_GLOBAL_EVENTS } from '$lib/server/features';
import { checkoutRateLimited, cleanCheckoutFields, cleanLang } from '$lib/server/checkoutRequest';
import { eventTicketPrice, readEventCheckout, type EventCheckout } from '$lib/server/eventCheckout';
import { isPrismicNotFound } from '$lib/server/prismicErrors';
import { listCustomers, saveCustomer, updateCustomer } from '$lib/server/customers';
import { updateManualInvoice } from '$lib/server/invoices';
import {
	createInvoice,
	invoiceAttachment,
	invoiceSettingsFrom,
	type InvoiceItem,
	type InvoiceSettings
} from '$lib/server/invoicing';
import { saveEventRegistration } from '$lib/server/eventRegistrations';
import { parseCartSpec } from '$lib/utils/cartSpec';
import { checkPackageRequirement } from '$lib/server/packageCheck';
import { DOMAIN_FIELDS, normalizeDomain } from '$lib/utils/domain';
import { resolveCartLines, cartLabel } from '$lib/server/cartLines';
import { getMailFrom, getNotifyTo, getTextStyle } from '$lib/server/mailFrom';
import { loadMailTheme } from '$lib/mailLayout.js';
import {
	barRegistrationBusinessMail,
	barRegistrationMail,
	checkoutBusinessMail,
	checkoutInvoiceMail,
	orderBusinessMail,
	orderConfirmationMail
} from '$lib/server/invoiceMails';
import { saveOrder } from '$lib/server/orders';

/**
 * Public endpoint that sends mails: titles, prices and the operator's address always come from
 * Prismic, never from the request (checkoutRequest.ts, eventCheckout.ts).
 */
interface InvoiceRequest {
	data: Record<string, string>;
	labels: Record<string, string>;
	/** UID of the product page or, with isEventCheckout, of the event */
	serviceKey: string;
	selectedCurrency?: string;
	discountCode?: string;
	isEventCheckout?: boolean;
	/** Chosen ticket price (base currency), only for events with a price range */
	eventPrice?: number | null;
	/** Cart checkout: "leistung:<uid>,page:<uid>" — prices are resolved here */
	cart?: string;
	lang?: string;
	/** Default «gegen Rechnung» */
	paymentMethod?: 'rechnung' | 'bar';
}

interface EmailTemplate {
	subject: string | null;
	body: Array<{ text?: string }> | null;
}

interface CompanyInfo extends InvoiceSettings {
	globalDepositPct: number | null;
	/** Loaded only when a code is entered (admin «Rabatt-Codes», transition: Prismic field) */
	discountCodes: () => Promise<DiscountCode[]>;
	emailTemplates: {
		rechnung: EmailTemplate;
		bar: EmailTemplate;
		/** «Bestellbestätigung E-Mail» (invoice only at «Erledigt») */
		order: EmailTemplate;
	};
	/** «Rechnung erst bei erledigter Bestellung» (Online-Handel) */
	invoiceAfterCompletion: boolean;
}

async function fetchCompanyInfo(fetch: typeof globalThis.fetch): Promise<CompanyInfo> {
	let d: Record<string, unknown> = {};
	try {
		const settings = await createClient({ fetch }).getSingle('settings');
		d = settings.data as Record<string, unknown>;
	} catch {
		// Without settings: empty issuer, defaults
	}
	const template = (subject: unknown, body: unknown): EmailTemplate => ({
		subject: (subject as string) || null,
		body: Array.isArray(body) ? (body as Array<{ text?: string }>) : null
	});
	return {
		// Issuer, bank, VAT, QR bill: shared invoice module
		...invoiceSettingsFrom(d),
		globalDepositPct: (d.global_deposit_percent as number) ?? null,
		discountCodes: () => loadDiscountCodes(d).then((r) => r.codes),
		emailTemplates: {
			rechnung: template(d.payment_rechnung_email_subject, d.payment_rechnung_email_body),
			bar: template(d.payment_bar_email_subject, d.payment_bar_email_body),
			order: template(d.order_confirmation_email_subject, d.order_confirmation_email_body)
		},
		invoiceAfterCompletion: d.invoice_after_completion === true
	};
}

interface AddonInfo {
	label: string;
	price: number | null;
	billingType: string | null;
}

/** Throws if the page does not exist or Prismic is unreachable */
async function fetchProductInfo(
	fetch: typeof globalThis.fetch,
	serviceUid: string,
	globalDepositPct: number | null,
	lang: string | undefined
): Promise<{
	label: string;
	price: number | null;
	billingType: string | null;
	addons: AddonInfo[];
}> {
	// Checkout opened without a product: order without price
	if (!serviceUid) return { label: '', price: null, billingType: null, addons: [] };
	const client = createClient({ fetch });
	const pageDoc = await client.getByUID('page', serviceUid, lang ? { lang } : {});
	const d = pageDoc.data as Record<string, unknown>;
	const titleText = (pageDoc.data.title as Array<{ text: string }> | undefined)?.[0]?.text;
	const basePrice = (d.ecommerce_price_chf as number) ?? null;
	const discountPct = (d.ecommerce_discount_percent as number) ?? null;
	const depositPct = (d.ecommerce_deposit_percent as number) ?? globalDepositPct;
	const billingType = (d.ecommerce_billing_type as string) || null;

	// Resolve addon pages
	const addonRefs =
		(d.ecommerce_addons as Array<{ addon_page?: { uid?: string } }> | undefined) ?? [];
	const addons: AddonInfo[] = (
		await Promise.all(
			addonRefs.map(async (ref) => {
				const uid = ref.addon_page?.uid;
				if (!uid) return null;
				try {
					const addonDoc = await client.getByUID('page', uid, lang ? { lang } : {});
					const ad = addonDoc.data as Record<string, unknown>;
					const addonBase = (ad.ecommerce_price_chf as number) ?? null;
					const addonDiscount = (ad.ecommerce_discount_percent as number) ?? null;
					const addonDeposit = (ad.ecommerce_deposit_percent as number) ?? globalDepositPct;
					return {
						label: (addonDoc.data.title as Array<{ text: string }>)?.[0]?.text ?? uid,
						price: calcDisplayPrice(addonBase, addonDiscount, addonDeposit),
						billingType: (ad.ecommerce_billing_type as string) || null
					} satisfies AddonInfo;
				} catch {
					return null;
				}
			})
		)
	).filter((a): a is AddonInfo => a !== null);

	return {
		label: titleText ?? serviceUid,
		price: calcDisplayPrice(basePrice, discountPct, depositPct),
		billingType,
		addons
	};
}

/** One invoice position; discount codes apply to `discountable` positions only */
interface PdfLine {
	label: string;
	price: number | null;
	billingType: string | null;
	discountable: boolean;
}

const BILLING_TYPE_SUFFIX: Record<string, string> = {
	Einmalig: 'Einmalig',
	Jährlich: 'pro Jahr',
	Monatlich: 'pro Monat'
};

/** "Chat-Bot (Einmalig)", "Hosting (pro Jahr)" */
function lineLabel(line: { label: string; billingType: string | null }): string {
	const suffix = line.billingType ? BILLING_TYPE_SUFFIX[line.billingType] : undefined;
	return suffix ? `${line.label} (${suffix})` : line.label;
}

/** Discount of one position (same rounding as before: whole cents) */
function lineDiscount(line: PdfLine, codeDiscount: { pct: number } | null): number {
	if (!codeDiscount || !line.discountable || line.price === null) return 0;
	return Math.round(line.price * codeDiscount.pct) / 100;
}

/** `error` = i18n key, shown by the order summary */
const fail = (status: number, error: string) =>
	new Response(JSON.stringify({ error }), {
		status,
		headers: { 'Content-Type': 'application/json' }
	});

export const POST: RequestHandler = async ({ request, fetch, getClientAddress }) => {
	const body = (await request.json().catch(() => null)) as InvoiceRequest | null;
	if (!body || typeof body !== 'object') return fail(400, 'Bitte prüfen Sie Ihre Angaben.');

	const { discountCode, eventPrice, cart, paymentMethod } = body;
	const isEventCheckout = body.isEventCheckout === true;
	if (!(isEventCheckout ? FEATURE_GLOBAL_EVENTS : FEATURE_ECOMMERCE)) {
		return fail(404, 'Dieses Angebot ist nicht verfügbar.');
	}
	const fields = cleanCheckoutFields(body.data, body.labels);
	if (!fields.ok) return fail(400, fields.error);
	const { data, labels } = fields;
	const serviceKey = typeof body.serviceKey === 'string' ? body.serviceKey.trim() : '';
	const lang = cleanLang(body.lang);
	if (checkoutRateLimited(getClientAddress())) {
		return fail(429, 'Zu viele Anfragen. Bitte später erneut versuchen.');
	}
	const invoiceNumber = `INV-${Date.now()}`;

	// Firmendaten + Produktdaten laden
	const co = await fetchCompanyInfo(fetch);
	const payment: 'rechnung' | 'bar' = paymentMethod === 'bar' ? 'bar' : 'rechnung';
	const cartRefs = isEventCheckout ? [] : parseCartSpec(cart);
	const isCart = cartRefs.length > 0;

	// «Einzelne Leistungen nur mit Paket»: single services need a package in the cart or an
	// earlier package of this customer (src/lib/server/packageCheck.ts)
	if (isCart) {
		const missing = await checkPackageRequirement({
			client: createClient({ fetch }),
			refs: cartRefs,
			email: data?.['email'],
			lang
		});
		if (missing) {
			return new Response(
				JSON.stringify({
					error: 'Für einzelne Leistungen braucht es ein Paket.',
					code: 'package_required',
					packages: missing
				}),
				{ status: 409 }
			);
		}
	}

	// Positions in the base currency: cart lines, or main product followed by its add-ons
	let baseLines: PdfLine[];
	let orderLabel: string;
	let event: EventCheckout | null = null;
	if (isCart) {
		const cartLines = await resolveCartLines(
			createClient({ fetch }),
			cartRefs,
			lang,
			co.globalDepositPct
		);
		if (cartLines.length === 0) {
			return new Response(JSON.stringify({ error: 'Der Warenkorb ist leer' }), { status: 400 });
		}
		baseLines = cartLines.map((line) => ({
			label: line.label,
			price: line.price,
			billingType: line.billingType,
			discountable: line.kind === 'main'
		}));
		orderLabel = cartLabel(cartLines);
	} else {
		try {
			if (isEventCheckout) {
				if (!serviceKey) return fail(404, 'Dieses Angebot ist nicht verfügbar.');
				const doc = await createClient({ fetch }).getByUID(
					// Custom type only with the feature, not in the generated types
					'event' as any,
					serviceKey,
					lang ? { lang } : {}
				);
				const eventData = doc.data as Record<string, unknown>;
				if (eventData.use_checkout_flow !== true) {
					return fail(404, 'Dieses Angebot ist nicht verfügbar.');
				}
				event = readEventCheckout(serviceKey, eventData);
				const price = eventTicketPrice(event, eventPrice);
				if (price === undefined || !event.paymentMethods[payment]) {
					return fail(400, 'Bitte prüfen Sie Ihre Angaben.');
				}
				baseLines = [
					{ label: event.title, price, billingType: 'Einmalig', discountable: true },
					...(price !== null && event.additionalCost
						? [
								{
									label: event.additionalCostLabel ?? 'Zusatzkosten',
									price: event.additionalCost,
									billingType: 'Einmalig',
									discountable: false
								}
							]
						: [])
				];
				orderLabel = event.title;
			} else {
				const product = await fetchProductInfo(fetch, serviceKey, co.globalDepositPct, lang);
				baseLines = [
					{
						label: product.label,
						price: product.price,
						billingType: product.billingType,
						discountable: true
					},
					...product.addons.map((addon) => ({ ...addon, discountable: false }))
				];
				orderLabel = product.label;
			}
		} catch (e) {
			if (isPrismicNotFound(e)) return fail(404, 'Dieses Angebot ist nicht verfügbar.');
			console.error('[invoice] Angebot konnte nicht geladen werden:', e);
			return fail(503, 'Ein Fehler ist aufgetreten. Bitte versuchen Sie es erneut.');
		}
	}

	// Währungskonvertierung (falls Käufer andere Währung gewählt hat)
	const invoiceCurrency =
		(typeof body.selectedCurrency === 'string' && body.selectedCurrency.trim()) || co.currency;
	let conversionRate: number | null = null;
	if (invoiceCurrency !== co.currency) {
		// Without a rate the base amount would appear in the wrong currency
		if (!/^[A-Z]{3}$/.test(invoiceCurrency)) return fail(400, 'Bitte prüfen Sie Ihre Angaben.');
		const rates = await fetchExchangeRates(co.currency, [invoiceCurrency]);
		conversionRate = rates[invoiceCurrency] ?? null;
		if (conversionRate === null) {
			return fail(503, 'Diese Währung ist zurzeit nicht verfügbar. Bitte wählen Sie eine andere.');
		}
	}
	const lines: PdfLine[] = baseLines.map((line) => ({
		...line,
		price:
			line.price !== null && conversionRate !== null
				? Math.round(line.price * conversionRate * 100) / 100
				: line.price
	}));
	const invoicePrice = lines[0]?.price ?? null;

	// Rabatt-Code validieren (shared check incl. expiry date: discountCodes.ts)
	let codeDiscountInfo: { code: string; pct: number } | null = null;
	if (
		typeof discountCode === 'string' &&
		discountCode.trim() &&
		lines.some((line) => line.discountable && line.price !== null)
	) {
		let codes: DiscountCode[];
		try {
			codes = await co.discountCodes();
		} catch (error) {
			console.error('[invoice] Rabatt-Codes nicht verfügbar:', error);
			return new Response(
				JSON.stringify({ error: 'Der Rabatt-Code konnte nicht geprüft werden.' }),
				{ status: 503 }
			);
		}
		const check = checkDiscountCode(codes, discountCode);
		if (check.ok) codeDiscountInfo = { code: check.code, pct: check.percent };
	}
	// Amount for e-mail tokens / customer list: single product = main price after discount
	// (unchanged), cart and event = total of all positions after discount
	const finalPrice =
		isCart || (event && invoicePrice !== null)
			? Math.round(
					lines.reduce(
						(sum, line) => sum + (line.price ?? 0) - lineDiscount(line, codeDiscountInfo),
						0
					) * 100
				) / 100
			: codeDiscountInfo && invoicePrice !== null
				? Math.round(invoicePrice * (1 - codeDiscountInfo.pct / 100) * 100) / 100
				: invoicePrice;

	// Invoice positions: discount line right after the last discounted position
	const totalDiscount = lines.reduce((sum, line) => sum + lineDiscount(line, codeDiscountInfo), 0);
	const lastDiscountable = lines.reduce(
		(last, line, i) => (line.discountable && line.price !== null ? i : last),
		-1
	);
	const items: InvoiceItem[] = [];
	lines.forEach((line, i) => {
		items.push({
			description: lineLabel(line),
			quantity: 1,
			unitPrice: line.price ?? 0,
			billingType: line.billingType
		});
		if (codeDiscountInfo && i === lastDiscountable) {
			items.push({
				description: `Rabatt ${codeDiscountInfo.code} (-${codeDiscountInfo.pct}%)`,
				quantity: 1,
				unitPrice: -totalDiscount,
				billingType: line.billingType
			});
		}
	});

	// Shop order (not event): stored in the order intake /admin/bestellungen (orders.ts)
	const isShopOrder = !isEventCheckout;
	// What was ordered (package check of later orders, packageCheck.ts)
	const orderRefs = isCart
		? cartRefs.map((r) => `${r.type}:${r.uid}`)
		: isShopOrder && serviceKey
			? [`page:${serviceKey}`]
			: [];
	// Domain names: cleaned and only valid ones kept (the form checks too, src/lib/utils/domain.ts)
	for (const key of DOMAIN_FIELDS) {
		if (data[key] !== undefined) data[key] = normalizeDomain(data[key]) ?? '';
	}
	// Project name: registered domain (form), else empty → set in the order intake before «Erledigt»
	const project = (data['projektname'] || data['registrierter_domainname'] || '').trim();
	const recipient = {
		vorname: data['vorname'],
		nachname: data['nachname'],
		firma: data['firma'],
		email: data['email'],
		tel: data['tel'],
		adresse: data['adresse'],
		plz: data['plz'],
		ort: data['ort'],
		land: data['land'],
		extraLines: project ? [`Projektname: ${project}`] : []
	};
	const orderNumber = `B-${Date.now()}`;
	const customerEmail = data['email'] ?? '';
	const customerName =
		[data['vorname'], data['nachname']].filter(Boolean).join(' ') || data['name'] || 'Kunde';
	const fieldLines = Object.entries(data)
		.filter(([k]) => !['form-name', 'bot-field', 'subject'].includes(k))
		.map(([k, v]) => `${labels[k] ?? k}: ${v}`);

	// Token map for email templates
	const emailFmt = (n: number) =>
		new Intl.NumberFormat('de-CH', {
			style: 'currency',
			currency: invoiceCurrency,
			currencyDisplay: 'code',
			minimumFractionDigits: 2,
			maximumFractionDigits: 2
		}).format(n);
	const tokens: Record<string, string> = {
		Rechnungsnummer: invoiceNumber,
		Bestellnummer: orderNumber,
		Kundenname: customerName,
		Vorname: data['vorname'] ?? '',
		Nachname: data['nachname'] ?? '',
		Email: customerEmail,
		Dienstleistung: orderLabel,
		Betrag: finalPrice !== null ? emailFmt(finalPrice) : '—',
		Waehrung: invoiceCurrency,
		Firma: co.name,
		Zahlungsfrist: String(co.paymentTermsDays)
	};
	const orderBase = {
		orderNumber,
		date: new Date().toISOString(),
		status: 'neu' as const,
		paymentMethod: payment,
		recipient,
		items,
		currency: invoiceCurrency,
		label: orderLabel,
		orderRefs,
		tokens,
		...(project ? { project } : {})
	};

	// «Rechnung erst bei erledigter Bestellung»: store the order, confirmation without invoice;
	// the invoice is created in the order intake at «Erledigt» (orders.ts › setOrderStatus)
	if (isShopOrder && co.invoiceAfterCompletion) {
		try {
			await saveOrder(orderBase);
		} catch (e) {
			console.error('Bestellung konnte nicht gespeichert werden:', e);
			return new Response(JSON.stringify({ error: 'Bestellung konnte nicht gespeichert werden' }), {
				status: 500
			});
		}
		await rememberCustomer(
			data,
			payment,
			orderLabel,
			finalPrice,
			invoiceCurrency,
			codeDiscountInfo?.code
		);
		await sendOrderMails({
			fetch,
			customer: customerEmail
				? orderConfirmationMail({
						orderNumber,
						name: customerName,
						companyName: co.name,
						style: await getTextStyle(),
						theme: await loadMailTheme(createClient({ fetch })).catch(() => null),
						template: co.emailTemplates.order,
						tokens
					})
				: null,
			customerEmail,
			business: orderBusinessMail({
				orderNumber,
				customerName,
				customerEmail,
				service: orderLabel,
				paymentMethod: payment,
				fieldLines
			}),
			businessEmail: co.email
		});
		return new Response(JSON.stringify({ orderNumber }), {
			status: 200,
			headers: { 'Content-Type': 'application/json' }
		});
	}

	// PDF (incl. QR bill) + storage via the shared invoice module
	let pdfBytes: Uint8Array;
	let invoiceId: string | null = null;
	try {
		const created = await createInvoice({
			source: isEventCheckout ? 'event' : payment === 'bar' ? 'bar' : 'checkout',
			relatedId: serviceKey || undefined,
			orderRefs: orderRefs.length ? orderRefs : undefined,
			orderNumber: isShopOrder ? orderNumber : undefined,
			invoiceNumber,
			recipient,
			items,
			currency: invoiceCurrency,
			paymentMethod: payment,
			settings: co
		});
		pdfBytes = created.pdf;
		invoiceId = created.id;
	} catch (e) {
		console.error('PDF-Generierung fehlgeschlagen:', e);
		return new Response(JSON.stringify({ error: 'PDF konnte nicht erstellt werden' }), {
			status: 500
		});
	}

	// Customer (with duplicate check). Awaited: the function may be frozen right after the
	// response (serverless), errors are caught inside
	await rememberCustomer(
		data,
		payment,
		orderLabel,
		finalPrice,
		invoiceCurrency,
		codeDiscountInfo?.code,
		!(isEventCheckout && payment === 'bar')
	);

	const registration = event && {
		eventUid: event.uid,
		eventLabel: event.title,
		date: new Date().toISOString(),
		vorname: data['vorname'] ?? '',
		nachname: data['nachname'] ?? '',
		email: customerEmail,
		firma: data['firma'] || null,
		paymentMethod: payment,
		amount: finalPrice,
		currency: invoiceCurrency,
		invoiceNumber
	};

	// Event ticket «bar»: registration + confirmation without invoice (paid on site)
	if (event && registration && payment === 'bar') {
		try {
			await saveEventRegistration(registration);
		} catch (e) {
			console.error('Event-Registrierung konnte nicht gespeichert werden:', e);
			return fail(500, 'Ein Fehler ist aufgetreten. Bitte versuchen Sie es erneut.');
		}
		const amountText = finalPrice !== null ? emailFmt(finalPrice) : '—';
		await sendOrderMails({
			fetch,
			customer: barRegistrationMail({
				name: customerName,
				service: event.title,
				amount: amountText,
				style: await getTextStyle()
			}),
			customerEmail,
			business: barRegistrationBusinessMail({
				service: event.title,
				invoiceNumber,
				amount: amountText,
				fieldLines
			}),
			businessEmail: event.managerEmail ?? (await getNotifyTo())
		});
		return new Response(JSON.stringify({ invoiceNumber }), {
			status: 200,
			headers: { 'Content-Type': 'application/json' }
		});
	}

	// Production: E-Mail via Resend
	const resendKey = env.RESEND_API_KEY;
	const fromEmail = await getMailFrom();
	const businessEmail = event?.managerEmail ?? co.email;

	if (!resendKey || !fromEmail) {
		console.error('Resend-Konfiguration fehlt (RESEND_API_KEY / Absender-E-Mail (Einstellungen))');
		return new Response(JSON.stringify({ error: 'E-Mail-Konfiguration fehlt' }), { status: 500 });
	}

	const attachment = invoiceAttachment(invoiceNumber, pdfBytes);

	const custMail = checkoutInvoiceMail({
		invoiceNumber,
		name: customerName,
		companyName: co.name,
		style: await getTextStyle(),
		theme: await loadMailTheme(createClient({ fetch })).catch(() => null),
		template: co.emailTemplates.rechnung,
		tokens
	});
	const businessMail = isShopOrder
		? orderBusinessMail({
				orderNumber,
				invoiceNumber,
				customerName,
				customerEmail,
				service: orderLabel,
				paymentMethod: payment,
				fieldLines
			})
		: checkoutBusinessMail({
				invoiceNumber,
				customerName,
				customerEmail,
				service: orderLabel,
				fieldLines
			});

	try {
		const { Resend } = await import('resend');
		const resend = new Resend(resendKey);
		// Sender incl. name from the settings («Absender-Name»)
		const fromWithName = fromEmail;

		// Invoice to the customer (not for «bar»: paid on site, the receipt stays in the admin)
		if (customerEmail && payment === 'rechnung') {
			const { error: custErr } = await resend.emails.send({
				from: fromWithName,
				to: customerEmail,
				subject: custMail.subject,
				text: custMail.text,
				...(custMail.html ? { html: custMail.html } : {}),
				attachments: [attachment]
			});
			if (custErr) console.error('Kunden-E-Mail fehlgeschlagen:', custErr);
		}

		// Benachrichtigung an Geschäft (optional, wenn in CMS gesetzt)
		if (businessEmail) {
			const { error: bizErr } = await resend.emails.send({
				from: fromWithName,
				to: businessEmail,
				subject: businessMail.subject,
				text: businessMail.text,
				attachments: [attachment]
			});
			if (bizErr) console.error('Geschäfts-E-Mail fehlgeschlagen:', bizErr);
		}
	} catch (e) {
		console.error('E-Mail-Versand fehlgeschlagen:', e);
		return new Response(JSON.stringify({ error: 'E-Mail konnte nicht gesendet werden' }), {
			status: 500
		});
	}

	// Aktualisiere Status zu 'gesendet' und setze emailSentAt
	if (invoiceId && payment === 'rechnung') {
		try {
			await updateManualInvoice(invoiceId, {
				status: 'gesendet',
				emailSentAt: new Date().toISOString()
			});
		} catch (e) {
			console.error('Rechnung-Status konnte nicht aktualisiert werden:', e);
		}
	}

	// Order intake: the order with its (already created) invoice
	if (isShopOrder) {
		try {
			await saveOrder({ ...orderBase, invoiceId: invoiceId ?? undefined, invoiceNumber });
		} catch (e) {
			console.error('Bestellung konnte nicht gespeichert werden:', e);
		}
	}

	if (registration) {
		try {
			await saveEventRegistration(registration);
		} catch (e) {
			console.error('Event-Registrierung konnte nicht gespeichert werden:', e);
		}
	}

	return new Response(
		JSON.stringify({ invoiceNumber, orderNumber: isShopOrder ? orderNumber : undefined }),
		{
			status: 200,
			headers: { 'Content-Type': 'application/json' }
		}
	);
};

/** Saves the customer once (duplicate check: e-mail, else first + last name) */
async function rememberCustomer(
	data: Record<string, string>,
	paymentMethod: 'rechnung' | 'bar',
	service: string,
	amount: number | null,
	currency: string,
	discountCode: string | undefined,
	/** Take over changed details of a known e-mail */
	updateKnown = true
): Promise<void> {
	try {
		const email = data['email']?.trim().toLowerCase();
		const vorname = data['vorname']?.trim().toLowerCase();
		const nachname = data['nachname']?.trim().toLowerCase();
		const existing = await listCustomers();
		// Known e-mail: take over changed details (the customer may have corrected them in the form)
		const byEmail = email ? existing.find((c) => c.email?.toLowerCase() === email) : undefined;
		if (byEmail) {
			if (!updateKnown) return;
			const patch: Record<string, string> = {};
			for (const key of ['vorname', 'nachname', 'firma', 'adresse', 'plz', 'ort', 'land', 'tel']) {
				const value = data[key]?.trim();
				if (value && value !== (byEmail as unknown as Record<string, unknown>)[key])
					patch[key] = value;
			}
			if (Object.keys(patch).length) await updateCustomer(byEmail.id, patch);
			return;
		}
		const knownByName =
			!email &&
			!!vorname &&
			!!nachname &&
			existing.some(
				(c) => c.vorname?.toLowerCase() === vorname && c.nachname?.toLowerCase() === nachname
			);
		if (knownByName) return;
		await saveCustomer({
			date: new Date().toISOString(),
			paymentMethod,
			service,
			amount,
			currency,
			discountCode,
			vorname: data['vorname'],
			nachname: data['nachname'],
			firma: data['firma'],
			email: data['email'],
			adresse: data['adresse'],
			plz: data['plz'],
			ort: data['ort'],
			land: data['land'],
			tel: data['tel']
		});
	} catch (e) {
		console.error('Kunde konnte nicht gespeichert werden:', e);
	}
}

/** Order confirmation (customer) + notification (business) without invoice attachment */
async function sendOrderMails(o: {
	fetch: typeof globalThis.fetch;
	customer: { subject: string; text: string; html?: string } | null;
	customerEmail: string;
	business: { subject: string; text: string };
	businessEmail: string | null | undefined;
}): Promise<void> {
	const resendKey = env.RESEND_API_KEY;
	const from = await getMailFrom();
	if (!resendKey || !from) {
		console.error('Resend-Konfiguration fehlt (RESEND_API_KEY / Absender-E-Mail (Einstellungen))');
		return;
	}
	try {
		const { Resend } = await import('resend');
		const resend = new Resend(resendKey);
		if (o.customer && o.customerEmail) {
			const { error } = await resend.emails.send({
				from,
				to: o.customerEmail,
				subject: o.customer.subject,
				text: o.customer.text,
				...(o.customer.html ? { html: o.customer.html } : {})
			});
			if (error) console.error('Bestellbestätigung fehlgeschlagen:', error);
		}
		if (o.businessEmail) {
			const { error } = await resend.emails.send({
				from,
				to: o.businessEmail,
				subject: o.business.subject,
				text: o.business.text
			});
			if (error) console.error('Bestell-Benachrichtigung fehlgeschlagen:', error);
		}
	} catch (e) {
		console.error('E-Mail-Versand fehlgeschlagen:', e);
	}
}
