/**
 * /api/bestaetige-buchung?id=…&token=…  (token = adminActionToken('bestaetige-buchung', id))
 *
 * GET:  zeigt die Buchungsanfrage mit Knopf (nie beim Öffnen bestätigen: Mail-Scanner öffnen Links)
 * POST: bestätigt die Anfrage und sendet die Bestätigungsmail an den Mieter
 *       (&resend=true: nur die Mail erneut senden, Status bleibt)
 *
 * Tokens im CMS-Mailtext: {{Name}}, {{Ressource}}, {{RessourceUid}},
 *   {{Anreise}}, {{Abreise}}, {{Nächte}}, {{Personen}}, {{Zimmer}}, {{Total}}, {{Buchungsreferenz}}
 */
import type { Cookies, RequestHandler } from '@sveltejs/kit';
import { t } from '$lib/i18n/t';
import { loadMailTheme } from '$lib/mailLayout.js';
import { loadVariablesData, mailVariables } from '$lib/variables.js';
import {
	getRessourceBuchung,
	updateRessourceBuchungStatus,
	type RessourceBuchung
} from '$lib/server/ressourceBuchungen';
import { createClient } from '$lib/prismicio';
import { maybeSendAnkunftsErinnerung } from '$lib/server/reminderMail';
import { env } from '$env/dynamic/private';
import { actionPage, html, operatorLang, type SafeHtml } from '$lib/server/actionPage';
import { adminActionToken, isAuthorizedAdminAction } from '$lib/server/adminAuth';
import {
	confirmationGuestMail,
	getRessourceDocForBooking,
	type CmsMailContext
} from '$lib/server/ressourceMail';
import { getMailFrom, getTextStyle } from '$lib/server/mailFrom';

type Page = (status: number, body: SafeHtml | string) => Response;

/** Link/form target on this page: id + action token (never the admin password) */
function actionUrl(id: string, resend: boolean): string {
	const token = adminActionToken('bestaetige-buchung', id);
	return `?id=${encodeURIComponent(id)}&token=${token}${resend ? '&resend=true' : ''}`;
}

/** Shared by GET and POST: authorisation + booking, or the finished error page */
async function open(
	url: URL,
	cookies: Cookies,
	fetch: typeof globalThis.fetch
): Promise<{ lang: string; page: Page; booking: RessourceBuchung } | Response> {
	const lang = await operatorLang(fetch);
	const page: Page = (status, body) =>
		actionPage(status, lang, t('Buchung bestätigen', lang), body);

	const id = url.searchParams.get('id') ?? '';
	if (!isAuthorizedAdminAction('bestaetige-buchung', id, url, cookies)) {
		return page(403, t('Kein Zugriff', lang));
	}
	if (!id) return page(400, t('Buchungs-ID fehlt', lang));
	try {
		const booking = await getRessourceBuchung(id);
		return booking ? { lang, page, booking } : page(404, t('Buchung nicht gefunden', lang));
	} catch (e) {
		console.error('[bestaetige-buchung] Laden fehlgeschlagen:', e);
		return page(500, t('Die Buchung konnte nicht geladen werden.', lang));
	}
}

const details = (b: RessourceBuchung, lang: string) => html`
	<p>
		${t('Mieter', lang)}: ${b.name ?? '–'}${b.email ? ` (${b.email})` : ''}<br />
		${b.ressourceName ?? b.ressourceUid}<br />
		${t('Zeitraum', lang)}: ${b.von} – ${b.bis}
	</p>
`;

const alreadyConfirmed = (b: RessourceBuchung, lang: string) => html`
	<h1>${t('Diese Buchung wurde bereits bestätigt.', lang)}</h1>
	${details(b, lang)}
	<p>
		<a href="${actionUrl(b.id, true)}">${t('Bestätigungsmail erneut senden', lang)}</a>
	</p>
`;

