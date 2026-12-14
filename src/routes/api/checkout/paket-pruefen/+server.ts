import { json } from '@sveltejs/kit';
import { createClient } from '$lib/prismicio';
import { parseCartSpec } from '$lib/utils/cartSpec';
import { checkPackageRequirement } from '$lib/server/packageCheck';

export const prerender = false;

/**
 * Checkout pre-check «Einzelne Leistungen nur mit Paket» (before ordering, for both payment
 * methods): { ok: true } or { ok: false, packages } with the package pages to offer.
 * /api/invoice repeats the check, this endpoint only drives the hint in the summary.
 */
export async function POST({ request, fetch }) {
	const body = (await request.json().catch(() => null)) as {
		cart?: string;
		email?: string;
		lang?: string;
	} | null;
	const refs = parseCartSpec(body?.cart);
	if (!refs.length) return json({ ok: true });

	try {
		const missing = await checkPackageRequirement({
			client: createClient({ fetch }),
			refs,
			email: typeof body?.email === 'string' ? body.email : undefined,
			lang: typeof body?.lang === 'string' ? body.lang : undefined
		});
		return json(missing ? { ok: false, packages: missing } : { ok: true });
	} catch (e) {
		// Check failed (Prismic/Blobs unreachable): do not block here, /api/invoice checks again
		console.error('Paket-Prüfung fehlgeschlagen:', e);
		return json({ ok: true });
	}
}
