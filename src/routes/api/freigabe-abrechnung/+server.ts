/**
 * GET  /api/freigabe-abrechnung?id=…&token=…  (token = adminActionToken('freigabe-abrechnung', id))
 *   → HTML-Seite: Abrechnungsdetails + editierbarer Betrag + Freigabe-Button
 *
 * POST /api/freigabe-abrechnung?id=…&token=…
 *   → Speichert freigegebenen Betrag, sendet definitive Abrechnung an Mieter
 *     (bereits freigegeben: nur mit &resend=true erneut)
 */
import type { Cookies, RequestHandler } from '@sveltejs/kit';
import { t } from '$lib/i18n/t';
import {
	getRessourceBuchung,
	updateRessourceBuchung,
	type RessourceBuchung
} from '$lib/server/ressourceBuchungen';
import { listAnnahmenFuerBuchung, berechneCredits } from '$lib/server/aufgaben';
import { fetchExchangeRates } from '$lib/utils/exchangeRates.server';
import { env } from '$env/dynamic/private';
import { actionPage, html, operatorLang, type SafeHtml } from '$lib/server/actionPage';
import { adminActionToken, isAuthorizedAdminAction } from '$lib/server/adminAuth';
import { getMailFrom, getTextStyle } from '$lib/server/mailFrom';
import { finalBillingMail } from '$lib/server/ressourceMail';

function fmt(chf: number) {
	return new Intl.NumberFormat('de-CH', { style: 'currency', currency: 'CHF' }).format(chf);
}

function fmtEur(eur: number) {
	return new Intl.NumberFormat('de-CH', { style: 'currency', currency: 'EUR' }).format(eur);
}

function fmtDatum(iso: string) {
	const [y, m, d] = iso.split('-');
	return `${d}.${m}.${y}`;
}

/** Query string for links/forms on this page: id + action token (never the admin password) */
function authQuery(id: string): string {
	return `id=${encodeURIComponent(id)}&token=${adminActionToken('freigabe-abrechnung', id)}`;
}

type Page = (status: number, body: SafeHtml | string) => Response;

/** Shared by GET and POST: authorisation + booking, or the finished page (error, already done) */
async function open(
	url: URL,
	cookies: Cookies,
	fetch: typeof globalThis.fetch
): Promise<
	{ lang: string; page: Page; id: string; buchung: RessourceBuchung; resend: boolean } | Response
> {
	const lang = await operatorLang(fetch);
	const page: Page = (status, body) =>
		actionPage(status, lang, t('Abrechnung freigeben', lang), body);

	const id = url.searchParams.get('id') ?? '';
	if (!isAuthorizedAdminAction('freigabe-abrechnung', id, url, cookies)) {
		return page(403, t('Kein Zugriff', lang));
	}
	if (!id) return page(400, t('Buchungs-ID fehlt', lang));
	const buchung = await getRessourceBuchung(id).catch(() => null);
	if (!buchung) return page(404, t('Buchung nicht gefunden', lang));

	const resend = url.searchParams.get('resend') === 'true';
	if (buchung.status === 'abgerechnet' && !resend) {
		return page(
			200,
			html`
				<h1>${t('Diese Abrechnung wurde bereits freigegeben.', lang)}</h1>
				<p>
					<strong>${t('Freigegebener Betrag', lang)}:</strong> ${fmt(buchung.abrechnungBetrag ?? 0)}
				</p>
				<p>
					${t('Freigegeben am', lang)}:
					${buchung.abrechnungFreigegebenAt
						? new Date(buchung.abrechnungFreigegebenAt).toLocaleString('de-CH', {
								timeZone: 'Europe/Zurich'
							})
						: '–'}
				</p>
				<p>
					<a href="?${authQuery(id)}&resend=true">${t('Abrechnung erneut senden', lang)}</a>
				</p>
			`
		);
	}
	return { lang, page, id, buchung, resend };
}

