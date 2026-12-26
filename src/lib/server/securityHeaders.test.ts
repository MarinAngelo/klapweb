import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SECURITY_HEADERS, withSecurityHeaders } from './securityHeaders';

describe('Sicherheits-Header', () => {
	it('netlify.toml (vorgebaute Seiten) hat dieselben Werte', () => {
		const block = readFileSync('netlify.toml', 'utf8').split('[[headers]]')[1];
		expect(block).toContain('for = "/*"');
		const values = Object.fromEntries(
			[...block.matchAll(/^\s*([\w-]+) = "(.*)"$/gm)]
				.map((m) => [m[1], m[2]])
				.filter(([name]) => name !== 'for')
		);
		expect(values).toEqual(SECURITY_HEADERS);
	});

	it('setzt alle Header, eigene Werte der Route bleiben', () => {
		const res = withSecurityHeaders(
			new Response('x', { headers: { 'Content-Security-Policy': "default-src 'none'" } }),
			'/api/freigabe-aufgabe'
		);
		expect(res.headers.get('content-security-policy')).toBe("default-src 'none'");
		expect(res.headers.get('x-content-type-options')).toBe('nosniff');
		expect(res.headers.get('permissions-policy')).toContain('camera=()');
	});

	it.each([
		['/assistenz/lohn/[token]', 'same-origin'],
		['/termin-stornieren', 'same-origin'],
		['/konto', 'same-origin'],
		['/admin/kunden', 'same-origin'],
		['/[[lang=lang]]/[uid]', 'strict-origin-when-cross-origin'],
		['/kontobar', 'strict-origin-when-cross-origin'],
		[null, 'strict-origin-when-cross-origin']
	])('Herkunft auf %s: %s', (route, expected) => {
		const res = withSecurityHeaders(new Response(''), route);
		expect(res.headers.get('referrer-policy')).toBe(expected);
	});

	it('Slice Machine (localhost) nur im Dev-Server erlaubt', () => {
		const csp = (dev: boolean) =>
			withSecurityHeaders(new Response(''), '/', dev).headers.get('content-security-policy');
		expect(csp(true)).toContain('localhost');
		expect(csp(false)).not.toContain('localhost');
	});

	it('funktioniert mit schreibgeschützten Antworten (Weiterleitung)', () => {
		const res = withSecurityHeaders(Response.redirect('https://x.ch/a', 303), '/api/preview');
		expect([res.status, res.headers.get('location')]).toEqual([303, 'https://x.ch/a']);
		expect(res.headers.get('x-content-type-options')).toBe('nosniff');
	});
});
