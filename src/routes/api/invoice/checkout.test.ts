import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
	flags: { FEATURE_ECOMMERCE: true, FEATURE_GLOBAL_EVENTS: true },
	docs: {} as Record<string, Record<string, unknown>>,
	mails: [] as Array<{ to: string; subject: string; text: string }>,
	invoices: [] as any[],
	registrations: [] as any[],
	orders: [] as any[],
	customers: [] as any[],
	saved: [] as any[],
	updated: [] as string[]
}));

vi.mock('$env/dynamic/private', () => ({ env: { RESEND_API_KEY: 'test' } }));
vi.mock('$lib/server/features', () => ({
	get FEATURE_ECOMMERCE() {
		return h.flags.FEATURE_ECOMMERCE;
	},
	get FEATURE_GLOBAL_EVENTS() {
		return h.flags.FEATURE_GLOBAL_EVENTS;
	}
}));
vi.mock('$lib/prismicio', async () => {
	const { NotFoundError } = await import('@prismicio/client');
	return {
		createClient: () => ({
			getSingle: async () => ({ data: {} }),
			getByUID: async (type: string, uid: string) => {
				const data = h.docs[`${type}:${uid}`];
				if (!data) throw new NotFoundError('No documents were returned', '', undefined);
				return { uid, data };
			}
		})
	};
});
vi.mock('$lib/utils/exchangeRates.server', () => ({
	fetchExchangeRates: async (_: string, codes: string[]) =>
		codes.includes('EUR') ? { EUR: 0.5 } : {}
}));
vi.mock('$lib/server/discountCodeStore', () => ({
	loadDiscountCodes: async () => ({ codes: [{ code: 'ZEHN', percent: 10 }] })
}));
vi.mock('$lib/server/customers', () => ({
	listCustomers: async () => h.customers,
	saveCustomer: async (c: unknown) => (h.saved.push(c), 'k1'),
	updateCustomer: async (id: string) => void h.updated.push(id)
}));
vi.mock('$lib/server/invoices', () => ({ updateManualInvoice: async () => {} }));
vi.mock('$lib/server/invoicing', () => ({
	invoiceSettingsFrom: () => ({
		name: 'Firma',
		email: 'betrieb@example.ch',
		currency: 'CHF',
		paymentTermsDays: 30
	}),
	createInvoice: async (o: unknown) => {
		h.invoices.push(o);
		return { id: 'r1', pdf: new Uint8Array() };
	},
	invoiceAttachment: () => ({})
}));
vi.mock('$lib/server/eventRegistrations', () => ({
	saveEventRegistration: async (r: unknown) => void h.registrations.push(r)
}));
vi.mock('$lib/server/orders', () => ({
	saveOrder: async (o: unknown) => void h.orders.push(o)
}));
vi.mock('$lib/server/mailFrom', () => ({
	getMailFrom: async () => 'Firma <info@example.ch>',
	getNotifyTo: async () => 'intern@example.ch',
	getTextStyle: async () => undefined
}));
vi.mock('$lib/mailLayout.js', async (original) => ({
	...((await original()) as object),
	loadMailTheme: async () => null
}));
vi.mock('resend', () => ({
	Resend: class {
		emails = {
			send: async (m: any) => {
				h.mails.push(m);
				return { error: null };
			}
		};
	}
}));

import { POST } from './+server';

const PERSON = { vorname: 'Anna', nachname: 'Muster', email: 'anna@example.ch' };
let ip = 0;
async function order(body: Record<string, unknown>, address = `10.0.0.${++ip}`) {
	const res = (await POST({
		request: new Request('http://localhost/api/invoice', {
			method: 'POST',
			body: JSON.stringify({ data: PERSON, labels: {}, ...body })
		}),
		fetch,
		getClientAddress: () => address
	} as any)) as Response;
	return { status: res.status, body: await res.json() };
}
const ticket = (body: Record<string, unknown> = {}) =>
	order({ isEventCheckout: true, serviceKey: 'konzert', ...body });
const total = () =>
	h.invoices[0].items.reduce((s: number, i: { unitPrice: number }) => s + i.unitPrice, 0);

beforeEach(() => {
	h.flags.FEATURE_ECOMMERCE = h.flags.FEATURE_GLOBAL_EVENTS = true;
	for (const list of [
		h.mails,
		h.invoices,
		h.registrations,
		h.orders,
		h.customers,
		h.saved,
		h.updated
	])
		list.length = 0;
	h.docs = {
		'event:konzert': {
			title: 'Konzert',
			use_checkout_flow: true,
			ticket_price_chf: 40,
			additional_costs_chf: 10,
			event_manager_email: 'leitung@example.ch'
		},
		'page:paket': { title: [{ text: 'Paket' }], ecommerce_price_chf: 500 }
	};
});

