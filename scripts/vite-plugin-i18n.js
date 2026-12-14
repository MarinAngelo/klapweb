/**
 * Translations per language (src/lib/i18n/translations.ts stays the only source).
 *
 * - `virtual:i18n` on the server: all languages at once (mails, SSR, cron work synchronously)
 * - `virtual:i18n` in the browser: only loaders → `virtual:i18n/<de|en|…>` as own chunks;
 *   the root +layout.ts loads the needed language(s) before rendering ($lib/i18n/t.ts)
 *
 * Per language only what differs from the key is stored (key = German text), German also carries
 * the Du/Ich forms. Editing translations.ts reloads the dev server page.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { transformWithEsbuild } from 'vite';

const FILE = resolve('src/lib/i18n/translations.ts');
const ID = 'virtual:i18n';
const RESOLVED = '\0' + ID;

async function readTranslations() {
	const { code } = await transformWithEsbuild(readFileSync(FILE, 'utf8'), FILE, { loader: 'ts' });
	// Timestamp comment: a changed file is a new module URL (no stale import cache)
	const url =
		'data:text/javascript;base64,' + Buffer.from(`${code}\n//${Date.now()}`).toString('base64');
	return import(url);
}

function buildDicts(data) {
	const entries = Object.entries(data.translations);
	const bases = new Set(entries.flatMap(([, e]) => Object.keys(e).map((l) => l.split('-')[0])));
	bases.add('de');
	const dicts = {};
	for (const base of bases) {
		const texts = {};
		for (const [key, entry] of entries) {
			const lang = Object.keys(entry).find((l) => l.startsWith(base));
			const value = lang ? entry[lang] : undefined;
			const german = entry['de-ch'] || key;
			// German: only values that differ from the key; others: also identical values when
			// the German text differs (otherwise the lookup would fall back to German)
			if (value && (value !== key || (base !== 'de' && german !== key))) texts[key] = value;
		}
		dicts[base] =
			base === 'de'
				? { texts, du: data.duForms, ich: data.ichForms, duIch: data.duIchForms }
				: { texts };
	}
	return { dicts, keys: entries.map(([key]) => key) };
}

export function i18nPlugin() {
	let cache = null;
	const load = async () => (cache ??= buildDicts(await readTranslations()));
	return {
		name: 'klap-i18n',
		resolveId(id) {
			if (id === ID || id.startsWith(ID + '/')) return '\0' + id;
		},
		async load(id, options) {
			if (!id.startsWith(RESOLVED)) return;
			this.addWatchFile(FILE);
			const { dicts, keys } = await load();
			if (id === RESOLVED) {
				if (options?.ssr) {
					return `export const dicts = ${JSON.stringify(dicts)};\nexport const keys = new Set(${JSON.stringify(keys)});\nexport const loaders = {};`;
				}
				const loaders = Object.keys(dicts)
					.map((b) => `${JSON.stringify(b)}: () => import(${JSON.stringify(`${ID}/${b}`)})`)
					.join(',\n');
				return `export const dicts = {};\nexport const keys = null;\nexport const loaders = {\n${loaders}\n};`;
			}
			const base = id.slice(RESOLVED.length + 1);
			return `export default ${JSON.stringify(dicts[base] ?? { texts: {} })};`;
		},
		handleHotUpdate({ file, server }) {
			if (resolve(file) !== FILE) return;
			cache = null;
			for (const mod of server.moduleGraph.idToModuleMap.values()) {
				if (mod.id?.startsWith(RESOLVED)) server.moduleGraph.invalidateModule(mod);
			}
			server.ws.send({ type: 'full-reload' });
			return [];
		}
	};
}
