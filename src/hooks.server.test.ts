import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$env/dynamic/private', () => ({ env: { ADMIN_SECRET: 'test-secret' } }));
vi.mock('$lib/server/previewCookie', () => ({ dropInvalidPreviewCookie: vi.fn() }));
vi.mock('$lib/server/sessions', () => ({ getSession: vi.fn() }));
vi.mock('$lib/server/users', () => ({ getUserByEmail: vi.fn() }));

import { handle } from './hooks.server';
import { ADMIN_COOKIE, startAdminSession } from '$lib/server/adminAuth';

function cookieJar() {
	const values = new Map<string, string>();
	return {
		get: (name: string) => values.get(name),
		set: (name: string, value: string) => void values.set(name, value),
		delete: (name: string) => void values.delete(name)
	} as any;
}

const resolve = vi.fn(async () => new Response('page'));

/** Runs the hook like SvelteKit: url as requested (still encoded), route.id already matched */
async function request(path: string, routeId: string | null, cookies = cookieJar()) {
	const event = {
		url: new URL(path, 'https://example.ch'),
		route: { id: routeId },
		cookies,
		locals: {}
	} as any;
	try {
		await handle({ event, resolve });
		return 'page';
	} catch (e: any) {
		if (e?.status !== 303) throw e;
		return e.location as string;
	}
}

describe('Admin-Schutz in hooks.server.ts', () => {
	beforeEach(() => resolve.mockClear());

	it.each([
		'/admin/kunden',
		'/%61dmin/kunden',
		'/%61%64%6D%69%6E/kunden',
		'/admi%6e/kunden',
		'/%61dmin/kunden?x=1'
	])('ohne Anmeldung → Login: %s', async (path) => {
		expect(await request(path, '/admin/kunden')).toMatch(/^\/admin\?next=/);
		expect(resolve).not.toHaveBeenCalled();
	});

	it('unbekannte Admin-Adresse ohne Route → Login', async () => {
		expect(await request('/admin/gibt-es-nicht', null)).toMatch(/^\/admin\?next=/);
	});

	it('gefälschtes Cookie → Login', async () => {
		const cookies = cookieJar();
		cookies.set(ADMIN_COOKIE, `${Date.now() + 60_000}.falsch`);
		expect(await request('/%61dmin/kunden', '/admin/kunden', cookies)).toMatch(/^\/admin\?next=/);
	});

	it('mit Admin-Session → Seite', async () => {
		const cookies = cookieJar();
		startAdminSession(cookies);
		expect(await request('/admin/kunden', '/admin/kunden', cookies)).toBe('page');
	});

	it('?secret= meldet nie an, auch nicht mit dem richtigen Passwort', async () => {
		const cookies = cookieJar();
		for (const secret of ['test-secret', 'falsch']) {
			expect(await request(`/admin/kunden?x=1&secret=${secret}`, '/admin/kunden', cookies)).toBe(
				'/admin/kunden?x=1'
			);
			expect(cookies.get(ADMIN_COOKIE)).toBeUndefined();
		}
		expect(await request('/admin/kunden?x=1', '/admin/kunden', cookies)).toMatch(/^\/admin\?next=/);
	});

	it('Login-Seite und öffentliche Seiten bleiben frei', async () => {
		expect(await request('/admin', '/admin')).toBe('page');
		expect(await request('/kontakt', '/[[lang=lang]]/[uid]')).toBe('page');
	});
});
