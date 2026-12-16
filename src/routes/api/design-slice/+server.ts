/**
 * Design Studio (KlapStudio) › «In Prismic speichern» for one content element (slice) of a page.
 *
 * The panel sends field API-IDs + values. Every field is checked against the slice model
 * (generated model.json of the active plan): only design fields (Color, Boolean, Select, Number)
 * of the slice's variation, with a value of the right type (null = empty the field).
 * The slice is found by its id in the page document.
 * Result lands in the «Migration Release» like every Migration API write.
 */
import { json } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { prismicWriteToken } from '$lib/prismicWriteToken.js';
import { isAdmin } from '$lib/server/adminAuth';
import * as prismic from '@prismicio/client';
import { repositoryName } from '$lib/prismicio';

export const prerender = false;

type ModelField = { type: string; config?: { options?: string[] } };
type SliceModel = {
	id: string;
	variations: { id: string; primary?: Record<string, ModelField> }[];
};

const models = new Map(
	Object.values(
		import.meta.glob<SliceModel>('/src/lib/slices/*/model.json', {
			eager: true,
			import: 'default'
		})
	).map((model) => [model.id, model] as const)
);

/** Value fits the field type (null empties the field) */
function validValue(field: ModelField, value: unknown): boolean {
	if (value === null) return field.type !== 'Boolean';
	switch (field.type) {
		case 'Color':
			return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
		case 'Boolean':
			return typeof value === 'boolean';
		case 'Select':
			return typeof value === 'string' && (field.config?.options ?? []).includes(value);
		case 'Number':
			return typeof value === 'number' && Number.isFinite(value);
		default:
			return false;
	}
}

type Body = { documentId?: unknown; sliceId?: unknown; fields?: unknown };

export async function POST({ request, cookies }) {
	// Only for a logged-in admin (session cookie from /admin)
	if (!isAdmin(cookies)) return json({ error: 'Nicht autorisiert.' }, { status: 401 });
	const writeToken = prismicWriteToken(env, repositoryName);
	if (!writeToken) {
		return json({ error: 'PRISMIC_WRITE_TOKEN ist nicht konfiguriert.' }, { status: 503 });
	}

	const body = (await request.json().catch(() => null)) as Body | null;
	const { documentId, sliceId, fields } = body ?? {};
	if (
		typeof documentId !== 'string' ||
		typeof sliceId !== 'string' ||
		!fields ||
		typeof fields !== 'object' ||
		Array.isArray(fields) ||
		!Object.keys(fields).length
	) {
		return json({ error: 'Ungültige Anfrage.' }, { status: 400 });
	}

	try {
		const client = prismic.createWriteClient(repositoryName, {
			writeToken
		});
		const doc = await client.getByID(documentId);
		const slices = ((doc.data as any)?.slices ?? []) as Array<{
			id?: string;
			slice_type: string;
			variation?: string;
			primary?: Record<string, unknown>;
		}>;
		const slice = slices.find((s) => s.id === sliceId);
		if (!slice?.primary) {
			return json({ error: 'Inhalts-Element nicht gefunden.' }, { status: 404 });
		}
		const variation = models
			.get(slice.slice_type)
			?.variations.find((v) => v.id === slice.variation);
		if (!variation) {
			return json({ error: 'Modell des Inhalts-Elements nicht gefunden.' }, { status: 422 });
		}

		for (const [key, value] of Object.entries(fields as Record<string, unknown>)) {
			const field = variation.primary?.[key];
			if (!field || !validValue(field, value)) {
				return json({ error: `Ungültiger Wert: ${key}` }, { status: 400 });
			}
		}
		Object.assign(slice.primary, fields);

		const migration = prismic.createMigration();
		// Title: without it the Migration API request carries no document name
		const title =
			prismic.asText((doc.data as any)?.title) ||
			(doc.data as any)?.meta_title ||
			doc.uid ||
			doc.id;
		const document = migration.updateDocument(doc as never, String(title));
		document.document.data = doc.data as never;
		await client.migrate(migration);
		return json({ saved: true, written: Object.keys(fields) });
	} catch (error) {
		console.error('Inhalts-Element konnte nicht gespeichert werden:', error);
		return json({ error: 'Inhalts-Element konnte nicht gespeichert werden.' }, { status: 502 });
	}
}
