import type { Actions, PageServerLoad } from './$types';
import { error, fail } from '@sveltejs/kit';
import { FEATURE_ASSISTENZ } from '$lib/server/features';
import { isValidPersonId, loadConfig } from '$lib/server/assistenz';
import {
	createVertrag,
	deleteVertragDoc,
	isValidDocId,
	listVertragDocs,
	parseAngaben,
	sendVertrag,
	uploadSigned
} from '$lib/server/assistenzVertrag';

export const prerender = false;

// Access: /admin/* is protected centrally in hooks.server.ts (admin session)
export const load: PageServerLoad = async ({ params }) => {
	if (!FEATURE_ASSISTENZ || !isValidPersonId(params.id)) throw error(404, 'Nicht gefunden');
	const config = await loadConfig();
	const person = config.personen.find((p) => p.id === params.id);
	if (!person) throw error(404, 'Nicht gefunden');
	const docs = await listVertragDocs(person.id);
	return {
		// Only what the page shows — no AHV number / IBAN to the browser
		person: {
			id: person.id,
			name: person.name,
			email: person.email ?? '',
			anstellung: person.anstellung ?? '',
			aktivAb: person.aktivAb ?? ''
		},
		docs: docs.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
		hatArbeitgeber: !!config.arbeitgeber?.name
	};
};

const personId = (params: { id: string }) => {
	if (!FEATURE_ASSISTENZ || !isValidPersonId(params.id)) throw error(404, 'Nicht gefunden');
	return params.id;
};

export const actions: Actions = {
	create: async ({ request, params, url, fetch }) => {
		const id = personId(params);
		const form = Object.fromEntries(await request.formData());
		const created = await createVertrag(id, parseAngaben(form));
		if ('error' in created) return fail(400, { error: created.error });
		if (form.senden !== 'on') return { done: 'erstellt' };
		const err = await sendVertrag(id, created.doc.id, url.origin, fetch);
		return err ? fail(400, { error: err }) : { done: 'gesendet' };
	},

	send: async ({ request, params, url, fetch }) => {
		const id = personId(params);
		const docId = (await request.formData()).get('docId');
		if (!isValidDocId(docId)) return fail(400, { error: 'Vertrag nicht gefunden.' });
		const err = await sendVertrag(id, docId, url.origin, fetch);
		return err ? fail(400, { error: err }) : { done: 'gesendet' };
	},

	upload: async ({ request, params }) => {
		const id = personId(params);
		const file = (await request.formData()).get('datei');
		if (!(file instanceof File)) return fail(400, { error: 'Bitte eine Datei wählen.' });
		const err = await uploadSigned(id, file);
		return err ? fail(400, { error: err }) : { done: 'hochgeladen' };
	},

	delete: async ({ request, params }) => {
		const id = personId(params);
		const docId = (await request.formData()).get('docId');
		if (!isValidDocId(docId)) return fail(400, { error: 'Vertrag nicht gefunden.' });
		await deleteVertragDoc(id, docId);
		return { done: 'geloescht' };
	}
};
