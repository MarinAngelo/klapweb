/**
 * /api/freigabe-aufgabe?id=…&token=…  (token = adminActionToken('freigabe-aufgabe', id))
 * Link wird dem Betreiber per E-Mail zugestellt.
 *
 * GET:  zeigt die Aufgaben-Annahme mit Knopf (nie beim Öffnen freigeben: Mail-Scanner öffnen Links)
 * POST: gibt die Annahme frei und sendet die Bestätigungsmail an den Nutzer
 */
import type { Cookies, RequestHandler } from '@sveltejs/kit';
import { t } from '$lib/i18n/t';
import { getAnnahme, updateAnnahme, type AufgabeAnnahme } from '$lib/server/aufgaben';
import { env } from '$env/dynamic/private';
import { actionPage, html, operatorLang, type SafeHtml } from '$lib/server/actionPage';
import { adminActionToken, isAuthorizedAdminAction } from '$lib/server/adminAuth';
import { getMailFrom, getTextStyle } from '$lib/server/mailFrom';
import { createClient } from '$lib/prismicio';
import { loadMailTheme } from '$lib/mailLayout.js';
import { taskConfirmedMail } from '$lib/server/aufgabenMails';

type Page = (status: number, body: SafeHtml | string) => Response;

/** Shared by GET and POST: authorisation + open task, or the finished page (error, already done) */
async function open(
	url: URL,
	cookies: Cookies,
	fetch: typeof globalThis.fetch
): Promise<{ lang: string; page: Page; id: string; annahme: AufgabeAnnahme } | Response> {
	const lang = await operatorLang(fetch);
	const page: Page = (status, body) => actionPage(status, lang, t('Aufgabe freigeben', lang), body);

	const id = url.searchParams.get('id') ?? '';
	if (!isAuthorizedAdminAction('freigabe-aufgabe', id, url, cookies)) {
		return page(403, t('Kein Zugriff', lang));
	}
	if (!id) return page(400, t('Annahme-ID fehlt', lang));

	let annahme: AufgabeAnnahme | null;
	try {
		annahme = await getAnnahme(id);
	} catch (e) {
		console.error('[freigabe-aufgabe] Laden fehlgeschlagen:', e);
		return page(500, t('Die Aufgabe konnte nicht geladen werden.', lang));
	}
	if (!annahme) return page(404, t('Annahme nicht gefunden', lang));
	// Also «abgegeben»: releasing again would set the task back
	if (annahme.status !== 'angenommen') {
		return page(
			200,
			html`<h1>${t('Diese Aufgabe wurde bereits freigegeben.', lang)}</h1>
				${details(annahme, lang)}`
		);
	}
	return { lang, page, id, annahme };
}

const details = (a: AufgabeAnnahme, lang: string) => html`
	<p>
		${t('Aufgabe', lang)}: ${a.aufgabeTitel}<br />
		${t('Name', lang)}: ${a.name}${a.email ? ` (${a.email})` : ''}
	</p>
`;

export const GET: RequestHandler = async ({ url, cookies, fetch }) => {
	const found = await open(url, cookies, fetch);
	if (found instanceof Response) return found;
	const { lang, page, id, annahme } = found;
	const action = `?id=${encodeURIComponent(id)}&token=${adminActionToken('freigabe-aufgabe', id)}`;
	return page(
		200,
		html`
			<h1>${t('Aufgabe freigeben', lang)}</h1>
			${details(annahme, lang)}
			<form method="POST" action="${action}">
				<button type="submit">${t('Freigeben und Bestätigungsmail senden', lang)}</button>
			</form>
		`
	);
};

export const POST: RequestHandler = async ({ url, cookies, fetch }) => {
	const found = await open(url, cookies, fetch);
	if (found instanceof Response) return found;
	const { lang, page, id, annahme } = found;

	try {
		await updateAnnahme(id, {
			status: 'annahme_bestaetigt',
			bestaetgtAt: new Date().toISOString()
		});
	} catch (e) {
		console.error('[freigabe-aufgabe] Freigeben fehlgeschlagen:', e);
		return page(500, t('Die Aufgabe konnte nicht freigegeben werden.', lang));
	}

	const resendKey = env.RESEND_API_KEY;
	const emailFrom = await getMailFrom();
	let mailSent = false;

	if (resendKey && emailFrom && annahme.email) {
		const mail = taskConfirmedMail({
			titel: annahme.aufgabeTitel,
			name: annahme.name,
			creditTyp: annahme.creditTyp,
			creditBetrag: annahme.creditBetrag,
			buchungId: annahme.buchungId,
			style: await getTextStyle(),
			theme: await loadMailTheme(createClient({ fetch })).catch(() => null)
		});
		// Awaited: the function may be frozen right after the response (serverless)
		try {
			const { Resend } = await import('resend');
			const { error: e } = await new Resend(resendKey).emails.send({
				from: emailFrom,
				to: annahme.email,
				...mail
			});
			if (e) console.error('Freigabe-Mail fehlgeschlagen:', e);
			else mailSent = true;
		} catch (e) {
			console.error('Freigabe-Mail fehlgeschlagen:', e);
		}
	}

	return page(
		200,
		html`
			<h1>${t('Aufgabe freigegeben', lang)} ✓</h1>
			${details(annahme, lang)}
			${!annahme.email
				? html`<p>${t('Keine E-Mail-Adresse hinterlegt.', lang)}</p>`
				: mailSent
					? html`<p>${t('E-Mail gesendet an', lang)}: <strong>${annahme.email}</strong></p>`
					: html`<p class="error">${t('E-Mail fehlgeschlagen', lang)}</p>`}
		`
	);
};
