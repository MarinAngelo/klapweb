import { json } from '@sveltejs/kit';
import { normalizeDomain } from '$lib/utils/domain';
import { domainStatus } from '$lib/server/domainCheck';

export const prerender = false;

/** Checkout «Gewünschter Domainname»: { domain, status: 'frei' | 'vergeben' | 'unbekannt' } */
export async function POST({ request, fetch }) {
	const body = (await request.json().catch(() => null)) as { domain?: string } | null;
	const domain = normalizeDomain(body?.domain);
	if (!domain) return json({ status: 'ungueltig' }, { status: 400 });
	return json({ domain, status: await domainStatus(domain, globalThis.fetch ?? fetch) });
}
