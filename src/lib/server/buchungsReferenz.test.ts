import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ stores: {} as Record<string, Map<string, any>> }));

vi.mock('$env/dynamic/private', () => ({ env: { NETLIFY_SITE_ID: 'x', NETLIFY_TOKEN: 'x' } }));
vi.mock('$lib/server/blobStore', () => ({
	getBlobStore: ({ name }: { name: string }) => {
		const map = (h.stores[name] ??= new Map());
		return {
			list: async ({ prefix = '' } = {}) => ({
				blobs: [...map.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key }))
			}),
			get: async (key: string) => map.get(key) ?? null,
			setJSON: async (key: string, value: unknown) => void map.set(key, value),
			delete: async (key: string) => void map.delete(key)
		};
	}
}));
vi.mock('$lib/prismicio', () => ({
	createClient: () => ({ getByUID: async () => ({ data: {} }), getAllByType: async () => [] })
}));
vi.mock('$lib/server/mailFrom', () => ({
	getMailFrom: async () => '',
	getNotifyTo: async () => '',
	getTextStyle: async () => undefined
}));

import { bucheRessource } from './ressourceBuchungen';
import * as pruefe from '../../routes/api/pruefe-buchungsref/+server';
import * as checkIn from '../../routes/api/ressource-check-in/+server';
import * as checkOut from '../../routes/api/ressource-check-out/+server';
import * as aufgaben from '../../routes/api/aufgaben/+server';
import * as tarif from '../../routes/api/aufgaben-tarif/+server';
import * as annehmen from '../../routes/api/aufgabe-annehmen/+server';

const post = (handler: any) => (code: unknown, ip: string) =>
	handler.POST({
		request: new Request('https://x.ch/', {
			method: 'POST',
			body: JSON.stringify({ referenz: code, buchungId: code, aufgabeUid: 'a' })
		}),
		url: new URL('https://x.ch/'),
		fetch,
		getClientAddress: () => ip
	});
const get = (handler: any) => (code: unknown, ip: string) =>
	handler.GET({
		url: new URL(`https://x.ch/?buchungId=${encodeURIComponent(String(code))}`),
		fetch,
		getClientAddress: () => ip
	});
const endpoints: Record<string, (code: unknown, ip?: any) => Promise<Response>> = {
	'pruefe-buchungsref': post(pruefe),
	'check-in': post(checkIn),
	'check-out': post(checkOut),
	aufgaben: get(aufgaben),
	'aufgaben-tarif': get(tarif),
	'aufgabe-annehmen': post(annehmen)
};
const IP = '203.0.113.5';
const booking = () => [...h.stores.ressource_buchungen.values()][0];

beforeEach(() => {
	for (const map of Object.values(h.stores)) map.clear();
	(h.stores.ressource_buchungen ??= new Map()).set('haus/1', {
		id: 'haus/1',
		referenz: 'AB23CD',
		ressourceUid: 'haus',
		von: '2020-01-01',
		bis: '2099-01-01',
		preisCHF: 100,
		bookedAt: '2020-01-01',
		status: 'confirmed'
	});
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('Buchungsreferenz: Schutz gegen Raten', () => {
	it.each(Object.entries(endpoints))(
		'%s: nach 10 falschen Codes gesperrt, auch mit dem richtigen',
		async (_, call) => {
			for (let i = 0; i < 10; i++) expect((await call('FALSCH', IP)).status).toBe(404);
			const res = await call('AB23CD', IP);
			expect(res.status).toBe(429);
			expect(await res.json()).toMatchObject({ code: 'LOCKED', lockedMinutes: 15 });
			expect(booking().status).toBe('confirmed');
			expect((await call('AB23CD', '198.51.100.7')).status).not.toBe(429);
		}
	);

	it('zählt über alle Endpunkte zusammen, eigener Code setzt nicht zurück', async () => {
		const calls = Object.values(endpoints);
		for (let i = 0; i < 10; i++) {
			expect((await endpoints.aufgaben('AB23CD', IP)).status).toBe(200);
			expect((await calls[i % calls.length]('FALSCH', IP)).status).toBe(404);
		}
		expect((await endpoints.aufgaben('AB23CD', IP)).status).toBe(429);
	});

	it('leere oder ungültige Eingabe → 400, zählt nicht', async () => {
		for (let i = 0; i < 12; i++)
			for (const value of ['', '  ', 5, { a: 1 }, null])
				expect((await endpoints['check-in'](value, IP)).status).toBe(400);
		expect((await endpoints['check-in']('AB23CD', IP)).status).toBe(200);
	});

	it('Check-in und Check-out mit richtigem Code (klein geschrieben, Leerzeichen)', async () => {
		expect((await endpoints['pruefe-buchungsref'](' ab23cd ', IP)).status).toBe(200);
		expect((await endpoints['check-in'](' ab23cd ', IP)).status).toBe(200);
		expect(booking().status).toBe('checked_in');
		expect((await endpoints['check-in']('AB23CD', IP)).status).toBe(409);
		expect((await endpoints['check-out']('AB23CD', IP)).status).toBe(200);
		expect(booking().status).toBe('checked_out');
	});

	it('neue Codes kommen nicht aus Math.random()', async () => {
		const random = vi.spyOn(Math, 'random').mockReturnValue(0);
		const base = { ressourceUid: 'neu', personen: 1, preisCHF: 1, bookedAt: '2026' };
		const codes = new Set<string>();
		for (let i = 1; i < 28; i++) {
			const day = (n: number) => `2030-01-${String(n).padStart(2, '0')}`;
			const b = await bucheRessource({ ...base, von: day(i), bis: day(i + 1), status: 'pending' });
			expect(b.referenz).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
			codes.add(b.referenz);
		}
		expect(codes.size).toBe(27);
		expect(random).not.toHaveBeenCalled();
	});
});
