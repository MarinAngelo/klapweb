/**
 * Monthly payslips (Lohnabrechnungen) of assistants: PDF from the stored hours of a finished month,
 * mail with personal links (download + confirmation page), confirmation or discrepancy by the
 * assistant → mail to the operator.
 *
 * Store `assistenz`:
 *   lohn-<monat>              → { abrechnungen: Record<personId, LohnAbrechnung> }
 *   lohndatei-<id>            → PDF (encrypted, assistenzCrypto.encryptBytes)
 *   lohnlink-<sha256(token)>  → { monat, personId, id, expiresAt } (30 days)
 * The PDF contains AHV number and IBAN → never as mail attachment, never in logs.
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { env } from '$env/dynamic/private';
import {
	berechneMonat,
	datumCh,
	ferienProzent,
	formatAhvNr,
	isMonat,
	monatName,
	type Monat,
	type Person
} from '$lib/assistenz';
import { lohnPositionen, monatAbgeschlossen, type LohnAbrechnung } from '$lib/assistenzLohn';
import { getAssistenzStore, loadConfig, loadMonat } from '$lib/server/assistenz';
import { decryptBytes, encryptBytes } from '$lib/server/assistenzCrypto';
import { renderLohnPdf } from '$lib/server/assistenzLohnPdf';
import { lohnBeanstandetMail, lohnBestaetigtMail, lohnMail } from '$lib/server/assistenzMails';
import { getMailFrom, getNotifyTo, getTextStyle } from '$lib/server/mailFrom';

const LINK_DAYS = 30;
const MAX_BEANSTANDUNG = 2000;

const monatKey = (monat: Monat) => `lohn-${monat}`;
const fileKey = (id: string) => `lohndatei-${id}`;
const linkKey = (token: string) =>
	`lohnlink-${createHash('sha256').update(`lohn:${token}`).digest('hex')}`;

type LohnMonat = { abrechnungen: Record<string, LohnAbrechnung> };
type LohnLink = { monat: Monat; personId: string; id: string; expiresAt: string };

export const personName = (p: Person) =>
	[p.vorname, p.nachname].filter(Boolean).join(' ') || p.name;

/** IBAN in groups of four, e.g. CH93 0076 2011 6238 5295 7 */
const formatIban = (iban?: string) =>
	iban
		?.replace(/\s+/g, '')
		.toUpperCase()
		.replace(/(.{4})/g, '$1 ')
		.trim();

export async function loadLohnMonat(monat: Monat): Promise<Record<string, LohnAbrechnung>> {
	const stored = (await getAssistenzStore().get(monatKey(monat), {
		type: 'json'
	})) as LohnMonat | null;
	return stored?.abrechnungen ?? {};
}

async function updateAbrechnung(
	monat: Monat,
	personId: string,
	change: (a: LohnAbrechnung | undefined) => LohnAbrechnung | undefined
) {
	const abrechnungen = await loadLohnMonat(monat);
	const next = change(abrechnungen[personId]);
	if (next) abrechnungen[personId] = next;
	else delete abrechnungen[personId];
	await getAssistenzStore().setJSON(monatKey(monat), { abrechnungen } satisfies LohnMonat);
	return next;
}

export async function loadLohnFile(
	monat: Monat,
	personId: string
): Promise<{ abrechnung: LohnAbrechnung; data: Uint8Array } | null> {
	const abrechnung = (await loadLohnMonat(monat))[personId];
	if (!abrechnung) return null;
	const raw = await getAssistenzStore().get(fileKey(abrechnung.id), { type: 'arrayBuffer' });
	if (!raw) return null;
	return { abrechnung, data: decryptBytes(new Uint8Array(raw), `lohn:${abrechnung.id}`) };
}

/**
 * Creates the payslip of a person from the stored hours (replaces an earlier one of the month,
 * its links become invalid). Returns the payslip or an i18n error key.
 */
