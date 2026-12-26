/** Admin login: password + mailed code on new devices */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
	env: {} as Record<string, string | undefined>,
	mails: [] as { to: string; subject: string; text: string }[],
	mailError: null as unknown,
	settings: {} as Record<string, string> | null,
	store: new Map<string, string>()
}));

vi.mock('$app/environment', () => ({ dev: false, browser: false, building: false }));
vi.mock('$env/dynamic/private', () => ({ env: h.env }));
vi.mock('$lib/server/blobStore', () => ({
	getBlobStore: (name: string) => ({
		get: async (key: string) => JSON.parse(h.store.get(`${name}:${key}`) ?? 'null'),
		set: async (key: string, value: string) => void h.store.set(`${name}:${key}`, value),
		setJSON: async (key: string, value: unknown) =>
			void h.store.set(`${name}:${key}`, JSON.stringify(value)),
		delete: async (key: string) => void h.store.delete(`${name}:${key}`),
		list: async ({ prefix = '' } = {}) => ({
			blobs: [...h.store.keys()]
				.filter((key) => key.startsWith(`${name}:${prefix}`))
				.map((key) => ({ key: key.slice(name.length + 1) }))
		})
	})
}));
vi.mock('$lib/prismicio', () => ({
	createClient: () => ({
		getSingle: async () => {
			if (!h.settings) throw new Error('Prismic nicht erreichbar');
			return { data: h.settings };
		}
	})
}));
vi.mock('resend', () => ({
	Resend: class {
		emails = {
			send: async (mail: any) => {
				if (!h.mailError) h.mails.push(mail);
				return { data: {}, error: h.mailError };
			}
		};
	}
}));

type Cookies = Record<string, string>;
type Outcome = { status: number; location?: string; error?: string };

// Fresh modules per test: caches of the settings and of the request limit
let page: any;
let adminAuth: typeof import('./adminAuth');

beforeEach(async () => {
	vi.useRealTimers();
	vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	Object.assign(h.env, {
		ADMIN_SECRET: 'richtig',
		AGENCY_SECRET: 'agentur',
		NETLIFY_SITE_ID: 's',
		NETLIFY_TOKEN: 't',
		RESEND_API_KEY: 'r'
	});
	h.settings = { email_from_address: 'web@x.ch', notification_email: 'info@x.ch' };
	h.mails.length = 0;
	h.mailError = null;
	h.store.clear();
	vi.resetModules();
	page = await import('../../routes/admin/+page.server');
	adminAuth = await import('./adminAuth');
});

const jar = (values: Cookies) => ({
	get: (name: string) => values[name],
	set: (name: string, value: string) => void (values[name] = value),
	delete: (name: string) => void delete values[name]
});

async function action(
	name: string,
	cookies: Cookies,
	fields: Record<string, string> = {},
	{ ip = '1.2.3.4', query = '' } = {}
): Promise<Outcome> {
	const url = new URL(`https://www.x.ch/admin?/${name}${query}`);
	try {
		const result = await page.actions[name]({
			request: new Request(url, { method: 'POST', body: new URLSearchParams(fields) }),
			url,
			cookies: jar(cookies),
			fetch,
			getClientAddress: () => ip
		});
		return { status: result.status, error: result.data.error };
	} catch (e: any) {
		if (e?.status !== 303) throw e;
		return { status: 303, location: e.location };
	}
}

const login = (cookies: Cookies, password = 'richtig', options = {}) =>
	action('login', cookies, { password }, options);
const sendCode = (cookies: Cookies, code: string, options = {}) =>
	action('code', cookies, { code }, options);
const mailedCode = () => /^\d{6}$/m.exec(h.mails.at(-1)!.text)![0];
const wrongCode = () => (mailedCode() === '000000' ? '000001' : '000000');
const isAdmin = (cookies: Cookies) => adminAuth.isAdmin(jar(cookies) as never);

