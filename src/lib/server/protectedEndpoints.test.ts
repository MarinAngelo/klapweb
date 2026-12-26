/**
 * Endpoints and form actions outside /admin check their login themselves (/admin/* is protected
 * centrally, see hooks.server.test.ts). Every one of them must be listed here:
 * - PROTECTED: refused without a valid login, nothing written or sent
 * - PUBLIC: open on purpose, with the reason
 * A new endpoint fails this test until someone has decided which of the two it is.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ effects: [] as string[] }));

vi.mock('$env/dynamic/private', () => ({
	env: { ADMIN_SECRET: 'admin-test', AGENCY_SECRET: 'agency-test' }
}));
vi.mock('$lib/server/features', async (original) => ({
	...((await original()) as object),
	FEATURE_STUNDENABRECHNUNG: true,
	FEATURE_TERMINBUCHUNG: true
}));
vi.mock('$lib/server/blobStore', () => {
	const write = (name: string) => async () => void h.effects.push(name);
	const store = {
		get: async () => null,
		list: async () => ({ blobs: [] }),
		set: write('set'),
		setJSON: write('setJSON'),
		delete: write('delete')
	};
	return { BLOB_REGION: 'test', blobAccessSource: () => 'token', getBlobStore: () => store };
});
vi.mock('fs', async (original) => {
	const fs = (await original()) as typeof import('fs');
	const writeFileSync = () => void h.effects.push('writeFileSync');
	return { ...fs, writeFileSync, default: { ...fs, writeFileSync } };
});
vi.mock('resend', () => ({
	Resend: class {
		emails = { send: async () => (h.effects.push('mail'), { data: {}, error: null }) };
	}
}));

import { adminActionToken, cronKey, startAdminSession } from '$lib/server/adminAuth';

type Guard = 'admin' | 'agency' | 'cron' | 'mail-link' | 'page-password';

const PROTECTED: Record<string, Guard> = {
	'POST /api/design-slice': 'admin',
	'POST /api/design-theme': 'admin',
	'GET /api/test-reminder': 'admin',
	'POST /api/stunden': 'page-password',
	'GET /api/bestaetige-buchung': 'mail-link',
	'POST /api/bestaetige-buchung': 'mail-link',
	'GET /api/freigabe-abrechnung': 'mail-link',
	'POST /api/freigabe-abrechnung': 'mail-link',
	'GET /api/freigabe-aufgabe': 'mail-link',
	'POST /api/freigabe-aufgabe': 'mail-link',
	'POST /api/cron/mahnungen': 'cron',
	'POST /api/cron/termin-erinnerungen': 'cron',
	'POST /api/cron/termin-rechnungen': 'cron',
	'POST /api/cron/wiederkehrende-rechnungen': 'cron',
	'GET /agency/wissensbasis': 'agency',
	'?/save /agency/feldreferenz': 'agency',
	'?/save /agency/gating': 'agency',
	'?/saveBranchFeature /agency/gating': 'agency',
	'?/removeBranchFeature /agency/gating': 'agency',
	'?/savePlanDefinition /agency/gating': 'agency'
};

/** Open on purpose: reason → endpoints */
const PUBLIC: Record<string, string[]> = {
	'login, logout, registration': [
		'?/login /agency',
		'?/logout /agency',
		'?/login /agency/feldreferenz',
		'?/logout /agency/feldreferenz',
		'?/login /agency/gating',
		'?/logout /agency/gating',
		'?/default /konto/abmelden',
		'?/default /konto/anmelden',
		'?/request /konto/passwort-reset',
		'?/reset /konto/passwort-reset',
		'?/default /konto/registrierung',
		'?/default /login'
	],
	'secret token, booking reference or code of one person': [
		'?/bestaetigen /assistenz/lohn/[token]',
		'?/melden /assistenz/lohn/[token]',
		'GET /assistenz/lohn/[token]/pdf',
		'GET /assistenz/vertrag/[token]',
		'?/default /termin-stornieren',
		'?/default /newsletter/abmelden',
		'?/default /newsletter/bestaetigen',
		'GET /api/newsletter/abmelden',
		'POST /api/newsletter/abmelden',
		'POST /api/checkout/kunde-daten',
		'GET /api/aufgaben',
		'GET /api/aufgaben-tarif',
		'POST /api/aufgabe-annehmen',
		'POST /api/aufgabe-abgeben',
		'GET /api/aufgabe-foto',
		'POST /api/aufgabe-foto',
		'POST /api/pruefe-buchungsref',
		'POST /api/ressource-check-in',
		'POST /api/ressource-check-out'
	],
	'forms and orders of visitors': [
		'POST /api/assistenz/antrag',
		'POST /api/buche-ressource',
		'POST /api/buche-termin',
		'POST /api/chat',
		'POST /api/chat/rating',
		'POST /api/checkout/domain-pruefen',
		'POST /api/checkout/kunde-code',
		'POST /api/checkout/paket-pruefen',
		'POST /api/form',
		'POST /api/invoice',
		'POST /api/mietvertrag',
		'POST /api/newsletter/anmelden',
		'POST /api/validate-code'
	],
	'content every visitor sees': [
		'GET /api/aufgaben-liste',
		'GET /api/event-ticket',
		'GET /api/favicon',
		'GET /api/lighthouse',
		'GET /api/maps-embed',
		'GET /api/og',
		'GET /api/og-proxy',
		'GET /api/ressource-info',
		'GET /api/ressource-preis',
		'GET /api/ressource-verfuegbarkeit',
		'GET /api/rezensionen',
		'GET /api/termin-ics',
		'GET /api/termine',
		'GET /api/validate-code',
		'GET /manifest.webmanifest',
		'GET /robots.txt',
		'GET /sitemap.xml'
	],
	'redirect only (Prismic preview, links from old mails)': [
		'GET /api/preview',
		'GET /api/storniere-termin',
		'GET /api/verify-email'
	]
};

