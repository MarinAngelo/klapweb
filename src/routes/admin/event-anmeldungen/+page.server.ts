import type { PageServerLoad, Actions } from './$types';
import { fail } from '@sveltejs/kit';
import { listEventRegistrations, deleteEventRegistration } from '$lib/server/eventRegistrations';
import { createClient } from '$lib/prismicio';

export const prerender = false;

export const load: PageServerLoad = async ({ fetch }) => {
	const registrations = await listEventRegistrations().catch(() => []);

	// Event-Daten (start_date) für alle vorkommenden UIDs laden
	const uids = [...new Set(registrations.map((r) => r.eventUid))];
	const eventDates: Record<string, { start: string | null; end: string | null }> = {};
	if (uids.length > 0) {
		const client = createClient({ fetch });
		await Promise.all(
			uids.map(async (uid) => {
				try {
					const doc = await client.getByUID('event', uid);
					const d = doc.data as Record<string, unknown>;
					eventDates[uid] = {
						start: (d.start_date as string | null) ?? null,
						end: (d.end_date as string | null) ?? null
					};
				} catch {
					eventDates[uid] = { start: null, end: null };
				}
			})
		);
	}

	return { registrations, eventDates };
};

export const actions: Actions = {
	delete: async ({ request }) => {
		const form = await request.formData();
		const id = form.get('id') as string;
		if (id) await deleteEventRegistration(id);
		return { ok: true };
	},

	/** Bulk actions (AdminBulkActions): action + ids (JSON); only «delete» */
	bulk: async ({ request }) => {
		const form = await request.formData();
		let ids: unknown = [];
		try {
			ids = JSON.parse(String(form.get('ids') ?? '[]'));
		} catch {
			return fail(400, { bulkError: 'Ungültige Auswahl' });
		}
		const known = new Set((await listEventRegistrations()).map((r) => r.id));
		const valid = Array.isArray(ids)
			? [...new Set(ids.filter((id): id is string => typeof id === 'string' && known.has(id)))]
			: [];
		if (!valid.length) return fail(400, { bulkError: 'Keine Einträge ausgewählt' });
		if (form.get('action') !== 'delete') return fail(400, { bulkError: 'Unbekannte Aktion' });
		await Promise.all(valid.map((id) => deleteEventRegistration(id)));
		return { bulkDeleted: valid.length };
	}
};
