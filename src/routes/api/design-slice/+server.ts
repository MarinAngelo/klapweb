/**
 * Design Studio (KlapStudio) › «In Prismic speichern» for one content element (slice) of a page.
 *
 * The panel sends roles (bg, text, button colours, font, gradient, blob, zoom); each role is
 * written to the first matching field the slice really has (e.g. text → text_color or color).
 * The slice is found by document id + slice type + occurrence of that type on the page.
 * Result lands in the «Migration Release» like every Migration API write.
 */
import { json } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { isAdmin } from '$lib/server/adminAuth';
import * as prismic from '@prismicio/client';
import { repositoryName } from '$lib/prismicio';
import { presetFontNames } from '$lib/utils/presetFonts';

export const prerender = false;

type Check = (value: unknown) => boolean;

const isColor: Check = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const inRange =
	(min: number, max: number): Check =>
	(v) =>
		typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const oneOf =
	(values: readonly string[]): Check =>
	(v) =>
		typeof v === 'string' && values.includes(v);

const ANGLES = ['0°', '45°', '90°', '135°', '180°', '225°', '270°', '315°'];

/** Role → candidate fields (first one present in the slice wins) + validation */
const ROLES: Record<string, { fields: string[]; check: Check }> = {
	bg: { fields: ['bg_color'], check: isColor },
	text: { fields: ['text_color', 'color'], check: isColor },
	btnColor: { fields: ['button_color'], check: isColor },
	btnBg: { fields: ['button_bg_color'], check: isColor },
	btnHover: { fields: ['button_hover_color'], check: isColor },
	btnHoverBg: { fields: ['button_hover_bg_color'], check: isColor },
	font: { fields: ['preset_font'], check: oneOf(presetFontNames) },
	zoomDesktop: { fields: ['text_zoom_desktop'], check: inRange(50, 300) },
	zoomMobile: { fields: ['text_zoom_mobile'], check: inRange(50, 300) },
	gradColor1: { fields: ['gradient_color_1'], check: isColor },
	gradOpacity1: { fields: ['gradient_opacity_1'], check: inRange(0, 1) },
	gradStop1: { fields: ['gradient_stop_1'], check: inRange(0, 100) },
	gradColor2: { fields: ['gradient_color_2'], check: isColor },
	gradOpacity2: { fields: ['gradient_opacity_2'], check: inRange(0, 1) },
	gradStop2: { fields: ['gradient_stop_2'], check: inRange(0, 100) },
	gradType: { fields: ['gradient_type'], check: oneOf(['Linear', 'Radial']) },
	gradAngle: { fields: ['gradient_angle'], check: oneOf(ANGLES) },
	blobScale: { fields: ['blob_scale'], check: inRange(50, 150) },
	blobX: { fields: ['blob_position_x'], check: inRange(0, 100) },
	blobY: { fields: ['blob_position_y'], check: inRange(0, 100) },
	blobRotation: { fields: ['blob_rotation'], check: inRange(-180, 180) }
};

type Body = {
	documentId?: unknown;
	sliceType?: unknown;
	occurrence?: unknown;
	values?: unknown;
};

export async function POST({ request, cookies }) {
	// Only for a logged-in admin (session cookie from /admin)
	if (!isAdmin(cookies)) return json({ error: 'Nicht autorisiert.' }, { status: 401 });
	if (!env.PRISMIC_WRITE_TOKEN) {
		return json({ error: 'PRISMIC_WRITE_TOKEN ist nicht konfiguriert.' }, { status: 503 });
	}

	const body = (await request.json().catch(() => null)) as Body | null;
	const { documentId, sliceType, occurrence, values } = body ?? {};
	if (
		typeof documentId !== 'string' ||
		typeof sliceType !== 'string' ||
		typeof occurrence !== 'number' ||
		!Number.isInteger(occurrence) ||
		occurrence < 0 ||
		!values ||
		typeof values !== 'object' ||
		Array.isArray(values)
	) {
		return json({ error: 'Ungültige Anfrage.' }, { status: 400 });
	}

	try {
		const client = prismic.createWriteClient(repositoryName, {
			writeToken: env.PRISMIC_WRITE_TOKEN
		});
		const doc = await client.getByID(documentId);
		const slices = ((doc.data as any)?.slices ?? []) as Array<{
			slice_type: string;
			primary?: Record<string, unknown>;
		}>;
		const slice = slices.filter((s) => s.slice_type === sliceType && s.primary)[occurrence];
		if (!slice?.primary) {
			return json({ error: 'Inhalts-Element nicht gefunden.' }, { status: 404 });
		}

		const written: string[] = [];
		const skipped: string[] = [];
		for (const [role, value] of Object.entries(values as Record<string, unknown>)) {
			const def = ROLES[role];
			if (!def || !def.check(value)) {
				return json({ error: `Ungültiger Wert: ${role}` }, { status: 400 });
			}
			const field = def.fields.find((f) => f in slice.primary!);
			if (!field) {
				skipped.push(role);
				continue;
			}
			slice.primary[field] = value;
			written.push(field);
		}
		if (!written.length)
			return json({ error: 'Keine passenden Felder.', skipped }, { status: 422 });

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
		return json({ saved: true, written, skipped });
	} catch (error) {
		console.error('Inhalts-Element konnte nicht gespeichert werden:', error);
		return json({ error: 'Inhalts-Element konnte nicht gespeichert werden.' }, { status: 502 });
	}
}
