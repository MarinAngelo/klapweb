import { beforeEach, describe, expect, it, vi } from 'vitest';

// In-memory blob stores (no Netlify access)
const stores = vi.hoisted(() => new Map<string, Map<string, string>>());
vi.mock('$env/dynamic/private', () => ({
	env: { NETLIFY_SITE_ID: 'test', NETLIFY_TOKEN: 'test' }
}));
vi.mock('$lib/server/blobStore', () => ({
	getBlobStore: ({ name }: { name: string }) => {
		if (!stores.has(name)) stores.set(name, new Map());
		const data = stores.get(name)!;
		return {
			get: async (key: string) => JSON.parse(data.get(key) ?? 'null'),
			setJSON: async (key: string, value: unknown) => void data.set(key, JSON.stringify(value)),
			delete: async (key: string) => void data.delete(key)
		};
	}
}));

import {
	getUserByEmail,
	isSessionValid,
	setPasswordByToken,
	setResetToken,
	startRegistration,
	verifyPassword
} from './users';
import { belongsToAccount } from './stunden';
import { toKontoBooking } from './konto';

const EMAIL = 'anna@example.ch';
const user = (patch = {}) => ({
	id: 'u1',
	email: EMAIL,
	name: 'Fremder Name',
	passwordHash: 'x',
	verified: false,
	createdAt: '2026-01-01T00:00:00.000Z',
	...patch
});
const saveUser = (patch = {}) =>
	stores.set('users', new Map([[EMAIL, JSON.stringify(user(patch))]]));

beforeEach(() => stores.clear());

describe('Registrierung', () => {
	it('ohne Klick im Mail entsteht kein Konto', async () => {
		await startRegistration(EMAIL, 'Anna');
		expect(await getUserByEmail(EMAIL)).toBeNull();
	});

	it('Passwort über den Link → bestätigtes Konto, Link nur einmal gültig', async () => {
		const { token } = await startRegistration(' Anna@Example.ch ', 'Anna');
		expect(await setPasswordByToken(token, 'passwort-1')).toBe(true);
		expect(await verifyPassword(EMAIL, 'passwort-1')).toMatchObject({
			name: 'Anna',
			verified: true
		});
		expect(await setPasswordByToken(token, 'passwort-2')).toBe(false);
	});

	it('abgelaufener oder unbekannter Link → kein Konto', async () => {
		const { token } = await startRegistration(EMAIL, 'Anna');
		vi.useFakeTimers({ now: Date.now() + 25 * 60 * 60 * 1000 });
		expect(await setPasswordByToken(token, 'passwort-1')).toBe(false);
		vi.useRealTimers();
		expect(await setPasswordByToken('gibt-es-nicht', 'passwort-1')).toBe(false);
		expect(await getUserByEmail(EMAIL)).toBeNull();
	});

	it('bestehendes Konto bleibt bei erneuter Registrierung unverändert', async () => {
		saveUser({ verified: true, name: 'Anna' });
		expect(await startRegistration(EMAIL, 'Fremd')).toMatchObject({ existing: true, name: 'Anna' });
		expect(await getUserByEmail(EMAIL)).toEqual(user({ verified: true, name: 'Anna' }));
	});

	it('alte Bestätigungslinks (type verify) setzen kein Passwort', async () => {
		saveUser();
		stores.set(
			'user_tokens',
			new Map([
				['alt', JSON.stringify({ type: 'verify', email: EMAIL, expiresAt: '2999-01-01T00:00:00Z' })]
			])
		);
		expect(await setPasswordByToken('alt', 'passwort-1')).toBe(false);
		expect((await getUserByEmail(EMAIL))?.verified).toBe(false);
	});
});

describe('Sitzungen', () => {
	const session = { userId: 'u1', createdAt: '2026-02-01T00:00:00.000Z' };

	it('unbestätigtes Konto: auch offene Sitzung ohne Zugriff', () => {
		expect(isSessionValid(session, user())).toBe(false);
		expect(isSessionValid(session, user({ verified: true }))).toBe(true);
	});

	it('altes unbestätigtes Konto: Reset bestätigt, frühere Sitzungen werden ungültig', async () => {
		saveUser();
		const { token } = (await setResetToken(EMAIL))!;
		await setPasswordByToken(token, 'passwort-neu');
		const saved = (await getUserByEmail(EMAIL))!;
		expect(saved.verified).toBe(true);
		expect(isSessionValid(session, saved)).toBe(false);
		const fresh = { userId: 'u1', createdAt: new Date().toISOString() };
		expect(isSessionValid(fresh, saved)).toBe(true);
	});

	it('Sitzung eines anderen Kontos ist ungültig', () => {
		expect(isSessionValid({ ...session, userId: 'u2' }, user({ verified: true }))).toBe(false);
	});
});

describe('Daten im Konto', () => {
	it('Stunden nur per E-Mail, nie per Name', () => {
		const account = { email: EMAIL, name: 'Anna' };
		expect(belongsToAccount({ email: 'Anna@example.ch' }, account)).toBe(true);
		expect(belongsToAccount({ email: 'andere@example.ch' }, account)).toBe(false);
		expect(belongsToAccount({ name: 'Anna' } as any, account)).toBe(false);
	});

	it('Termine ohne Storno-Token, Video-Link und Kontaktdaten', () => {
		const booking = toKontoBooking({
			terminId: 't1',
			titel: 'Massage',
			datum: '2026-12-30',
			uhrzeit: '10:00',
			bookedAt: '2026-12-01',
			cancelToken: 'geheim',
			meetingUrl: 'https://example.ch/raum',
			telefon: '079',
			email: EMAIL
		});
		expect(Object.keys(booking).sort()).toEqual(['datum', 'ort', 'titel', 'uhrzeit']);
	});
});
