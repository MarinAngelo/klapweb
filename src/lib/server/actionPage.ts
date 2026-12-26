/**
 * Small HTML pages behind the action links in operator e-mails (/api/bestaetige-buchung,
 * /api/freigabe-aufgabe, /api/freigabe-abrechnung).
 *
 * - Markup only via html`…`: every value is escaped (names, addresses and tasks come from visitors)
 * - GET only shows the details, the action runs on POST: mail scanners open links automatically
 */
import { createClient } from '$lib/prismicio';
import { getMainLang } from '$lib/server/prerenderEntries';

const ENTITIES: Record<string, string> = {
	'&': '&amp;',
	'<': '&lt;',
	'>': '&gt;',
	'"': '&quot;',
	"'": '&#39;'
};

/** Markup created by html`…` (the only values inserted without escaping) */
export class SafeHtml {
	constructor(readonly markup: string) {}
}

function toMarkup(value: unknown): string {
	if (value === null || value === undefined || value === false) return '';
	if (value instanceof SafeHtml) return value.markup;
	if (Array.isArray(value)) return value.map(toMarkup).join('');
	return String(value).replace(/[&<>"']/g, (c) => ENTITIES[c]);
}

/** Tagged template: escapes every value except nested html`…` (also in arrays) */
export function html(strings: TemplateStringsArray, ...values: unknown[]): SafeHtml {
	return new SafeHtml(strings.reduce((out, part, i) => out + toMarkup(values[i - 1]) + part));
}

/** Language of the operator pages = main language of the website (like the admin) */
export async function operatorLang(fetch: typeof globalThis.fetch): Promise<string> {
	return getMainLang(createClient({ fetch })).catch(() => 'de-ch');
}

const STYLE = `
	body { font-family: sans-serif; padding: 2rem; max-width: 640px; margin: 0 auto; line-height: 1.6; color: #222; }
	h1 { font-size: 1.4rem; margin-bottom: .25rem; }
	h2 { font-size: 1.1rem; color: #555; font-weight: normal; margin-top: 0; }
	table { width: 100%; border-collapse: collapse; margin: 1.25rem 0; }
	td { padding: .4rem .5rem; border-bottom: 1px solid #eee; }
	td.amount { text-align: right; }
	tfoot td { padding-top: .6rem; border-top: 2px solid #333; font-weight: 700; }
	fieldset { border: 1px solid #ddd; border-radius: 6px; padding: 1rem 1.25rem; margin: 1.25rem 0; }
	legend { font-weight: 600; padding: 0 .4rem; }
	label { display: block; margin-bottom: .75rem; font-size: .9rem; }
	input[type=number], textarea { display: block; width: 100%; margin-top: .25rem; padding: .5rem; border: 1px solid #ccc; border-radius: 4px; font-size: 1rem; box-sizing: border-box; }
	button { padding: .7rem 1.5rem; background: #1e2d5a; color: #fff; border: none; border-radius: 6px; font-size: 1rem; cursor: pointer; }
	button:is(:hover, :focus-visible) { background: #2a3f7a; }
	a { color: #1e2d5a; }
	.error { color: #b00020; }
	.debug { margin-top: 1.5rem; font-size: .8rem; color: #666; font-family: monospace; }
`;

export function actionPage(
	status: number,
	lang: string,
	title: string,
	body: SafeHtml | string
): Response {
	const page = html`<!doctype html>
		<html lang="${lang}">
			<head>
				<meta charset="utf-8" />
				<meta name="viewport" content="width=device-width,initial-scale=1" />
				<title>${title}</title>
				<style>
					${new SafeHtml(STYLE)}
				</style>
			</head>
			<body>
				${body}
			</body>
		</html>`;
	return new Response(page.markup, {
		status,
		headers: {
			'Content-Type': 'text/html; charset=utf-8',
			// Second line of defence: no scripts at all, forms only to this website
			'Content-Security-Policy':
				"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
			'X-Content-Type-Options': 'nosniff',
			// The URL contains the action token. Not «no-referrer»: the browser would then send
			// «Origin: null» with the form and SvelteKit rejects the POST
			'Referrer-Policy': 'same-origin',
			'Cache-Control': 'no-store',
			'X-Robots-Tag': 'noindex'
		}
	});
}
