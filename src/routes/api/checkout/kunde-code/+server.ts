import { json } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { createClient } from '$lib/prismicio';
import { loadMailTheme } from '$lib/mailLayout.js';
import { createCheckoutCode, CHECKOUT_CODE_MINUTES } from '$lib/server/checkoutCode';
import { checkoutCodeMail } from '$lib/server/invoiceMails';
import { getMailFrom, getTextStyle } from '$lib/server/mailFrom';
import { invoiceSettingsFrom } from '$lib/server/invoicing/settings';
import { isRateLimited } from '$lib/server/rateLimit';

export const prerender = false;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Checkout step 1: mails a code if the address belongs to a known customer.
 * Always answers { ok: true } — nobody learns whether an address is known (the limit of requests
 * counts known and unknown addresses alike).
 */
export async function POST({ request, fetch, getClientAddress }) {
	const body = (await request.json().catch(() => null)) as { email?: string } | null;
	const email = typeof body?.email === 'string' ? body.email.trim() : '';
	if (!EMAIL.test(email)) return json({ ok: false, error: 'invalid_email' }, { status: 400 });
	if (await isRateLimited('kunde_code', getClientAddress())) {
		return json({ ok: false, error: 'rate_limit' }, { status: 429 });
	}

	try {
		const code = await createCheckoutCode(email);
		const resendKey = env.RESEND_API_KEY;
		const from = await getMailFrom();
		if (code && resendKey && from) {
			const client = createClient({ fetch });
			const settings = await client.getSingle('settings').catch(() => null);
			const mail = checkoutCodeMail({
				code,
				minutes: CHECKOUT_CODE_MINUTES,
				companyName: invoiceSettingsFrom((settings?.data ?? {}) as Record<string, unknown>).name,
				style: await getTextStyle(),
				theme: await loadMailTheme(client).catch(() => null)
			});
			const { Resend } = await import('resend');
			const { error } = await new Resend(resendKey).emails.send({ from, to: email, ...mail });
			if (error) console.error('Checkout-Code: E-Mail fehlgeschlagen:', error);
		}
	} catch (e) {
		console.error('Checkout-Code fehlgeschlagen:', e);
	}
	return json({ ok: true });
}