export async function createLohn(
	monat: Monat,
	personId: string
): Promise<{ abrechnung: LohnAbrechnung } | { error: string }> {
	if (!isMonat(monat) || !monatAbgeschlossen(monat)) {
		return { error: 'Lohnabrechnungen erst nach Ende des Monats.' };
	}
	const [config, daten] = await Promise.all([loadConfig(), loadMonat(monat)]);
	const resultat = berechneMonat(config, monat, daten);
	const zeile = resultat.zeilen.find((z) => z.person.id === personId);
	if (!zeile) return { error: 'Person nicht gefunden.' };
	if (zeile.leer) return { error: 'Für diesen Monat sind keine Stunden erfasst.' };
	if (!resultat.saetze) return { error: 'Für diesen Monat sind keine Stundensätze erfasst.' };

	const p = zeile.person;
	const ag = config.arbeitgeber ?? {};
	const pdf = await renderLohnPdf({
		absender: [ag.name ?? '', ag.adresse ?? '', '', [ag.plz, ag.ort].filter(Boolean).join(' ')],
		empfaenger: [
			p.anrede ?? '',
			personName(p),
			p.adresse ?? '',
			...(p.adresszusatz ? [p.adresszusatz] : []),
			'',
			[p.plz, p.ort].filter(Boolean).join(' ')
		],
		monat: monatName(monat),
		abrechnungsdatum: datumCh(new Date().toISOString().slice(0, 10)),
		ahvNr: p.ahvNr ? (formatAhvNr(p.ahvNr) ?? p.ahvNr) : undefined,
		positionen: lohnPositionen(zeile, resultat.saetze, ferienProzent(p, resultat.saetze)),
		netto: new Intl.NumberFormat('de-CH', { minimumFractionDigits: 2 }).format(zeile.netto),
		iban: formatIban(p.bank)
	});

	const abrechnung: LohnAbrechnung = {
		id: randomUUID().replace(/-/g, '').slice(0, 12),
		personId,
		monat,
		createdAt: new Date().toISOString(),
		fileName: `Lohnabrechnung_${monat}_${personName(p).replace(/[^\p{L}\p{N}_-]+/gu, '_')}.pdf`,
		brutto: zeile.brutto,
		netto: zeile.netto
	};
	const store = getAssistenzStore();
	const alt = (await loadLohnMonat(monat))[personId];
	const encrypted = encryptBytes(pdf, `lohn:${abrechnung.id}`);
	await store.set(fileKey(abrechnung.id), new Blob([Uint8Array.from(encrypted)]));
	await updateAbrechnung(monat, personId, () => abrechnung);
	// The earlier payslip of the month and its links are replaced
	if (alt) await store.delete(fileKey(alt.id));
	return { abrechnung };
}

/** Sends the links of the payslip to the person; i18n error key or null */
export async function sendLohn(
	monat: Monat,
	personId: string,
	origin: string,
	fetchFn?: typeof fetch
): Promise<string | null> {
	const config = await loadConfig();
	const person = config.personen.find((p) => p.id === personId);
	if (!person) return 'Person nicht gefunden.';
	if (!person.email) return 'Die Person hat keine E-Mail-Adresse.';
	const abrechnung = (await loadLohnMonat(monat))[personId];
	if (!abrechnung) return 'Lohnabrechnung nicht gefunden.';

	const resendKey = env.RESEND_API_KEY;
	const [from, style] = await Promise.all([getMailFrom(fetchFn), getTextStyle(fetchFn)]);
	if (!resendKey || !from) return 'E-Mail-Versand ist nicht eingerichtet.';

	const token = randomBytes(32).toString('base64url');
	const expiresAt = new Date(Date.now() + LINK_DAYS * 24 * 60 * 60_000);
	await getAssistenzStore().setJSON(linkKey(token), {
		monat,
		personId,
		id: abrechnung.id,
		expiresAt: expiresAt.toISOString()
	} satisfies LohnLink);

	const mail = lohnMail({
		name: personName(person),
		monat: monatName(monat),
		downloadLink: `${origin}/assistenz/lohn/${token}/pdf`,
		bestaetigenLink: `${origin}/assistenz/lohn/${token}`,
		gueltigBis: datumCh(expiresAt.toISOString().slice(0, 10)),
		arbeitgeber: config.arbeitgeber?.name,
		style
	});
	const { Resend } = await import('resend');
	const { error } = await new Resend(resendKey).emails.send({ from, to: person.email, ...mail });
	if (error) {
		console.error('[assistenz] Lohn-Mail fehlgeschlagen:', error);
		return 'Die E-Mail konnte nicht gesendet werden.';
	}
	await updateAbrechnung(monat, personId, (a) =>
		a && a.id === abrechnung.id
			? { ...a, sentAt: new Date().toISOString(), sentTo: person.email }
			: a
	);
	return null;
}

/**
 * Creates the payslips of `erstellen` and sends them to those with an e-mail address; sends the
 * existing payslips of `senden` without creating them again.
 * Errors per person as name + i18n key (translated by the page).
 */