type Handler = (event: unknown) => unknown;

const modules = import.meta.glob([
	'/src/routes/**/+server.{js,ts}',
	'/src/routes/**/+page.server.{js,ts}',
	'!/src/routes/admin/**'
]) as Record<string, () => Promise<Record<string, any>>>;

const HTTP_METHOD = /^(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD|fallback)$/;
/** «POST /api/form» or «?/save /agency/gating» → function */
const endpoints = new Map<string, Handler>();

beforeAll(async () => {
	for (const [file, load] of Object.entries(modules)) {
		const path = file.replace('/src/routes', '').replace(/\/\+(page\.)?server\.[jt]s$/, '');
		const module = await load();
		for (const [name, value] of Object.entries(module)) {
			if (HTTP_METHOD.test(name)) endpoints.set(`${name} ${path}`, value);
		}
		for (const [name, value] of Object.entries(module.actions ?? {})) {
			endpoints.set(`?/${name} ${path}`, value as Handler);
		}
	}
}, 60_000);

beforeEach(() => {
	h.effects.length = 0;
	vi.stubGlobal('fetch', async () => Promise.reject(new Error('offline')));
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

type Credentials = { cookies?: Record<string, string>; query?: string; cronKey?: string };

/** Calls the endpoint and returns the HTTP status, also of a thrown error() or redirect() */
async function call(key: string, { cookies = {}, query = '', cronKey }: Credentials = {}) {
	const [name, path] = key.split(' ');
	const url = new URL(`https://example.ch${path}?id=x${query}`);
	const isAction = name.startsWith('?/');
	const body = isAction ? new URLSearchParams({ id: 'x' }) : '{}';
	const event = {
		url,
		request: new Request(url, {
			method: isAction ? 'POST' : name,
			headers: cronKey ? { 'x-cron-key': cronKey } : {},
			...(name !== 'GET' && { body })
		}),
		cookies: { get: (cookie: string) => cookies[cookie], set() {}, delete() {} },
		fetch: globalThis.fetch,
		getClientAddress: () => '1.2.3.4',
		locals: {},
		params: {}
	};
	try {
		return ((await endpoints.get(key)!(event)) as { status?: number })?.status ?? 200;
	} catch (e) {
		if (typeof (e as { status?: number })?.status === 'number') return (e as any).status;
		throw e;
	}
}

function adminCookies(): Record<string, string> {
	const values: Record<string, string> = {};
	startAdminSession({ set: (n: string, v: string) => void (values[n] = v) } as never);
	return values;
}

const keysOf = (...guards: Guard[]) =>
	Object.keys(PROTECTED).filter((key) => guards.includes(PROTECTED[key]));

describe('Schnittstellen ausserhalb von /admin', () => {
	it('jede ist als geschützt oder bewusst öffentlich eingetragen', () => {
		const listed = [...Object.keys(PROTECTED), ...Object.values(PUBLIC).flat()];
		const found = [...endpoints.keys()];
		expect(
			found.filter((key) => !listed.includes(key)),
			'Neue Schnittstelle: mit Anmeldung → PROTECTED, bewusst öffentlich → PUBLIC'
		).toEqual([]);
		expect(
			listed.filter((key) => !found.includes(key)),
			'Eintrag ohne Schnittstelle: hier entfernen'
		).toEqual([]);
		expect(listed.length, 'doppelte Einträge').toBe(new Set(listed).size);
	});

	const future = Date.now() + 60_000;
	const refused: [string, Credentials][] = [
		['ohne Anmeldung', {}],
		['Passwort in der Adresse', { query: '&secret=admin-test' }],
		[
			'gefälschte Anmeldung',
			{
				cookies: {
					admin_session: `${future}.falsch`,
					agency_auth: `${future}.falsch`,
					klap_auth: `${future}.falsch`
				},
				query: '&token=falsch',
				cronKey: 'falsch'
			}
		]
	];
	describe.each(refused)('%s → abgewiesen', (_, credentials) => {
		it.each(Object.keys(PROTECTED))('%s', async (key) => {
			expect([401, 403]).toContain(await call(key, credentials));
			expect(h.effects).toEqual([]);
		});
	});

	it.each(keysOf('agency', 'cron'))('Admin-Anmeldung genügt nicht: %s', async (key) => {
		expect(await call(key, { cookies: adminCookies() })).toBe(403);
	});

	it.each(keysOf('cron'))('Schlüssel gilt nur für den eigenen Auftrag: %s', async (key) => {
		const job = key.split('/').pop()!;
		expect(await call(key, { cronKey: cronKey('anderer-auftrag') })).toBe(403);
		expect(await call(key, { cronKey: cronKey(job) })).toBe(200);
	});

	it.each(keysOf('mail-link'))('Link gilt nur für die eigene Aktion und ID: %s', async (key) => {
		const action = key.split('/').pop() as Parameters<typeof adminActionToken>[0];
		const other = action === 'freigabe-aufgabe' ? 'bestaetige-buchung' : 'freigabe-aufgabe';
		const token = (a: typeof action, id: string) => ({
			query: `&token=${adminActionToken(a, id)}`
		});
		expect(await call(key, token(other, 'x'))).toBe(403);
		expect(await call(key, token(action, 'y'))).toBe(403);
		expect(await call(key, token(action, 'x'))).not.toBe(403);
	});

	// Proves that the refusals above come from the login check
	it.each(keysOf('admin', 'mail-link', 'page-password'))(
		'mit Admin-Anmeldung nicht abgewiesen: %s',
		async (key) => {
			expect([401, 403]).not.toContain(await call(key, { cookies: adminCookies() }));
		}
	);
});