// ── GET: Freigabe-Formular ─────────────────────────────────────────────────────
export const GET: RequestHandler = async ({ url, cookies, fetch }) => {
	const found = await open(url, cookies, fetch);
	if (found instanceof Response) return found;
	const { lang, page, id, buchung, resend } = found;

	const annahmen = await listAnnahmenFuerBuchung(id).catch(() => []);
	const erledigt = annahmen.filter((a) => a.status === 'erledigt');
	const creditsCHF = buchung.creditsCHF ?? erledigt.reduce((s, a) => s + berechneCredits(a), 0);
	const berechneterBetrag = Math.max(0, buchung.preisCHF - creditsCHF);
	const vorschlag = buchung.abrechnungBetrag ?? berechneterBetrag;
	const rates = await fetchExchangeRates('CHF', ['EUR']);
	const eurRate = rates.EUR;
	const vorschlagEur = eurRate ? Math.round(vorschlag * eurRate * 100) / 100 : null;

	return page(
		200,
		html`
			<h1>${t('Abrechnung freigeben', lang)}</h1>
			<h2>${buchung.ressourceName ?? buchung.ressourceUid}</h2>
			<p>
				<strong>${buchung.name ?? '–'}</strong>${buchung.email ? ` <${buchung.email}>` : ''}<br />
				${fmtDatum(buchung.von)} – ${fmtDatum(buchung.bis)} · ${t('Personen', lang)}:
				${buchung.personen}
			</p>

			<table>
				<tbody>
					<tr>
						<td>${t('Mietpreis', lang)}</td>
						<td class="amount">${fmt(buchung.preisCHF)}</td>
					</tr>
					${erledigt.length
						? erledigt.map(
								(a) =>
									html`<tr>
										<td>${a.aufgabeTitel}</td>
										<td class="amount">− ${fmt(berechneCredits(a))}</td>
									</tr>`
							)
						: html`<tr>
								<td colspan="2">(${t('keine erledigten Aufgaben', lang)})</td>
							</tr>`}
				</tbody>
				<tfoot>
					<tr>
						<td>${t('Berechnetes Total', lang)}</td>
						<td class="amount">${fmt(berechneterBetrag)}</td>
					</tr>
				</tfoot>
			</table>

			<form method="POST" action="?${authQuery(id)}${resend ? '&resend=true' : ''}">
				<fieldset>
					<legend>${t('Manuelle Korrektur', lang)}</legend>
					<label>
						${t('Freigegebener Betrag', lang)} (CHF)
						<input
							type="number"
							name="betrag"
							value="${vorschlag.toFixed(2)}"
							min="0"
							step="0.05"
							required
						/>
						<small
							>${vorschlagEur !== null && eurRate
								? `≈ ${fmtEur(vorschlagEur)} (1 CHF = ${eurRate.toFixed(4)} EUR, ${t('Tageskurs', lang)})`
								: t('EUR-Tageskurs momentan nicht verfügbar.', lang)}</small
						>
					</label>
					<label>
						${t('Interne Notiz (optional, erscheint nicht in der Mieter-Mail)', lang)}
						<textarea name="notiz" rows="3"></textarea>
					</label>
				</fieldset>
				<button type="submit">
					${resend
						? t('Abrechnung erneut senden', lang)
						: t('Freigeben und Abrechnung an Mieter senden', lang)}
				</button>
			</form>
		`
	);
};

// ── POST: Abrechnung freigeben ─────────────────────────────────────────────────
export const POST: RequestHandler = async ({ url, request, cookies, fetch }) => {
	const found = await open(url, cookies, fetch);
	if (found instanceof Response) return found;
	const { lang, page, id, buchung } = found;

	const formData = await request.formData();
	const betragRaw = formData.get('betrag');
	const notiz = (formData.get('notiz') as string | null)?.trim() || undefined;
	const betrag = betragRaw ? parseFloat(String(betragRaw)) : null;

	if (betrag === null || isNaN(betrag) || betrag < 0) {
		return page(400, t('Ungültiger Betrag', lang));
	}

	const rates = await fetchExchangeRates('CHF', ['EUR']);
	const eurRate = rates.EUR;
	const betragEur = eurRate ? Math.round(betrag * eurRate * 100) / 100 : null;

	// Buchung aktualisieren
	await updateRessourceBuchung(id, {
		status: 'abgerechnet',
		abrechnungBetrag: betrag,
		abrechnungFreigegebenAt: new Date().toISOString(),
		...(notiz ? ({ abrechnungsNotiz: notiz } as any) : {})
	});

	// ── Definitive Abrechnung an Mieter ───────────────────────────────────
	const resendKey = env.RESEND_API_KEY;
	const emailFrom = await getMailFrom();
	let mailGesendet = false;
	let mailFehler = '';

	if (resendKey && emailFrom && buchung.email) {
		const annahmen = await listAnnahmenFuerBuchung(id).catch(() => []);
		const erledigt = annahmen.filter((a) => a.status === 'erledigt');
		const creditsCHF = buchung.creditsCHF ?? erledigt.reduce((s, a) => s + berechneCredits(a), 0);

		try {
			const { Resend } = await import('resend');
			const resend = new Resend(resendKey);
			const { error: e } = await resend.emails.send({
				from: emailFrom,
				to: buchung.email,
				...finalBillingMail({
					...buchung,
					creditsCHF,
					aufgaben: erledigt.map((a) => ({ titel: a.aufgabeTitel, credits: berechneCredits(a) })),
					betrag,
					betragEur,
					eurRate: eurRate ?? null,
					style: await getTextStyle()
				})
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
			<h1>${t('Abrechnung freigegeben', lang)} ✓</h1>
			<p>
				<strong>${t('Betrag', lang)}:</strong> ${fmt(betrag)}${betragEur !== null
					? ` (≈ ${fmtEur(betragEur)}, ${t('Tageskurs', lang)})`
					: ''}
			</p>
			${notiz ? html`<p><strong>${t('Interne Notiz', lang)}:</strong> ${notiz}</p>` : ''}
			${!buchung.email
				? html`<p>${t('Keine E-Mail-Adresse hinterlegt.', lang)}</p>`
				: mailGesendet
					? html`<p>${t('E-Mail gesendet an', lang)}: <strong>${buchung.email}</strong></p>`
					: html`<p class="error">${t('E-Mail fehlgeschlagen', lang)}: ${mailFehler || '–'}</p>`}
		`
	);
};
