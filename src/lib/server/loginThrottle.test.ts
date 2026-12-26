import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
	store: new Map<string, string>(),
	down: false,
	usersDown: false,
	checks: 0
}));

vi.mock('$env/dynamic/private', () => ({
	env: { NETLIFY_SITE_ID: 'x', NETLIFY_TOKEN: 'x', ADMIN_SECRET: 'test-secret' }
}));
vi.mock('$lib/server/blobStore', () => ({
	getBlobStore: () => {
		if (h.down) throw new Error('down');
		return {
			get: async (key: string) => JSON.parse(h.store.get(key) ?? 'null'),
			setJSON: async (key: string, value: unknown) => void h.store.set(key, JSON.stringify(value)),
			delete: async (key: string) => void h.store.delete(key)
		};
	}
}));
vi.mock('$lib/server/features', () => ({ FEATURE_KUNDENKONTO: true }));
vi.mock('$lib/server/sessions', () => ({ createSession: async () => 'token' }));
vi.mock('$lib/server/users', () => ({
	verifyPassword: async (email: string, password: string) => {
		h.checks++;
		if (h.usersDown) throw new Error('down');
		return password === 'richtig' && !email.startsWith('unbekannt')
			? { id: 'u', email, name: 'Muster', verified: !email.startsWith('alt') }
			: null;
	}
}));

import { clientNetwork, loginFailed, loginLockedMinutes } from './loginThrottle';
import { adminActionToken, isAuthorizedAdminAction, startAdminSession } from './adminAuth';
import { actions } from '../../routes/konto/anmelden/+page.server';

const IP = '203.0.113.5';

/** HTTP status of the login action (303 = logged in) */
async function login(email: string, password: string, ip = IP): Promise<any> {
	const body = new FormData();
	body.append('email', email);
	body.append('password', password);
	try {
		return await (actions.default as any)({
			request: new Request('https://x.ch/', { method: 'POST', body }),
			cookies: { set: () => {} },
			getClientAddress: () => ip
		});
	} catch (e) {
		return e;
	}
}

beforeEach(() => {
	h.store.clear();
	h.down = h.usersDown = false;
	h.checks = 0;
	vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-26T10:00:00Z') });
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('Kundenkonto: Schutz gegen Passwort-Raten', () => {
	const wrong = async (times: number, email = 'a@x.ch', ip = IP) => {
		for (let i = 0; i < times; i++) expect((await login(email, 'falsch', ip)).status).toBe(403);
	};

	it.each(['a@x.ch', 'unbekannt@x.ch'])('nach 5 Fehlversuchen gesperrt: %s', async (email) => {
		await wrong(5, email);
		const res = await login(email, 'richtig');
		expect([res.status, res.data.lockedMinutes]).toEqual([429, 15]);
		expect(h.checks).toBe(5); // password not checked while locked
	});

	it('Gross-/Kleinschreibung und Leerzeichen umgehen die Sperre nicht', async () => {
		await wrong(5);
		expect((await login(' A@X.ch ', 'richtig')).status).toBe(429);
	});

	it('nach der Wartezeit wieder möglich, nächste Sperre doppelt so lang', async () => {
		await wrong(5);
		vi.setSystemTime(Date.now() + 15 * 60_000 + 1);
		await wrong(5);
		expect((await login('a@x.ch', 'richtig')).data.lockedMinutes).toBe(30);
		vi.setSystemTime(Date.now() + 30 * 60_000 + 1);
		expect((await login('a@x.ch', 'richtig')).status).toBe(303);
	});

	it('richtiges Passwort setzt zurück', async () => {
		await wrong(4);
		expect((await login('a@x.ch', 'richtig')).status).toBe(303);
		await wrong(4);
		expect((await login('a@x.ch', 'richtig')).status).toBe(303);
	});

	it('Fremde sperren den Kunden nicht aus: andere IP und anderes Konto bleiben frei', async () => {
		await wrong(5);
		expect((await login('a@x.ch', 'richtig', '198.51.100.7')).status).toBe(303);
		expect((await login('b@x.ch', 'richtig')).status).toBe(303);
	});

	it('viele Konten von einer IP: gesperrt nach 20, eigenes Konto setzt das nicht zurück', async () => {
		for (let i = 0; i < 20; i++) {
			await wrong(1, `k${i}@x.ch`);
			if (i < 19) expect((await login('eigenes@x.ch', 'richtig')).status).toBe(303);
		}
		expect((await login('neu@x.ch', 'richtig')).status).toBe(429);
	});

	it('Speicher der Konten nicht erreichbar zählt nicht als Fehlversuch', async () => {
		h.usersDown = true;
		await wrong(6);
		h.usersDown = false;
		expect((await login('a@x.ch', 'richtig')).status).toBe(303);
	});

	it('Speicher der Sperre nicht erreichbar → Anmeldung bleibt möglich', async () => {
		h.down = true;
		await wrong(6);
		expect((await login('a@x.ch', 'richtig')).status).toBe(303);
	});

	it('IP und E-Mail stehen nicht im Speicher', async () => {
		await wrong(1);
		const dump = JSON.stringify([...h.store]);
		expect(dump).not.toContain(IP);
		expect(dump).not.toContain('a@x.ch');
	});
});

describe('clientNetwork', () => {
	it.each([
		['203.0.113.5', '203.0.113.5'],
		['::ffff:203.0.113.5', '203.0.113.5'],
		['2001:db8:1:2:aaaa:bbbb:cccc:dddd', '2001:db8:1:2::/64'],
		['2001:0DB8:0001:0002::1', '2001:db8:1:2::/64'],
		['2001:db8::1', '2001:db8:0:0::/64'],
		['::1', '0:0:0:0::/64']
	])('%s → %s', (ip, network) => expect(clientNetwork(ip)).toBe(network));

	it('Admin: wechselnde IPv6-Adressen im selben Netz werden zusammen gesperrt', async () => {
		for (let i = 1; i <= 5; i++) await loginFailed('admin', `2001:db8:1:2::${i}`);
		expect(await loginLockedMinutes('admin', '2001:db8:1:2::99')).toBe(15);
		expect(await loginLockedMinutes('admin', '2001:db8:1:3::1')).toBe(0);
		expect(await loginLockedMinutes('agency', '2001:db8:1:2::99')).toBe(0);
	});
});

describe('isAuthorizedAdminAction', () => {
	const check = (query: string, cookies: any = { get: () => undefined }) =>
		isAuthorizedAdminAction(
			'freigabe-aufgabe',
			'a1',
			new URL(`https://x.ch/api/x?${query}`),
			cookies
		);

	it('Admin-Passwort in der Adresse gibt keinen Zugriff', () => {
		expect(check('id=a1&secret=test-secret')).toBe(false);
	});

	it('Token des Links und Admin-Session geben Zugriff', () => {
		expect(check(`token=${adminActionToken('freigabe-aufgabe', 'a1')}`)).toBe(true);
		expect(check(`token=${adminActionToken('freigabe-aufgabe', 'a2')}`)).toBe(false);
		let value: string | undefined;
		startAdminSession({ set: (_: string, v: string) => void (value = v) } as any);
		expect(check('', { get: () => value })).toBe(true);
	});
});
