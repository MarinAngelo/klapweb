import { loadLanguages } from '$lib/i18n/t';
import type { LayoutLoad } from './$types';

// Translations: the browser loads only the needed language(s) before rendering ($lib/i18n/t.ts).
// Several languages active → all of them (language switcher, remembered language on other pages)
export const load: LayoutLoad = async ({ data }) => {
	const d = (data ?? {}) as { lang?: string; locales?: string[]; isMultilangActive?: boolean };
	await loadLanguages(d.isMultilangActive ? [d.lang, ...(d.locales ?? [])] : [d.lang]);
	return data;
};
