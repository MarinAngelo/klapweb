import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { brotliCompressSync, deflateSync, gzipSync } from 'node:zlib';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ dns: {} as Record<string, string[]>, lookups: [] as string[] }));

vi.mock('node:dns', async (original) => {
	const actual = (await original()) as typeof import('node:dns');
	const lookup = (name: string, _: unknown, cb: any) => {
		h.lookups.push(name);
		const list = h.dns[name];
		if (!list) return cb(new Error('ENOTFOUND'));
		cb(
			null,
			list.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }))
		);
	};
	return { ...actual, lookup, default: { ...actual, lookup } };
});

import { BlockedTargetError, isPublicAddress, publicFetch } from './publicFetch';
import * as og from '../../routes/api/og/+server';
import * as proxy from '../../routes/api/og-proxy/+server';
import * as favicon from '../../routes/api/favicon/+server';

let server: http.Server;
let port = 0;
const hits: string[] = [];
const routes: Record<string, (res: http.ServerResponse) => void> = {
	'/ok': (res) => res.end('hallo'),
	'/gzip': (res) => res.writeHead(200, { 'Content-Encoding': 'gzip' }).end(gzipSync('hallo')),
	'/br': (res) => res.writeHead(200, { 'Content-Encoding': 'br' }).end(brotliCompressSync('hallo')),
	'/deflate': (res) =>
		res.writeHead(200, { 'Content-Encoding': 'deflate' }).end(deflateSync('hallo')),
	'/bomb': (res) =>
		res.writeHead(200, { 'Content-Encoding': 'gzip' }).end(gzipSync(Buffer.alloc(20_000_000))),
	'/relative': (res) => res.writeHead(302, { Location: '/ok' }).end(),
	'/loop': (res) => res.writeHead(302, { Location: '/loop' }).end(),
	'/metadata': (res) => res.writeHead(302, { Location: 'http://169.254.169.254/latest' }).end(),
	'/intern': (res) => res.writeHead(302, { Location: `http://intern.test:${port}/ok` }).end(),
	'/file': (res) => res.writeHead(302, { Location: 'file:///etc/passwd' }).end(),
	'/hang': () => {},
	'/hang-body': (res) => void res.write('x')
};

beforeAll(async () => {
	server = http.createServer((req, res) => {
		hits.push(req.url!);
		(routes[req.url!] ?? ((r) => r.writeHead(404).end('nein')))(res);
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	port = (server.address() as AddressInfo).port;
});
afterAll(() => {
	server.closeAllConnections();
	server.close();
});
beforeEach(() => {
	hits.length = h.lookups.length = 0;
	h.dns = {
		'public.test': ['127.0.0.1'],
		'intern.test': ['127.0.0.2'],
		'gemischt.test': ['93.184.215.14', '10.0.0.1'],
		'v6.test': ['::1'],
		'meta.test': ['169.254.169.254']
	};
});

/** The local test server plays the public internet, 127.0.0.2 an internal address */
const policy = { address: (a: string) => a === '127.0.0.1', port: () => true };
const load = (path: string, options = {}) =>
	publicFetch(`http://public.test:${port}${path}`, {
		timeoutMs: 2000,
		maxBytes: 1000,
		policy,
		...options
	});
const text = (data: Uint8Array) => new TextDecoder().decode(data);

describe('isPublicAddress', () => {
	it.each(['93.184.215.14', '1.1.1.1', '172.32.0.1', '100.128.0.1', '2606:4700::1111'])(
		'öffentlich: %s',
		(a) => expect(isPublicAddress(a)).toBe(true)
	);
	it.each([
		'0.0.0.0',
		'10.1.2.3',
		'100.64.0.1',
		'127.0.0.1',
		'169.254.169.254',
		'172.16.0.1',
		'172.31.255.255',
		'192.168.1.1',
		'224.0.0.1',
		'255.255.255.255',
		'::',
		'::1',
		'::ffff:127.0.0.1',
		'::ffff:7f00:1',
		'64:ff9b::7f00:1',
		'fc00::1',
		'fd12::1',
		'fe80::1',
		'ff02::1',
		'2002:7f00:1::',
		'2001:db8::1',
		'localhost',
		''
	])('intern: %s', (a) => expect(isPublicAddress(a)).toBe(false));
});

describe('publicFetch', () => {
	it.each(['/ok', '/gzip', '/br', '/deflate', '/relative'])('lädt %s', async (path) => {
		const res = await load(path);
		expect([res.ok, text(res.data), res.tooLarge]).toEqual([true, 'hallo', false]);
		if (path === '/relative') expect(res.url).toBe(`http://public.test:${port}/ok`);
	});

	it('Fehler der Website → ok false', async () => {
		expect(await load('/fehlt')).toMatchObject({ ok: false, status: 404 });
	});

	it.each(['/metadata', '/intern', '/file'])(
		'Weiterleitung auf interne Adresse gesperrt: %s',
		async (path) => {
			await expect(load(path)).rejects.toBeInstanceOf(BlockedTargetError);
			expect(hits).toEqual([path]);
		}
	);

	it.each([
		'http://intern.test/',
		'http://gemischt.test/',
		'http://v6.test/',
		'https://meta.test/',
		'http://127.0.0.1/',
		'http://2130706433/',
		'http://0x7f.1/',
		'http://[::1]/',
		'http://[::ffff:10.0.0.1]/',
		'http://93.184.215.14:8080/',
		'http://user:pw@93.184.215.14/',
		'ftp://93.184.215.14/'
	])('gesperrt: %s', async (url) => {
		await expect(publicFetch(url, { timeoutMs: 1000, maxBytes: 10 })).rejects.toBeInstanceOf(
			BlockedTargetError
		);
	});

	it('zu gross: leer bzw. abgeschnitten, auch komprimiert', async () => {
		const res = await load('/bomb');
		expect([res.tooLarge, res.data.length]).toEqual([true, 0]);
		expect((await load('/bomb', { truncate: true })).data.length).toBe(1000);
	});

	it.each(['/hang', '/hang-body'])('Zeitlimit gilt für alles: %s', async (path) => {
		const start = Date.now();
		await expect(load(path, { timeoutMs: 200 })).rejects.toThrow();
		expect(Date.now() - start).toBeLessThan(1500);
	});

	it('Endlosschleife bricht ab', async () => {
		await expect(load('/loop')).rejects.toThrow('Too many redirects');
		expect(hits).toHaveLength(6);
	});
});

describe('Endpunkte', () => {
	const call = async (handler: any, query: string) =>
		handler.GET({ url: new URL(`https://x.ch/api/x?${query}`) });

	it('interne Ziele: keine Daten', async () => {
		const target = encodeURIComponent('http://meta.test/latest');
		expect(await (await call(og, `url=${target}`)).json()).toEqual({ image: null, title: null });
		expect(h.lookups).toEqual(['meta.test']); // no further attempts
		expect((await call(proxy, `url=${target}`)).status).toBe(403);
		expect((await call(proxy, 'url=quatsch')).status).toBe(400);
		expect((await call(favicon, 'domain=meta.test')).status).toBe(404);
		expect((await call(favicon, 'domain=127.0.0.1')).status).toBe(400);
	});
});
