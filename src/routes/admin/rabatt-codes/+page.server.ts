import type { Actions, PageServerLoad } from './$types';
import { fail } from '@sveltejs/kit';
import { createClient } from '$lib/prismicio';
import { normalizeDiscountCodes, type DiscountCodeInputError } from '$lib/server/discountCodes';
import { loadDiscountCodes, saveDiscountCodes } from '$lib/server/discountCodeStore';

export const prerender = false;

// i18n keys of the input errors (row number is added by the page)
const ERRORS: Record<DiscountCodeInputError, string> = {
	empty_code: 'Code fehlt',
	percent: 'Rabatt muss zwischen 1 und 100 % liegen',
	date: 'Ungültiges Ablaufdatum',
	duplicate: 'Code kommt doppelt vor'
};

export const load: PageServerLoad = async ({ fetch }) => {
	// Prismic settings only for the transition (old group «Rabatt-Codes»)
	const settings = await createClient({ fetch })
		.getSingle('settings')
		.catch(() => null);
	const settingsData = settings?.data as Record<string, unknown> | undefined;
	try {
		const current = await loadDiscountCodes(settingsData);
		// Old timestamps → Swiss date for the date field
		const normalized = normalizeDiscountCodes(current.codes);
		return {
			codes: normalized.ok ? normalized.codes : current.codes,
			source: current.source,
			updatedAt: current.updatedAt,
			prismicFilled:
				Array.isArray(settingsData?.discount_codes) &&
				(settingsData.discount_codes as Array<{ code?: string }>).some((c) => c.code?.trim()),
			loadError: false
		};
	} catch (error) {
		console.error('[rabatt-codes] Speicher nicht erreichbar:', error);
		return { codes: [], source: null, updatedAt: null, prismicFilled: false, loadError: true };
	}
};

export const actions: Actions = {
	save: async ({ request }) => {
		const form = await request.formData();
		let rows: unknown;
		try {
			rows = JSON.parse(String(form.get('codes') ?? '[]'));
		} catch {
			return fail(400, { error: 'Ungültige Anfrage', row: null });
		}
		if (!Array.isArray(rows)) return fail(400, { error: 'Ungültige Anfrage', row: null });
		const result = normalizeDiscountCodes(rows);
		if (!result.ok) return fail(400, { error: ERRORS[result.error], row: result.row });
		try {
			await saveDiscountCodes(result.codes);
		} catch (error) {
			console.error('[rabatt-codes] Speichern fehlgeschlagen:', error);
			return fail(500, { error: 'Die Rabatt-Codes konnten nicht gespeichert werden.', row: null });
		}
		return { saved: true };
	}
};
