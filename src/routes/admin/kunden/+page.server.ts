import type { PageServerLoad, Actions } from './$types';
import { error, fail } from '@sveltejs/kit';
import { listCustomers, deleteCustomer, saveCustomer, updateCustomer } from '$lib/server/customers';
import { createClient } from '$lib/prismicio';
import { FEATURE_ECOMMERCE, FEATURE_KUNDENVERWALTUNG } from '$lib/server/features';

type Language = { id: string; name: string };

/** Languages defined in the Prismic repository (master language first) */
async function loadLanguages(fetch: typeof globalThis.fetch): Promise<Language[]> {
	try {
		const repo = await createClient({ fetch }).getRepository();
		return [...repo.languages]
			.sort((a: any, b: any) => Number(b.is_master === true) - Number(a.is_master === true))
			.map((l: any) => ({ id: l.id, name: l.name }));
	} catch (e) {
		console.error('Prismic-Sprachen konnten nicht geladen werden:', e);
		return [];
	}
}

export const prerender = false;

export const load: PageServerLoad = async ({ fetch }) => {
	if (!FEATURE_KUNDENVERWALTUNG) throw error(404, 'Nicht gefunden');

	let customers: Awaited<ReturnType<typeof listCustomers>> = [];
	let blobError: string | null = null;
	const languagesPromise = loadLanguages(fetch);
	try {
		customers = await listCustomers();
	} catch (e) {
		blobError = e instanceof Error ? e.message : String(e);
		console.error('listCustomers fehlgeschlagen:', e);
	}
	// Column «Hat ein Paket» only with online shop (setting «Einzelne Leistungen nur mit Paket»)
	return {
		customers,
		blobError,
		languages: await languagesPromise,
		showPackage: FEATURE_ECOMMERCE
	};
};

export const actions: Actions = {
	create: async ({ request, fetch }) => {
		if (!FEATURE_KUNDENVERWALTUNG) throw error(404, 'Nicht gefunden');

		const form = await request.formData();
		const languages = await loadLanguages(fetch);
		const lang = String(form.get('lang') ?? '');

		try {
			await saveCustomer({
				date: new Date().toISOString(),
				paymentMethod: 'manuell',
				service: (form.get('service') as string) || 'Manuell erfasst',
				amount: null,
				currency: 'CHF',
				vorname: form.get('vorname') as string,
				nachname: form.get('nachname') as string,
				firma: (form.get('firma') as string) || undefined,
				email: (form.get('email') as string) || undefined,
				adresse: (form.get('adresse') as string) || undefined,
				plz: (form.get('plz') as string) || undefined,
				ort: (form.get('ort') as string) || undefined,
				land: (form.get('land') as string) || undefined,
				// Only Prismic locales are accepted
				lang: languages.some((l) => l.id === lang) ? lang : undefined
			});

			return { success: true };
		} catch (e) {
			console.error('Kunde erstellen fehlgeschlagen:', e);
			throw error(500, 'Kunde konnte nicht erstellt werden');
		}
	},

	setLang: async ({ request, fetch }) => {
		if (!FEATURE_KUNDENVERWALTUNG) throw error(404, 'Nicht gefunden');

		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		const lang = String(form.get('lang') ?? '');
		const languages = await loadLanguages(fetch);
		if (!id) return fail(400, { error: 'Kunde fehlt' });
		if (lang && !languages.some((l) => l.id === lang)) {
			return fail(400, { error: 'Unbekannte Sprache' });
		}
		try {
			await updateCustomer(id, { lang: lang || undefined });
		} catch (e) {
			console.error('Sprache speichern fehlgeschlagen:', e);
			return fail(500, { error: 'Sprache konnte nicht gespeichert werden' });
		}
		return { success: true };
	},

	// Edit contact and address of a customer (e-mail must stay unique)
	update: async ({ request }) => {
		if (!FEATURE_KUNDENVERWALTUNG) throw error(404, 'Nicht gefunden');
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		const value = (name: string) =>
			String(form.get(name) ?? '')
				.trim()
				.slice(0, 300) || undefined;
		const email = value('email');
		if (!id || !value('vorname') || !value('nachname')) {
			return fail(400, { error: 'Vorname und Nachname angeben' });
		}
		if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
			return fail(400, { error: 'Bitte gültige E-Mail eingeben' });
		}
		const all = await listCustomers();
		if (email && all.some((c) => c.id !== id && c.email?.toLowerCase() === email.toLowerCase())) {
			return fail(400, { error: 'Diese E-Mail gehört bereits zu einem anderen Kunden' });
		}
		try {
			await updateCustomer(id, {
				vorname: value('vorname'),
				nachname: value('nachname'),
				firma: value('firma'),
				email,
				tel: value('tel'),
				adresse: value('adresse'),
				plz: value('plz'),
				ort: value('ort'),
				land: value('land')
			});
		} catch (e) {
			console.error('Kunde speichern fehlgeschlagen:', e);
			return fail(500, { error: 'Konnte nicht gespeichert werden' });
		}
		return { success: true };
	},

	// CMS access of the customer's website (completion mail of a first package order); never a password
	setCms: async ({ request }) => {
		if (!FEATURE_KUNDENVERWALTUNG) throw error(404, 'Nicht gefunden');
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		if (!id) return fail(400, { error: 'Kunde fehlt' });
		const value = (name: string) =>
			String(form.get(name) ?? '')
				.trim()
				.slice(0, 300) || undefined;
		try {
			await updateCustomer(id, { cmsUrl: value('cmsUrl'), cmsUsername: value('cmsUsername') });
		} catch (e) {
			console.error('CMS-Zugang speichern fehlgeschlagen:', e);
			return fail(500, { error: 'Konnte nicht gespeichert werden' });
		}
		return { success: true };
	},

	// «Hat ein Paket»: customers who bought a package before the shop (src/lib/server/packageCheck.ts)
	setPackage: async ({ request }) => {
		if (!FEATURE_KUNDENVERWALTUNG) throw error(404, 'Nicht gefunden');

		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		if (!id) return fail(400, { error: 'Kunde fehlt' });
		try {
			await updateCustomer(id, { hasPackage: form.get('hasPackage') === 'on' });
		} catch (e) {
			console.error('Paket speichern fehlgeschlagen:', e);
			return fail(500, { error: 'Konnte nicht gespeichert werden' });
		}
		return { success: true };
	},

	delete: async ({ request }) => {
		if (!FEATURE_KUNDENVERWALTUNG) throw error(404, 'Nicht gefunden');

		const form = await request.formData();
		const id = form.get('id');
		if (typeof id === 'string' && id) {
			await deleteCustomer(id);
		}
	},

	deleteAll: async () => {
		if (!FEATURE_KUNDENVERWALTUNG) throw error(404, 'Nicht gefunden');
		const all = await listCustomers();
		await Promise.all(all.map((c) => deleteCustomer(c.id)));
		return { ok: true };
	}
};
