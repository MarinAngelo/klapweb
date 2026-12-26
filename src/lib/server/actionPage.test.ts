import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
	booking: {} as Record<string, any>,
	task: {} as Record<string, any>,
	mails: [] as any[],
	reminders: 0
}));

vi.mock('$env/dynamic/private', () => ({
	env: { ADMIN_SECRET: 'geheim', RESEND_API_KEY: 'test' }
}));
vi.mock('$app/environment', () => ({ dev: false, browser: false, building: false }));
vi.mock('$lib/prismicio', () => ({
	createClient: () => ({
		getRepository: async () => ({ languages: [{ id: 'de-ch', is_master: true }] })
	})
}));
vi.mock('$lib/variables.js', () => ({
	loadVariablesData: async () => ({}),
	mailVariables: () => ({})
}));
vi.mock('$lib/mailLayout.js', () => ({ loadMailTheme: async () => null }));
vi.mock('$lib/utils/exchangeRates.server', () => ({
	fetchExchangeRates: async () => ({ EUR: 1 })
}));
vi.mock('$lib/server/reminderMail', () => ({
	maybeSendAnkunftsErinnerung: async () => void h.reminders++
}));
vi.mock('$lib/server/mailFrom', () => ({
	getMailFrom: async () => 'Firma <info@example.ch>',
	getTextStyle: async () => undefined
}));
vi.mock('$lib/server/ressourceMail', () => ({
	getRessourceDocForBooking: async () => ({ data: {}, lang: 'de-ch' }),
	confirmationGuestMail: () => ({ subject: 'Bestätigung', text: 'x' }),
	finalBillingMail: () => ({ subject: 'Abrechnung', text: 'x' })
}));
vi.mock('$lib/server/aufgabenMails', () => ({
	taskConfirmedMail: () => ({ subject: 'Aufgabe', text: 'x' })
}));
vi.mock('$lib/server/ressourceBuchungen', () => ({
	getRessourceBuchung: async () => ({ ...h.booking }),
	updateRessourceBuchung: async (_: string, d: object) => Object.assign(h.booking, d),
	updateRessourceBuchungStatus: async (_: string, status: string) =>
		Object.assign(h.booking, { status })
}));
vi.mock('$lib/server/aufgaben', () => ({
	getAnnahme: async () => ({ ...h.task }),
	updateAnnahme: async (_: string, d: object) => Object.assign(h.task, d),
	listAnnahmenFuerBuchung: async () => [{ ...h.task, status: 'erledigt' }],
	berechneCredits: () => 10
}));
vi.mock('resend', () => ({
	Resend: class {
		emails = { send: async (m: unknown) => (h.mails.push(m), { error: null }) };
	}
}));

import { adminActionToken, type AdminAction } from './adminAuth';
import { html } from './actionPage';
import * as booking from '../../routes/api/bestaetige-buchung/+server';
import * as task from '../../routes/api/freigabe-aufgabe/+server';
import * as billing from '../../routes/api/freigabe-abrechnung/+server';

const XSS = `<img src=x onerror="alert('1')">`;
const ID = 'haus/1_a';
const PAGES: Record<AdminAction, { GET: any; POST: any }> = {
	'bestaetige-buchung': booking,
	'freigabe-aufgabe': task,
	'freigabe-abrechnung': billing
};

async function call(
	action: AdminAction,
	method: 'GET' | 'POST',
	{ query = '', token = adminActionToken(action, ID), form = {} as Record<string, string> } = {}
) {
	const url = new URL(
		`https://example.ch/api/${action}?id=${encodeURIComponent(ID)}&token=${token}${query}`
	);
	const request = new Request(
		url,
		method === 'POST' ? { method, body: new URLSearchParams({ betrag: '90', ...form }) } : {}
	);
	const res: Response = await PAGES[action][method]({
		url,
		request,
		fetch,
		cookies: { get: () => undefined }
	});
	return { status: res.status, headers: res.headers, body: await res.text() };
}

