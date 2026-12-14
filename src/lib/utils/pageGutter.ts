/**
 * Side margin of the page content («Seitenrand», theme field `page_gutter`) → CSS variable
 * `--page-gutter`. Used by Bounded (padding) and the mobile full-width pattern (negative margin).
 * Empty = 1.5rem (the former fixed px-6), so existing websites stay unchanged.
 * Shared by the server (+layout.server.ts, no flash) and the browser (themeUpdater, Design Studio).
 */
export const PAGE_GUTTER_DEFAULT = '1.5rem';

export const PAGE_GUTTERS: Record<string, string> = {
	Klein: '1.5rem',
	Mittel: 'clamp(2rem, 6vw, 3.5rem)',
	Gross: 'clamp(2.5rem, 9vw, 5rem)'
};

export function pageGutter(option: string | null | undefined): string {
	return PAGE_GUTTERS[option ?? ''] ?? PAGE_GUTTER_DEFAULT;
}