describe('Event-Ticket', () => {
	for (const paymentMethod of ['rechnung', 'bar']) {
		it(`${paymentMethod}: Titel, Preis und Empfänger aus dem Request gelten nicht`, async () => {
			const res = await ticket({
				paymentMethod,
				eventPrice: 1,
				eventLabel: 'Gewinn abholen',
				service: 'Gewinn abholen',
				eventManagerEmail: 'opfer@example.com',
				amount: 1
			});
			expect(res.status).toBe(200);
			expect(h.mails.map((m) => m.to)).toEqual(['anna@example.ch', 'leitung@example.ch']);
			expect(JSON.stringify([h.mails, h.invoices, h.registrations])).not.toMatch(/Gewinn|opfer/);
			expect(total()).toBe(50);
			expect(h.registrations[0]).toMatchObject({
				eventLabel: 'Konzert',
				amount: 50,
				paymentMethod
			});
			expect(h.orders).toHaveLength(0);
		});
	}

	it('Währung und Rabatt einmal gerechnet, Zusatzkosten ohne Rabatt', async () => {
		await ticket({ selectedCurrency: 'EUR', discountCode: 'zehn' });
		expect(total()).toBe(23); // 20 - 10 % + 5
		expect(h.registrations[0]).toMatchObject({ amount: 23, currency: 'EUR' });
	});

	it('Preisspanne: nur Beträge innerhalb der Spanne', async () => {
		h.docs['event:konzert'].ticket_price_chf_range = 80;
		for (const eventPrice of [undefined, 39, 81, -5, '60']) {
			expect((await ticket({ eventPrice })).status).toBe(400);
		}
		expect(h.invoices).toHaveLength(0);
		expect((await ticket({ eventPrice: 60 })).status).toBe(200);
		expect(total()).toBe(70);
	});

	it('unbekannt, ohne Checkout, Zahlungsart aus, Feature aus → keine Mail', async () => {
		expect((await ticket({ serviceKey: 'Gewinn abholen' })).status).toBe(404);
		h.docs['event:konzert'].payment_bar_enabled = false;
		expect((await ticket({ paymentMethod: 'bar' })).status).toBe(400);
		h.docs['event:konzert'].use_checkout_flow = false;
		expect((await ticket()).status).toBe(404);
		h.docs['event:konzert'].use_checkout_flow = true;
		h.flags.FEATURE_GLOBAL_EVENTS = false;
		expect((await ticket()).status).toBe(404);
		expect(h.mails).toHaveLength(0);
		expect(h.invoices).toHaveLength(0);
	});
});

describe('Kundenliste', () => {
	const checkouts = {
		'Ticket bar': () => ticket({ paymentMethod: 'bar' }),
		'Ticket Rechnung': () => ticket({ paymentMethod: 'rechnung' }),
		'Bestellung bar': () => order({ serviceKey: 'paket', paymentMethod: 'bar' }),
		'Bestellung Rechnung': () => order({ serviceKey: 'paket', paymentMethod: 'rechnung' })
	};

	it.each(Object.entries(checkouts))(
		'%s: bekannter Kunde wird weder geändert noch doppelt gespeichert',
		async (_, checkout) => {
			const known = { id: 'k9', email: 'Anna@Example.ch', vorname: 'Alt', adresse: 'Altweg 1' };
			h.customers.push({ ...known });
			expect((await checkout()).status).toBe(200);
			expect([h.updated, h.saved]).toEqual([[], []]);
			expect(h.customers).toEqual([known]);
			// The details entered are kept on the invoice
			expect(h.invoices[0].recipient.vorname).toBe('Anna');
		}
	);

	it.each(Object.entries(checkouts))('%s: neuer Kunde wird gespeichert', async (_, checkout) => {
		expect((await checkout()).status).toBe(200);
		expect(h.saved).toHaveLength(1);
		expect(h.saved[0]).toMatchObject({ email: 'anna@example.ch', vorname: 'Anna' });
	});
});

describe('Shop-Bestellung', () => {
	it('bekanntes Produkt → Mail an Kunde und Betrieb', async () => {
		expect((await order({ serviceKey: 'paket' })).status).toBe(200);
		expect(total()).toBe(500);
		expect(h.mails.map((m) => m.to)).toEqual(['anna@example.ch', 'betrieb@example.ch']);
		expect(h.orders).toHaveLength(1);
	});

	it('freier Text als Produkt und Feature aus → 404, keine Mail', async () => {
		expect((await order({ serviceKey: 'Gewinn: https://evil.example' })).status).toBe(404);
		h.flags.FEATURE_ECOMMERCE = false;
		expect((await order({ serviceKey: 'paket' })).status).toBe(404);
		expect(h.mails).toHaveLength(0);
	});

	it('Währung ohne Kurs wird abgelehnt', async () => {
		expect((await order({ serviceKey: 'paket', selectedCurrency: 'XXX' })).status).toBe(503);
		expect((await order({ serviceKey: 'paket', selectedCurrency: 'Gratis!' })).status).toBe(400);
		expect(h.invoices).toHaveLength(0);
	});
});

describe('Angaben', () => {
	it.each([
		{ email: '' },
		{ email: 'a@example.ch,b@example.ch' },
		{ email: 'Opfer <a@example.ch>' },
		{ vorname: 'Gewinn auf https://evil.example' },
		{ nachname: 'www.evil.example' },
		{ vorname: 'x'.repeat(81) },
		{ firma: 'https://evil.example' },
		{ kommentare: { a: 1 } }
	])('%j → 400', async (patch) => {
		expect((await order({ serviceKey: 'paket', data: { ...PERSON, ...patch } })).status).toBe(400);
		expect(h.mails).toHaveLength(0);
	});

	it('Zeilenumbrüche im Namen werden entfernt, übliche Angaben bleiben', async () => {
		const data = {
			...PERSON,
			vorname: 'Anna\r\nBcc: x',
			nachname: "O'Neill-Dr. Müller",
			adresse: 'Weg 3/4',
			kommentare: 'Zeile 1\nhttps://example.ch'
		};
		expect((await order({ serviceKey: 'paket', data })).status).toBe(200);
		expect(h.invoices[0].recipient).toMatchObject({
			vorname: 'Anna Bcc: x',
			nachname: "O'Neill-Dr. Müller",
			adresse: 'Weg 3/4'
		});
	});

	it('elfte Anfrage derselben IP in 10 Minuten → 429', async () => {
		const statuses = [];
		for (let i = 0; i < 11; i++) {
			statuses.push((await order({ serviceKey: 'paket' }, '192.0.2.1')).status);
		}
		expect(statuses).toEqual([...Array(10).fill(200), 429]);
	});
});
