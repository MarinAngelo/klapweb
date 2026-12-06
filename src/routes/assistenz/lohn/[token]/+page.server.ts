import type { Actions, PageServerLoad } from './$types';
import { error, fail } from '@sveltejs/kit';
import { FEATURE_ASSISTENZ } from '$lib/server/features';
import { confirmLohn, lohnByToken, lohnErsetzt, reportLohnIssue } from '$lib/server/assistenzLohn';
import { lohnStatus } from '$lib/assistenzLohn';

export const prerender = false;

/**
 * Confirmation page of a payslip (link in the mail to the assistant). Confirming or reporting a
 * discrepancy only by button (POST): mail scanners that open links beforehand change nothing.
 * No AHV number or IBAN on the page (only in the PDF).
 */
export const load: PageServerLoad = async ({ params, setHeaders }) => {
	if (!FEATURE_ASSISTENZ) throw error(404, 'Nicht gefunden');
	setHeaders({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
	const found = await lohnByToken(params.token);
	if (!found) {
		return { valid: false as const, ersetzt: await lohnErsetzt(params.token), no_index: true };
	}
	const { abrechnung, name, monatLabel } = found;
	return {
		valid: true as const,
		no_index: true,
		name,
		monat: monatLabel,
		netto: abrechnung.netto,
		status: lohnStatus(abrechnung),
		bestaetigtAt: abrechnung.bestaetigtAt ?? null,
		beanstandung: abrechnung.beanstandung ?? ''
	};
};

export const actions: Actions = {
	bestaetigen: async ({ params, url, fetch }) => {
		if (!FEATURE_ASSISTENZ) throw error(404, 'Nicht gefunden');
		const err = await confirmLohn(params.token, url.origin, fetch);
		return err ? fail(400, { error: err }) : { done: 'bestaetigt' as const };
	},
	melden: async ({ params, request, url, fetch }) => {
		if (!FEATURE_ASSISTENZ) throw error(404, 'Nicht gefunden');
		const text = (await request.formData()).get('text');
		const err = await reportLohnIssue(params.token, text, url.origin, fetch);
		return err
			? fail(400, { error: err, text: String(text ?? '') })
			: { done: 'gemeldet' as const };
	}
};
