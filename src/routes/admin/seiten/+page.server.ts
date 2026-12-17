import type { Actions, PageServerLoad } from './$types';
import { fail } from '@sveltejs/kit';
import { createClient } from '$lib/prismicio';
import { asText } from '@prismicio/client';
import {
	PAGE_PASSWORD_MIN_LENGTH,
	deletePagePassword,
	loadPagePassword,
	savePagePassword
} from '$lib/server/pagePassword';

export const prerender = false;

export const load: PageServerLoad = async ({ fetch }) => {
	const client = createClient({ fetch });

	// Alle Seiten mit password_protected = true laden
	const [allPages, settings] = await Promise.all([
		client.getAllByType('page', { lang: '*', pageSize: 100 }).catch(() => []),
		client.getSingle('settings', { lang: '*' }).catch(() => null)
	]);

	const protected_ = allPages
		.filter((p) => (p.data as any).password_protected === true)
		.map((p) => ({
			uid: p.uid,
			lang: p.lang,
			title: asText((p.data as any).title) || p.uid,
			id: p.id
		}));

	const settingsData = settings?.data as Record<string, unknown> | undefined;
	const password = await loadPagePassword(settingsData);

	return {
		pages: protected_,
		// Never the password itself — only where it comes from
		password: {
			source: password.source,
			updatedAt: password.updatedAt,
			// Old field still filled in Prismic (publicly readable) → must be emptied there
			prismicFilled: !!settingsData?.page_password
		},
		minLength: PAGE_PASSWORD_MIN_LENGTH
	};
};

export const actions: Actions = {
	save: async ({ request }) => {
		const form = await request.formData();
		const password = String(form.get('password') ?? '');
		const repeat = String(form.get('repeat') ?? '');
		if (password.length < PAGE_PASSWORD_MIN_LENGTH) {
			return fail(400, { error: 'Das Passwort ist zu kurz.' });
		}
		if (password !== repeat) {
			return fail(400, { error: 'Die Passwörter stimmen nicht überein.' });
		}
		try {
			await savePagePassword(password);
		} catch (error) {
			console.error('[seiten-passwort] Speichern fehlgeschlagen:', error);
			return fail(500, { error: 'Das Passwort konnte nicht gespeichert werden.' });
		}
		return { saved: true };
	},

	remove: async () => {
		try {
			await deletePagePassword();
		} catch (error) {
			console.error('[seiten-passwort] Entfernen fehlgeschlagen:', error);
			return fail(500, { error: 'Das Passwort konnte nicht entfernt werden.' });
		}
		return { removed: true };
	}
};
