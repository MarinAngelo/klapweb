import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BlobsServer } from '@netlify/blobs/server';
import { blobAccess } from './blobAccess.js';

const h = vi.hoisted(() => ({ env: {} as Record<string, string | undefined> }));
vi.mock('$env/dynamic/private', () => ({ env: h.env }));

const SITE = 'site-a';
const URLS = { edgeURL: 'https://edge', uncachedEdgeURL: 'https://uncached' };
const context = (value: object) => ({
	NETLIFY_BLOBS_CONTEXT: Buffer.from(JSON.stringify(value)).toString('base64')
});
const issued = context({ siteID: SITE, token: 'kurz', ...URLS });
const personal = { NETLIFY_SITE_ID: SITE, NETLIFY_TOKEN: 'persoenlich' };

describe('blobAccess', () => {
	it('Zugang von Netlify hat Vorrang vor dem persönlichen Token', () => {
		expect(blobAccess(personal, issued)).toEqual({
			source: 'netlify',
			credentials: { siteID: SITE, token: 'kurz', ...URLS }
		});
	});

	it('funktioniert ganz ohne NETLIFY_TOKEN und NETLIFY_SITE_ID', () => {
		expect(blobAccess({}, issued)?.source).toBe('netlify');
	});

	it.each([
		['kein Zugang von Netlify', {}],
		['unlesbar', { NETLIFY_BLOBS_CONTEXT: 'kaputt' }],
		// connectLambda / older functions: reads could be up to 60 s old
		['ohne uncachedEdgeURL', context({ siteID: SITE, token: 'x', edgeURL: 'https://edge' })],
		['NETLIFY_SITE_ID zeigt auf eine andere Site', context({ siteID: 'b', token: 'x', ...URLS })],
		['netlify dev (leerer lokaler Speicher)', { ...issued, NETLIFY_DEV: 'true' }]
	])('Rückfall auf den Token: %s', (_, runtime) => {
		expect(blobAccess(personal, runtime)).toEqual({
			source: 'token',
			credentials: { siteID: SITE, token: 'persoenlich' }
		});
	});

	it('nichts eingerichtet → null', () => {
		expect(blobAccess({}, {})).toBe(null);
		expect(blobAccess({ NETLIFY_SITE_ID: SITE }, {})).toBe(null);
	});
});

describe('getBlobStore mit dem Zugang von Netlify (lokaler Blobs-Server)', () => {
	let server: BlobsServer;
	let directory: string;
	let url: string;

	beforeAll(async () => {
		directory = await mkdtemp(join(tmpdir(), 'blobs-'));
		server = new BlobsServer({ directory, token: 'kurz' });
		url = `http://localhost:${(await server.start()).port}`;
	});
	afterAll(async () => {
		vi.unstubAllEnvs();
		await server.stop();
		await rm(directory, { recursive: true, force: true });
	});
	beforeEach(() => {
		const value = context({ siteID: SITE, token: 'kurz', edgeURL: url, uncachedEdgeURL: url });
		vi.stubEnv('NETLIFY_BLOBS_CONTEXT', value.NETLIFY_BLOBS_CONTEXT);
	});

	it('schreiben, lesen, auflisten, löschen', async () => {
		const { getBlobStore, blobAccessSource } = await import('./server/blobStore');
		expect(blobAccessSource()).toBe('netlify');
		const store = getBlobStore('probe');
		await store.setJSON('ordner/eins', { wert: 1 });
		expect(await store.get('ordner/eins', { type: 'json' })).toEqual({ wert: 1 });
		expect((await store.list({ prefix: 'ordner/' })).blobs.map((b) => b.key)).toEqual([
			'ordner/eins'
		]);
		await store.delete('ordner/eins');
		expect(await store.get('ordner/eins')).toBe(null);
	});

	it('nimmt bei jedem Aufruf den aktuellen Zugang', async () => {
		const { getBlobStore } = await import('./server/blobStore');
		vi.stubEnv('NETLIFY_BLOBS_CONTEXT', '');
		expect(() => getBlobStore('probe')).toThrow('fehlt');
	});
});