describe('Admin-Anmeldung mit Code', () => {
	it('neues Gerät: Passwort allein meldet nicht an, erst der Code', async () => {
		const cookies: Cookies = {};
		expect(await login(cookies, 'richtig', { query: '&next=/admin/kunden' })).toEqual({
			status: 303,
			location: '/admin?next=%2Fadmin%2Fkunden'
		});
		expect(isAdmin(cookies)).toBe(false);
		expect(h.mails).toHaveLength(1);
		expect(h.mails[0].to).toBe('info@x.ch');
		// The code is only in the mail
		expect(JSON.stringify(cookies)).not.toContain(mailedCode());

		expect(await sendCode(cookies, mailedCode(), { query: '&next=/admin/kunden' })).toEqual({
			status: 303,
			location: '/admin/kunden'
		});
		expect(isAdmin(cookies)).toBe(true);
	});

	it('bekanntes Gerät: nur das Passwort, nach 30 Tagen wieder mit Code', async () => {
		const cookies: Cookies = {};
		await login(cookies);
		await sendCode(cookies, mailedCode());
		await action('logout', cookies);
		expect(isAdmin(cookies)).toBe(false);

		expect((await login(cookies)).location).toBe('/admin/dashboard');
		expect(isAdmin(cookies)).toBe(true);
		expect(h.mails).toHaveLength(1);

		await action('logout', cookies);
		vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 31 * 24 * 60 * 60_000 });
		expect((await login(cookies)).location).toBe('/admin');
		expect(isAdmin(cookies)).toBe(false);
	});

	it('bekanntes Gerät mit falschem Passwort → abgewiesen', async () => {
		const cookies: Cookies = {};
		await login(cookies);
		await sendCode(cookies, mailedCode());
		await action('logout', cookies);
		expect((await login(cookies, 'falsch')).status).toBe(401);
		expect(isAdmin(cookies)).toBe(false);
	});

	it('falsches Passwort → keine Mail', async () => {
		expect((await login({}, 'falsch')).status).toBe(401);
		expect(h.mails).toHaveLength(0);
	});

	it('falscher Code → abgewiesen, nach 5 Versuchen gesperrt', async () => {
		const cookies: Cookies = {};
		await login(cookies);
		for (let i = 0; i < 5; i++) {
			expect((await sendCode(cookies, wrongCode())).status).toBe(401);
		}
		expect((await sendCode(cookies, mailedCode())).status).toBe(429);
		expect(isAdmin(cookies)).toBe(false);
	});

	it('5 Versuche pro Code, auch von verschiedenen IPs', async () => {
		const cookies: Cookies = {};
		await login(cookies);
		for (let i = 0; i < 5; i++) await sendCode(cookies, wrongCode(), { ip: `1.1.1.${i}` });
		expect((await sendCode({ ...cookies }, mailedCode(), { ip: '2.2.2.2' })).status).toBe(429);
	});

	it('Code läuft nach 10 Minuten ab', async () => {
		const cookies: Cookies = {};
		await login(cookies);
		vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 11 * 60_000 });
		expect((await sendCode(cookies, mailedCode())).status).toBe(400);
		expect(isAdmin(cookies)).toBe(false);
	});

	it('Code gilt nur im Browser, der ihn angefordert hat', async () => {
		await login({});
		const code = mailedCode();
		expect((await sendCode({}, code)).status).toBe(400);
		const other: Cookies = {};
		await login(other);
		if (mailedCode() !== code) expect((await sendCode(other, code)).status).toBe(401);
	});

	it('mit dem Passwort allein lässt sich kein Cookie fälschen', async () => {
		const forged: Cookies = {};
		h.env.NETLIFY_TOKEN = 'unbekannt';
		adminAuth.startAdminSession(jar(forged) as never);
		await login(forged);
		await sendCode(forged, mailedCode());
		expect(Object.keys(forged).sort()).toEqual(['admin_device', 'admin_session']);
		h.env.NETLIFY_TOKEN = 't';
		expect(isAdmin(forged)).toBe(false);
		expect((await login({ admin_device: forged.admin_device })).location).toBe('/admin');
	});

	it('eigener Anmeldeschlüssel: gilt statt NETLIFY_TOKEN', async () => {
		const cookies: Cookies = {};
		h.env.ADMIN_SIGN_SECRET = 'eigener-schluessel';
		try {
			adminAuth.startAdminSession(jar(cookies) as never);
			// Removing the token later does not end the sessions
			h.env.NETLIFY_TOKEN = '';
			expect(isAdmin(cookies)).toBe(true);
			expect(adminAuth.loginKeySource()).toBe('own');
			h.env.ADMIN_SIGN_SECRET = '';
			expect(isAdmin(cookies)).toBe(false);
			expect(adminAuth.loginKeySource()).toBe(null);
		} finally {
			h.env.NETLIFY_TOKEN = 't';
			delete h.env.ADMIN_SIGN_SECRET;
		}
	});

	it('höchstens 5 Mails pro IP', async () => {
		for (let i = 0; i < 5; i++) await login({});
		expect((await login({})).status).toBe(429);
		expect(h.mails).toHaveLength(5);
	});
});

describe('ohne Code', () => {
	it.each([
		['kein Resend-Schlüssel', () => (h.env.RESEND_API_KEY = undefined)],
		['keine Absender-E-Mail', () => (h.settings = { notification_email: 'info@x.ch' })],
		['kein Empfänger', () => (h.settings = { email_from_address: 'web@x.ch' })]
	])('Mailversand nicht eingerichtet (%s) → Passwort genügt', async (_, change) => {
		change();
		const cookies: Cookies = {};
		expect((await login(cookies)).location).toBe('/admin/dashboard');
		expect(isAdmin(cookies)).toBe(true);
	});

	it.each([
		['Mailversand gestört', () => (h.mailError = { message: 'down' })],
		['Prismic nicht erreichbar', () => (h.settings = null)]
	])('%s → keine Anmeldung nur mit Passwort', async (_, change) => {
		change();
		const cookies: Cookies = {};
		expect((await login(cookies)).status).toBe(503);
		expect(isAdmin(cookies)).toBe(false);
	});

	it('mit Agentur-Anmeldung im selben Browser genügt das Passwort', async () => {
		h.mailError = { message: 'down' };
		const agency = await import('./agencyAuth');
		const cookies: Cookies = {};
		const signIn = () =>
			agency
				.agencyLogin(
					new Request('https://x.ch', {
						method: 'POST',
						body: new URLSearchParams({ secret: h.env.AGENCY_SECRET! })
					}),
					jar(cookies) as never,
					'/agency',
					'1.2.3.4'
				)
				.catch(() => {});
		await signIn();
		expect((await login(cookies)).location).toBe('/admin/dashboard');

		// Same password for both → proves nothing
		h.env.AGENCY_SECRET = 'richtig';
		await action('logout', cookies);
		await signIn();
		expect((await login(cookies)).status).toBe(503);
	});
});