export async function createAndSendLohn(
	monat: Monat,
	ids: { erstellen?: string[]; senden?: string[] },
	origin: string,
	fetchFn?: typeof fetch
): Promise<{ erstellt: number; gesendet: number; fehler: { name: string; error: string }[] }> {
	const config = await loadConfig();
	const result = { erstellt: 0, gesendet: 0, fehler: [] as { name: string; error: string }[] };
	const jobs = [
		...(ids.erstellen ?? []).map((id) => ({ id, erstellen: true })),
		...(ids.senden ?? []).map((id) => ({ id, erstellen: false }))
	];
	for (const { id: personId, erstellen } of jobs) {
		const person = config.personen.find((p) => p.id === personId);
		const name = person ? personName(person) : personId;
		if (erstellen) {
			const created = await createLohn(monat, personId);
			if ('error' in created) {
				result.fehler.push({ name, error: created.error });
				continue;
			}
			result.erstellt++;
		}
		if (!person?.email) {
			result.fehler.push({ name, error: 'Die Person hat keine E-Mail-Adresse.' });
			continue;
		}
		const sendError = await sendLohn(monat, personId, origin, fetchFn);
		if (sendError) result.fehler.push({ name, error: sendError });
		else result.gesendet++;
	}
	return result;
}

async function linkByToken(token: string): Promise<LohnLink | null> {
	if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return null;
	const link = (await getAssistenzStore().get(linkKey(token), { type: 'json' })) as LohnLink | null;
	return link && Date.parse(link.expiresAt) >= Date.now() ? link : null;
}

/** Link valid, but its payslip was replaced by a newer one (new mail with new links) */
export async function lohnErsetzt(token: string): Promise<boolean> {
	const link = await linkByToken(token);
	if (!link) return false;
	const abrechnung = (await loadLohnMonat(link.monat))[link.personId];
	return !!abrechnung && abrechnung.id !== link.id;
}

/** Payslip behind a link; null = unknown, expired or replaced by a newer one */
export async function lohnByToken(
	token: string
): Promise<{ abrechnung: LohnAbrechnung; name: string; monatLabel: string } | null> {
	const link = await linkByToken(token);
	if (!link) return null;
	const abrechnung = (await loadLohnMonat(link.monat))[link.personId];
	if (!abrechnung || abrechnung.id !== link.id) return null;
	const person = (await loadConfig()).personen.find((p) => p.id === link.personId);
	return {
		abrechnung,
		name: person ? personName(person) : '',
		monatLabel: monatName(link.monat)
	};
}

export async function lohnFileByToken(token: string) {
	const link = await linkByToken(token);
	if (!link) return null;
	const file = await loadLohnFile(link.monat, link.personId);
	return file && file.abrechnung.id === link.id ? file : null;
}

async function notify(
	mail: { subject: string; text: string; html?: string },
	fetchFn?: typeof fetch
) {
	const resendKey = env.RESEND_API_KEY;
	const [from, to] = await Promise.all([getMailFrom(fetchFn), getNotifyTo(fetchFn)]);
	if (!resendKey || !from || !to) return;
	const { Resend } = await import('resend');
	const { error } = await new Resend(resendKey).emails.send({ from, to, ...mail });
	if (error) console.error('[assistenz] Lohn-Benachrichtigung fehlgeschlagen:', error);
}

/** «Lohnabrechnung ist korrekt» (final); i18n error key or null */
export async function confirmLohn(
	token: string,
	origin: string,
	fetchFn?: typeof fetch
): Promise<string | null> {
	const found = await lohnByToken(token);
	if (!found) return 'Dieser Link ist ungültig oder abgelaufen.';
	const { abrechnung, name, monatLabel } = found;
	if (abrechnung.bestaetigtAt) return null;
	await updateAbrechnung(abrechnung.monat, abrechnung.personId, (a) =>
		a && a.id === abrechnung.id ? { ...a, bestaetigtAt: new Date().toISOString() } : a
	);
	await notify(
		lohnBestaetigtMail({
			name,
			monat: monatLabel,
			adminLink: `${origin}/admin/assistenz/${abrechnung.monat}`
		}),
		fetchFn
	);
	return null;
}

/** Discrepancy reported by the assistant; i18n error key or null */
export async function reportLohnIssue(
	token: string,
	raw: unknown,
	origin: string,
	fetchFn?: typeof fetch
): Promise<string | null> {
	const text = String(raw ?? '')
		.trim()
		.slice(0, MAX_BEANSTANDUNG);
	if (!text) return 'Bitte beschreiben, was nicht stimmt.';
	const found = await lohnByToken(token);
	if (!found) return 'Dieser Link ist ungültig oder abgelaufen.';
	const { abrechnung, name, monatLabel } = found;
	if (abrechnung.bestaetigtAt) return 'Diese Lohnabrechnung ist bereits bestätigt.';
	await updateAbrechnung(abrechnung.monat, abrechnung.personId, (a) =>
		a && a.id === abrechnung.id
			? { ...a, beanstandetAt: new Date().toISOString(), beanstandung: text }
			: a
	);
	await notify(
		lohnBeanstandetMail({
			name,
			monat: monatLabel,
			text,
			adminLink: `${origin}/admin/assistenz/${abrechnung.monat}`
		}),
		fetchFn
	);
	return null;
}