beforeEach(() => {
	h.booking = {
		id: ID,
		ressourceUid: 'haus',
		ressourceName: `Haus ${XSS}`,
		von: `2027-01-0${XSS}`,
		bis: '2027-01-05',
		personen: XSS,
		preisCHF: 100,
		status: 'pending',
		name: XSS,
		email: `"${XSS}"@example.com`
	};
	h.task = {
		id: ID,
		aufgabeTitel: XSS,
		name: XSS,
		email: `"${XSS}"@example.com`,
		status: 'angenommen'
	};
	h.mails = [];
	h.reminders = 0;
});

const ACTIONS = Object.keys(PAGES) as AdminAction[];

describe('html`…`', () => {
	it('escapes values, keeps nested markup and lists', () => {
		expect(
			html`<p title="${`"'&`}">${XSS}${[html`<b>${'<'}</b>`, '<']}${null}${false}${0}</p>`.markup
		).toBe(
			`<p title="&quot;&#39;&amp;">&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt;<b>&lt;</b>&lt;0</p>`
		);
	});
});

describe.each(ACTIONS)('%s', (action) => {
	it('opening the link changes nothing and sends no mail', async () => {
		const before = JSON.stringify([h.booking, h.task]);
		const res = await call(action, 'GET');
		expect(res.status).toBe(200);
		expect(res.body).toContain('<form method="POST"');
		expect(JSON.stringify([h.booking, h.task])).toBe(before);
		expect([h.mails.length, h.reminders]).toEqual([0, 0]);
	});

	it('never outputs visitor input as markup (form, result, already done, resend)', async () => {
		const pages = [
			await call(action, 'GET'),
			await call(action, 'POST', { form: { notiz: XSS } }),
			await call(action, 'GET'),
			await call(action, 'GET', { query: '&resend=true' })
		];
		for (const { body } of pages) {
			expect(body).not.toContain('<img');
			expect(body).not.toContain('onerror="');
		}
		expect(pages[0].body).toContain('&lt;img src=x');
	});

	it('the button runs the action once, a second click does nothing', async () => {
		await call(action, 'POST');
		expect(h.mails.length).toBe(1);
		const again = await call(action, 'POST');
		expect(again.body).toContain('bereits');
		expect(h.mails.length).toBe(1);
	});

	it('wrong or foreign token: 403 without data', async () => {
		const foreign = ACTIONS.find((a) => a !== action)!;
		for (const token of ['', 'falsch', adminActionToken(foreign, ID)]) {
			for (const method of ['GET', 'POST'] as const) {
				const res = await call(action, method, { token });
				expect(res.status).toBe(403);
				expect(res.body).not.toContain('example.com');
			}
		}
		expect(h.mails.length).toBe(0);
	});

	it('sends headers that block scripts, framing and caching', async () => {
		const { headers } = await call(action, 'GET');
		const csp = headers.get('content-security-policy');
		expect(csp).toContain("default-src 'none'");
		expect(csp).toContain("frame-ancestors 'none'");
		expect(csp).not.toContain('script-src');
		expect(headers.get('cache-control')).toBe('no-store');
	});
});

describe('status', () => {
	it.each(['confirmed', 'checked_in', 'checked_out', 'abgerechnet'])(
		'booking «%s»: resend only sends the mail, status stays',
		async (status) => {
			h.booking.status = status;
			await call('bestaetige-buchung', 'POST');
			expect(h.mails.length).toBe(0);
			await call('bestaetige-buchung', 'POST', { query: '&resend=true' });
			expect(h.mails.length).toBe(1);
			expect(h.booking.status).toBe(status);
		}
	);

	it('final bill can be sent again after approval', async () => {
		h.booking.status = 'abgerechnet';
		expect((await call('freigabe-abrechnung', 'GET', { query: '&resend=true' })).body).toContain(
			'<form method="POST"'
		);
		await call('freigabe-abrechnung', 'POST', { query: '&resend=true' });
		expect(h.mails.length).toBe(1);
	});

	it('submitted task is not set back', async () => {
		h.task.status = 'abgegeben';
		await call('freigabe-aufgabe', 'POST');
		expect(h.task.status).toBe('abgegeben');
	});
});
