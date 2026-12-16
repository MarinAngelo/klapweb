import { json } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { prismicWriteToken } from '$lib/prismicWriteToken.js';
import { isAdmin } from '$lib/server/adminAuth';
import * as prismic from '@prismicio/client';
import { repositoryName } from '$lib/prismicio';
import { presetFontNames } from '$lib/utils/presetFonts';
import { PAGE_GUTTERS } from '$lib/utils/pageGutter';

/** Curve groups: header bottom edge, footer top edge (each with _height/_amplitude/_waves/_start) */
const curveFields = ['header_bottom_curve', 'footer_top_curve'] as const;

const themeFields = [
	'page_bg_color',
	'page_color',
	'page_link_color',
	'page_link_hover_color',
	'page_button_color',
	'page_button_bg_color',
	'page_button_hover_color',
	'page_button_hover_bg_color',
	'preset_font',
	'page_gutter',
	'header_bg_color',
	'header_color',
	'header_link_color',
	'header_link_hover_color',
	'footer_bg_color',
	'footer_color',
	'footer_link_color',
	'footer_link_hover_color',
	'footer_top_curve_color',
	...curveFields.flatMap((curve) => [
		curve,
		`${curve}_height`,
		`${curve}_amplitude`,
		`${curve}_waves`,
		`${curve}_start`
	])
];

type ThemeValues = Record<string, boolean | number | string>;

function isValidColor(value: unknown): value is string {
	return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
}

function isValidValue(field: string, value: unknown): boolean {
	if (field === 'preset_font') return presetFontNames.includes(value as string);
	// '' = back to the standard margin
	if (field === 'page_gutter') return value === '' || Object.hasOwn(PAGE_GUTTERS, value as string);
	if (field.endsWith('_color')) return isValidColor(value);
	if ((curveFields as readonly string[]).includes(field)) return typeof value === 'boolean';
	if (field.endsWith('_start')) return value === '0' || value === 'Maximale Höhe';
	return typeof value === 'number' && Number.isFinite(value);
}

function validateValues(input: unknown): ThemeValues | null {
	if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
	const values: ThemeValues = {};
	for (const field of themeFields) {
		if (!(field in input)) continue;
		const value = (input as Record<string, unknown>)[field];
		if (!isValidValue(field, value)) return null;
		values[field] = value as never;
	}
	if (!Object.keys(values).length) return null;

	for (const curve of curveFields) {
		const height = values[`${curve}_height`] as number | undefined;
		const amplitude = values[`${curve}_amplitude`] as number | undefined;
		const waves = values[`${curve}_waves`] as number | undefined;
		if (height !== undefined && (height < 8 || height > 160)) return null;
		if (amplitude !== undefined && (amplitude < 0 || amplitude > 160)) return null;
		if (waves !== undefined && (waves < 1 || waves > 8)) return null;
		if (height !== undefined && amplitude !== undefined && amplitude > height) return null;
	}
	return values;
}

export const prerender = false;

export async function POST({ request, cookies }) {
	// Only for a logged-in admin (session cookie from /admin)
	if (!isAdmin(cookies)) {
		return json({ error: 'Nicht autorisiert.' }, { status: 401 });
	}
	const writeToken = prismicWriteToken(env, repositoryName);
	if (!writeToken) {
		return json({ error: 'PRISMIC_WRITE_TOKEN ist nicht konfiguriert.' }, { status: 503 });
	}

	const values = validateValues(await request.json().catch(() => null));
	if (!values) return json({ error: 'Ungültige Theme-Werte.' }, { status: 400 });

	try {
		const client = prismic.createWriteClient(repositoryName, {
			writeToken
		});
		const themes = await client.getAllByType('theme', { lang: '*' });
		const activeThemes = themes.filter((theme) => theme.data?.activ === true);
		if (!activeThemes.length) {
			return json({ error: 'Kein aktives Theme gefunden.' }, { status: 404 });
		}

		const migration = prismic.createMigration();
		for (const theme of activeThemes) {
			// Pass the title: without it the Migration API request carries no document name
			const title = String(theme.data?.theme_name || theme.uid || 'Theme');
			const document = migration.updateDocument(theme as never, title);
			// Empty select ('' = standard) is stored as null
			const data = { ...theme.data, ...values } as Record<string, unknown>;
			if (data.page_gutter === '') data.page_gutter = null;
			document.document.data = data as never;
		}
		await client.migrate(migration);
		// A font document («Schrift», page_font) wins over the preset font → tell the panel
		const fontDocumentWins =
			'preset_font' in values && activeThemes.some((t) => (t.data as any)?.page_font?.id);
		return json({ saved: true, documents: activeThemes.length, fontDocumentWins });
	} catch (error) {
		console.error('Prismic Theme konnte nicht gespeichert werden:', error);
		return json({ error: 'Prismic Theme konnte nicht gespeichert werden.' }, { status: 502 });
	}
}
