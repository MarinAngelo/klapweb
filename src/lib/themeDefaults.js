/**
 * Standard colours of the website when the active Prismic theme leaves a field empty.
 * Must match the defaults in `:root` of src/app.css (--page-color, --page-bg-color,
 * --page-link-color, --header-color, --header-bg-color, --page-font) — change both together.
 *
 * Used where CSS variables are not available, e.g. the HTML part of e-mails (mailLayout.js).
 * Plain JS without aliases: also imported by netlify/functions/send-reminders.ts.
 */
export const THEME_DEFAULTS = {
	pageColor: '#5f5fab',
	pageBgColor: '#c7c9fe',
	pageLinkColor: '#26683c',
	headerColor: '#cfcefe',
	headerBgColor: '#302f78',
	pageFont: 'Jura'
};
