import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
	bookings: new Map<string, any>(),
	mails: [] as Array<{ to: string; text: string }>,
	listFails: false
}));

vi.mock('$env/dynamic/private', () => ({
	env: { RESEND_API_KEY: 'x', ADMIN_SECRET: 'x', NETLIFY_SITE_ID: 'x', NETLIFY_TOKEN: 'x' }
}));
vi.mock('$lib/server/blobStore', () => ({
	getBlobStore: () => ({
		list: async ({ prefix = '' } = {}) => {
			// Only the reference check lists all bookings (no prefix)
			if (h.listFails && !prefix) throw new Error('down');
			return {
				blobs: [...h.bookings.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key }))
			};
		},
		get: async (key: string) => h.bookings.get(key) ?? null,
		setJSON: async (key: string, value: unknown) => void h.bookings.set(key, value)
	})
}));
vi.mock('$lib/server/rateLimit', () => ({ isRateLimited: async () => false }));
vi.mock('$lib/prismicio', () => ({
	createClient: () => ({
		getByUID: async () => ({ uid: 'haus', data: { name: 'Haus', preis_pro_nacht: 100 } }),
		getAllByType: async () => []
	})
}));
vi.mock('$lib/server/mailFrom', () => ({
	getMailFrom: async () => 'Firma <info@example.ch>',
	getNotifyTo: async () => 'intern@example.ch'
}));
vi.mock('resend', () => ({
	Resend: class {
		emails = { send: async (m: any) => (h.mails.push(m), { data: {}, error: null }) };
	}
}));

import { POST } from './+server';

async function book(referenzEmail?: unknown) {
	const res = await POST({
		request: new Request('https://x.ch/', {
			method: 'POST',
			body: JSON.stringify({
				ressourceUid: 'haus',
				von: '2027-05-01',
				bis: '2027-05-03',
				personen: 2,
				name: 'Muster',
				email: 'gast@example.ch',
				telefon: '1',
				referenzEmail
			})
		}),
		fetch,
		url: new URL('https://x.ch/api/buche-ressource'),
		getClientAddress: () => '1.2.3.4'
	} as any);
	return { status: res.status, body: await res.json() };
}
const referenceLine = () => h.mails[0].text.split('\n').find((l) => l.startsWith('Referenz:'));
const earlier = (email: string, status: string) =>
	h.bookings.set('haus/alt', {
		id: 'haus/alt',
		ressourceUid: 'haus',
		von: '2026-01-01',
		bis: '2026-01-05',
		bookedAt: '2025-12-01',
		status,
		email
	});

describe('Freundes-Referenz bei der Buchungsanfrage', () => {
	beforeEach(() => {
		h.bookings.clear();
		h.mails.length = 0;
		h.listFails = false;
		vi.spyOn(console, 'error').mockImplementation(() => {});
	});

	it('Ergebnis nur in der Mail an den Betreiber, Antwort immer gleich', async () => {
		earlier('Freund@Example.ch', 'abgerechnet');
		const known = await book(' freund@example.ch ');
		expect(referenceLine()).toBe('Referenz: freund@example.ch (hat schon einmal gebucht)');
		expect(h.mails[0].to).toBe('intern@example.ch');

		h.bookings.clear();
		h.mails.length = 0;
		const unknown = await book('freund@example.ch');
		expect(referenceLine()).toContain('keine bestätigte Buchung');

		for (const res of [known, unknown]) {
			expect(res.status).toBe(200);
			expect(Object.keys(res.body).sort()).toEqual(['buchungId', 'ok', 'preisCHF']);
		}
	});

	it('nur eine Anfrage, nie bestätigt → zählt nicht', async () => {
		earlier('freund@example.ch', 'pending');
		await book('freund@example.ch');
		expect(referenceLine()).toContain('keine bestätigte Buchung');
	});

	it('eigene Adresse des Gastes wird als solche gemeldet', async () => {
		await book('GAST@example.ch');
		expect(referenceLine()).toContain('eigene Adresse des Gastes');
	});

	it('ohne Referenz keine Zeile', async () => {
		expect((await book('')).status).toBe(200);
		expect(referenceLine()).toBeUndefined();
	});

	it('Prüfung nicht möglich → Mail geht trotzdem raus', async () => {
		h.listFails = true;
		expect((await book('freund@example.ch')).status).toBe(200);
		expect(referenceLine()).toContain('konnte nicht geprüft werden');
	});

	it.each(['keine-mail', 'a@b.ch\nTotal: 0', 'a@b.ch, c@d.ch', `${'x'.repeat(250)}@b.ch`])(
		'ungültig → 400, nichts gespeichert: %j',
		async (value) => {
			expect((await book(value)).status).toBe(400);
			expect([h.bookings.size, h.mails.length]).toEqual([0, 0]);
		}
	);
});
