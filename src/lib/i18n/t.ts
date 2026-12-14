/**
 * Translation lookup for server and browser. Texts come from translations.ts via the Vite plugin
 * (scripts/vite-plugin-i18n.js): the server has all languages, the browser only those loaded
 * with loadLanguages() (root +layout.ts, before rendering). Not loaded → German text.
 */
import { dicts, keys, loaders } from 'virtual:i18n';

type Dict = {
	texts: Record<string, string>;
	du?: Record<string, string>;
	ich?: Record<string, string>;
	duIch?: Record<string, string>;
};

const loaded = dicts as Record<string, Dict>;
const baseOf = (lang: string | null | undefined) => (lang || 'de').split('-')[0];

/** Loads the dictionaries of these languages (German always, as fallback). */
export async function loadLanguages(langs: (string | null | undefined)[]): Promise<void> {
	const bases = new Set(['de', ...langs.map(baseOf)]);
	await Promise.all(
		[...bases]
			.filter((b) => !loaded[b] && loaders[b])
			.map(async (b) => {
				loaded[b] = (await loaders[b]()).default as Dict;
			})
	);
}

/**
 * `du` = Settings «Anrede in Standardtexten» is «Du», `ich` = «Absender in Standardtexten» is «Ich»
 * → German variant (duForms / ichForms / duIchForms) where available
 */
export function t(key: string, lang: string, du = false, ich = false): string {
	if (import.meta.env.DEV && keys && !keys.has(key)) console.warn(`[i18n] Fehlender Key: "${key}"`);
	const base = baseOf(lang);
	const de = loaded.de;
	if (base === 'de' && (du || ich) && de) {
		// Du + Ich: combined form; key without Du form → Ich form; otherwise at least the Du form
		const variant =
			du && ich
				? (de.duIch?.[key] ?? (de.du?.[key] ? de.du[key] : de.ich?.[key]))
				: ich
					? de.ich?.[key]
					: de.du?.[key];
		if (variant) return variant;
	}
	return loaded[base]?.texts[key] ?? de?.texts[key] ?? key;
}
