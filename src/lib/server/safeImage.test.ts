import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ photos: new Map<string, Uint8Array>(), updated: 0 }));

vi.mock('$env/dynamic/private', () => ({ env: { NETLIFY_SITE_ID: 'x', NETLIFY_TOKEN: 'x' } }));
vi.mock('$lib/server/blobStore', () => ({
	getBlobStore: () => ({
		set: async (key: string, data: ArrayBuffer) => void h.photos.set(key, new Uint8Array(data)),
		get: async (key: string) => h.photos.get(key)?.slice().buffer ?? null
	})
}));
vi.mock('$lib/server/aufgaben', () => ({
	getAnnahme: async () => ({ id: 'a1', status: 'angenommen' }),
	updateAnnahme: async () => void h.updated++
}));

import { readLimited, safeImageType } from './safeImage';
import * as proxy from '../../routes/api/og-proxy/+server';
import * as photo from '../../routes/api/aufgabe-foto/+server';

const bytes = (...b: (number | string)[]) =>
	new Uint8Array(
		b.flatMap((x) => (typeof x === 'number' ? [x] : [...x].map((c) => c.charCodeAt(0))))
	);
const JPEG = bytes(0xff, 0xd8, 0xff, 0xe0, 'rest');
const PNG = bytes(0x89, 'PNG\r\n', 0x1a, '\n', 'rest');
const WEBP = bytes('RIFF', 1, 2, 3, 4, 'WEBPVP8 ');
const SVG = bytes('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const BAD = {
	SVG,
	'SVG mit XML-Kopf': bytes('<?xml version="1.0"?><svg/>'),
	HTML: bytes('<!doctype html><script>alert(1)</script>'),
	GIF: bytes('GIF89a....'),
	'RIFF ohne WEBP': bytes('RIFF', 1, 2, 3, 4, 'WAVEfmt '),
	leer: new Uint8Array(),
	kurz: bytes(0xff, 0xd8)
};
const GOOD = { 'image/jpeg': JPEG, 'image/png': PNG, 'image/webp': WEBP };

function expectSafeHeaders(res: Response) {
	expect(res.headers.get('x-content-type-options')).toBe('nosniff');
	expect(res.headers.get('content-security-policy')).toContain('sandbox');
	expect(res.headers.get('cross-origin-resource-policy')).toBe('same-origin');
}

describe('safeImageType', () => {
	it.each(Object.entries(GOOD))('%s erkannt', (type, data) =>
		expect(safeImageType(data)).toBe(type)
	);
	it.each(Object.entries(BAD))('%s abgelehnt', (_, data) => expect(safeImageType(data)).toBeNull());
});

describe('readLimited', () => {
	it('stops at the limit, also without Content-Length', async () => {
		const stream = () =>
			new Response(
				new ReadableStream({
					pull: (c) => c.enqueue(new Uint8Array(10))
				})
			);
		expect(await readLimited(stream(), 100)).toBeNull();
		expect(await readLimited(new Response(JPEG), 100)).toEqual(JPEG);
	});
});

describe('/api/og-proxy', () => {
	const get = (data: Uint8Array, type: string) => {
		vi.stubGlobal(
			'fetch',
			async () => new Response(data as BodyInit, { headers: { 'Content-Type': type } })
		);
		return proxy.GET({
			url: new URL('https://x.ch/api/og-proxy?url=https://example.com/a')
		} as any);
	};

	it.each(Object.entries(GOOD))('%s wird ausgeliefert', async (type, data) => {
		// Wrong declared type: the content counts
		const res = await get(data, 'image/svg+xml');
		expect(res.status).toBe(200);
		expect(res.headers.get('content-type')).toBe(type);
		expect(new Uint8Array(await res.arrayBuffer())).toEqual(data);
		expectSafeHeaders(res);
	});

	it.each(Object.entries(BAD))('%s wird abgelehnt', async (_, data) => {
		for (const type of ['image/svg+xml', 'image/png']) {
			const res = await get(data, type);
			expect(res.status).toBe(415);
			expect(await res.text()).toBe('');
		}
	});

	it('zu gross → 413', async () => {
		const big = new Uint8Array(8 * 1024 * 1024 + 1);
		big.set(JPEG);
		expect((await get(big, 'image/jpeg')).status).toBe(413);
	});
});

describe('/api/aufgabe-foto', () => {
	beforeEach(() => {
		h.photos.clear();
		h.updated = 0;
	});
	const upload = (data: Uint8Array, type: string) => {
		const body = new FormData();
		body.append('annahmeId', 'a1');
		body.append('art', 'vorher');
		body.append('file', new File([data as BlobPart], 'foto.png', { type }));
		return photo.POST({ request: new Request('https://x.ch/', { method: 'POST', body }) } as any);
	};
	const load = () =>
		photo.GET({ url: new URL('https://x.ch/api/aufgabe-foto?id=a1&art=vorher') } as any);

	it.each(Object.entries(GOOD))('%s: hochladen und anzeigen', async (type, data) => {
		expect((await upload(data, type)).status).toBe(200);
		const res = await load();
		expect(res.status).toBe(200);
		expect(res.headers.get('content-type')).toBe(type);
		expect(new Uint8Array(await res.arrayBuffer())).toEqual(data);
		expectSafeHeaders(res);
	});

	it.each(Object.entries(BAD))('%s als PNG getarnt: nicht gespeichert', async (_, data) => {
		expect((await upload(data, 'image/png')).status).toBe(400);
		expect([h.photos.size, h.updated]).toEqual([0, 0]);
	});

	it('früher gespeichertes SVG wird nicht mehr ausgeliefert', async () => {
		h.photos.set('a1/vorher', SVG);
		expect((await load()).status).toBe(404);
	});
});
