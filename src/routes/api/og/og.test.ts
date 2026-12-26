import { expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ html: '' }));
vi.mock('$lib/server/publicFetch', () => ({
	BlockedTargetError: class extends Error {},
	publicFetch: async (url: string) => ({
		ok: true,
		status: 200,
		url,
		contentType: 'text/html',
		data: new TextEncoder().encode(h.html),
		tooLarge: false
	})
}));
import { GET } from './+server';

const load = async (html: string, target: string) => {
	h.html = html;
	return (await GET({ url: new URL(`https://x.ch/api/og?url=${target}`) } as any)).json();
};
const proxied = (url: string) => `/api/og-proxy?url=${encodeURIComponent(url)}`;

it('«&amp;» in Bildadresse und Titel wird gelesen', async () => {
	const data = await load(
		'<meta property="og:image" content="https://a.ch/i?w=1&amp;h=2&#38;q=3"><title>A &amp; B &#x27;C&#39;</title>',
		'https://a.ch/'
	);
	expect(data).toEqual({ image: proxied('https://a.ch/i?w=1&h=2&q=3'), title: "A & B 'C'" });
});

it('relative Bildadresse, doppelt kodiertes «&» nur einmal gelesen', async () => {
	const data = await load(
		'<meta property="og:image" content="/i.jpg?x=&amp;amp;"><title>T</title>',
		'https://b.ch/seite/'
	);
	expect(data.image).toBe(proxied('https://b.ch/i.jpg?x=&amp;'));
});
