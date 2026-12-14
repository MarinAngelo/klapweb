import { json } from '@sveltejs/kit';
import { verifyCheckoutCode } from '$lib/server/checkoutCode';

export const prerender = false;

/** Checkout step 2: correct code → stored data of the customer for the form */
export async function POST({ request }) {
	const body = (await request.json().catch(() => null)) as { email?: string; code?: string } | null;
	const email = typeof body?.email === 'string' ? body.email : '';
	const code = typeof body?.code === 'string' ? body.code.replace(/\s/g, '') : '';
	if (!email || !/^\d{6}$/.test(code)) return json({ ok: false }, { status: 400 });

	try {
		const data = await verifyCheckoutCode(email, code);
		return data ? json({ ok: true, data }) : json({ ok: false }, { status: 403 });
	} catch (e) {
		console.error('Checkout-Daten fehlgeschlagen:', e);
		return json({ ok: false }, { status: 500 });
	}
}