export const GET: RequestHandler = async ({ url, fetch, cookies }) => {
	const found = await open(url, cookies, fetch);
	if (found instanceof Response) return found;
	const { lang, page, booking } = found;

	const confirmed = booking.status !== 'pending';
	const resend = confirmed && url.searchParams.get('resend') === 'true';
	if (confirmed && !resend) return page(200, alreadyConfirmed(booking, lang));

	return page(
		200,
		html`
			<h1>${t('Buchung bestätigen', lang)}</h1>
			${details(booking, lang)}
			<form method="POST" action="${actionUrl(booking.id, resend)}">
				<button type="submit">
					${resend
						? t('Bestätigungsmail erneut senden', lang)
						: t('Bestätigen und Mail an Mieter senden', lang)}
				</button>
			</form>
		`
	);
};

export const POST: RequestHandler = async ({ url, fetch, cookies }) => {
	const found = await open(url, cookies, fetch);
	if (found instanceof Response) return found;
	const { lang, page } = found;
	let buchung = found.booking;

	if (buchung.status !== 'pending') {
		// Clicked twice, or already further (checked in …): never reset the status
		if (url.searchParams.get('resend') !== 'true') {
			return page(200, alreadyConfirmed(buchung, lang));
		}
	} else {
		try {
			buchung = await updateRessourceBuchungStatus(buchung.id, 'confirmed');
		} catch (e) {
			console.error('[bestaetige-buchung] Bestätigen fehlgeschlagen:', e);
			return page(500, t('Die Buchung konnte nicht bestätigt werden.', lang));
		}
	}

	// Ankunftserinnerung sofort senden wenn Ankunft < 48h
	await maybeSendAnkunftsErinnerung(buchung, fetch).catch(console.error);

	// ── CMS-Template in der Buchungssprache laden (Fallback: Hauptsprache) ───
	// Standard texts: Du/Sie, Wir/Ich, greeting, closing from the settings
	const cms: CmsMailContext = { doc: null, vars: {}, theme: null, style: await getTextStyle() };
	let cmsDebug = '';
	try {
		const client = createClient({ fetch });
		const [doc, variablesData, theme] = await Promise.all([
			getRessourceDocForBooking(client, buchung),
			loadVariablesData(client),
			loadMailTheme(client, buchung.lang)
		]);
		cms.doc = doc.data as Record<string, any>;
		cms.vars = mailVariables(variablesData, buchung.lang);
		cms.theme = theme;
		cmsDebug = `Prismic OK — uid=${buchung.ressourceUid}, lang=${doc.lang}, betreff="${cms.doc.buchungsbestaetigung_betreff?.trim() || '(leer)'}", text.length=${cms.doc.buchungsbestaetigung_text?.length ?? 0}`;
	} catch (err) {
		cmsDebug = `Prismic Fehler: ${err}`;
	}
	const mail = confirmationGuestMail(buchung, cms);

	// ── Mail senden ───────────────────────────────────────────────────────────
	const resendKey = env.RESEND_API_KEY;
	const emailFrom = await getMailFrom();
	let mailGesendet = false;
	let mailFehler = '';

	if (resendKey && emailFrom && buchung.email) {
		try {
			const { Resend } = await import('resend');
			const { error: e } = await new Resend(resendKey).emails.send({
				from: emailFrom,
				to: buchung.email,
				subject: mail.subject,
				...(mail.html ? { html: mail.html } : { text: mail.text })
			});
			if (e) {
				mailFehler = JSON.stringify(e);
			} else {
				mailGesendet = true;
			}
		} catch (e) {
			mailFehler = String(e);
		}
	}

	return page(
		200,
		html`
			<h1>${t('Buchung bestätigt', lang)} ✓</h1>
			${details(buchung, lang)}
			${!buchung.email
				? html`<p>${t('Keine E-Mail-Adresse hinterlegt.', lang)}</p>`
				: !resendKey || !emailFrom
					? html`<p class="error">
							${t('Der E-Mail-Versand ist nicht eingerichtet. Es wurde keine Mail gesendet.', lang)}
						</p>`
					: mailGesendet
						? html`<p>${t('E-Mail gesendet an', lang)}: <strong>${buchung.email}</strong></p>`
						: html`<p class="error">${t('E-Mail fehlgeschlagen', lang)}: ${mailFehler || '–'}</p>`}
			<p class="debug">CMS: ${cmsDebug}</p>
		`
	);
};
