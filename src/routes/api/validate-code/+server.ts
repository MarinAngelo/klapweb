import type { RequestHandler } from '@sveltejs/kit';
import { createClient } from '$lib/prismicio';
import { checkDiscountCode } from '$lib/server/discountCodes';
import { loadDiscountCodes } from '$lib/server/discountCodeStore';

/**
 * Discount codes («Rabatt-Codes», admin /admin/rabatt-codes) for the input in the checkout and the
 * appointment booking (DiscountCodeInput.svelte). Prices are always recalculated by the server
 * that books / invoices — this endpoint only answers for the display.
 */
async function loadCodes(fetch: typeof globalThis.fetch) {
	// Prismic settings only for the transition (old group «Rabatt-Codes»)
	const settings = await createClient({ fetch })
		.getSingle('settings')
		.catch(() => null);
	return (await loadDiscountCodes(settings?.data as Record<string, unknown>)).codes;
}

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json' }
	});

/** Whether any code exists — the input is only shown then (never reveals the codes) */
export const GET: RequestHandler = async ({ fetch }) => {
	try {
		return json({ active: (await loadCodes(fetch)).length > 0 });
	} catch {
		return json({ active: false });
	}
};

export const POST: RequestHandler = async ({ request, fetch }) => {
	let code: string;
	try {
		({ code } = await request.json());
	} catch {
		return json({ error: 'Ungültige Anfrage' }, 400);
	}
	if (!code?.trim()) return json({ error: 'Kein Code angegeben' }, 400);

	try {
		const check = checkDiscountCode(await loadCodes(fetch), code);
		if (check.ok) return json({ discount: check.percent, code: check.code });
		return check.reason === 'expired'
			? json({ error: 'Abgelaufener Code' }, 410)
			: json({ error: 'Ungültiger Code' }, 404);
	} catch {
		return json({ error: 'Fehler beim Prüfen des Codes' }, 500);
	}
};
