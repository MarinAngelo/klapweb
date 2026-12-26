/**
 * Scheduled function: sends reminder emails.
 *
 * Runs daily at 08:00 UTC:
 *   → Ankunftserinnerung  (48h vor Anreise,   von = übermorgen)
 *   → Nach-Ankunft-Mail   (24h nach Ankunft,   von = gestern)
 * Runs daily at 20:00 UTC:
 *   → Abreiseerinnerung   (12h vor Abreise,    bis = morgen)
 *
 * After each guest email, a confirmation is sent to the operator («Benachrichtigungen an»).
 *
 * Reminders of appointment bookings (Terminbuchung): netlify/functions/termin-erinnerungen.ts
 *
 * Sender address: Prismic Settings → «Absender-E-Mail» (email_from_address); transition:
 * EMAIL_FROM_ADDRESS if the field is empty.
 *
 * Required env vars:
 *   Blobs access: src/lib/blobAccess.js
 *   RESEND_API_KEY                   – Email sending
 *   PRISMIC_REPOSITORY_NAME          – Prismic repo (default: from slicemachine.config.json)
 *
 * Optional:
 *   DOOR_CODE                        – Global fallback door code
 *   DOOR_CODE_<UID>                  – Per-resource code (UID uppercased, hyphens → underscores)
 *
 * Tokens supported in email text:
 *   {{Türcode}}, {{Name}}, {{Anreise}}, {{Abreise}}, {{Buchungsreferenz}}, {{Messenger-Apps}}
 */

import type { Config } from '@netlify/functions';
import { loadMailTheme, wrapMail, type MailTheme } from '../../src/lib/mailLayout.js';
import {
	loadVariablesData,
	mailVariables,
	renderMailHtml,
	renderMailText
} from '../../src/lib/variables.js';
import { messengerButtonsHtml } from '../../src/lib/messengerLinks.js';
import { getStore } from '@netlify/blobs';
import { blobAccess } from '../../src/lib/blobAccess.js';
import * as prismic from '@prismicio/client';
import { Resend } from 'resend';
import { readFileSync } from 'fs';

/**
 * Blob region of this branch — same rule as src/lib/blobRegion.js (slicemachine.config.json
 * «blobRegion», default us-east-2). Read here because functions have no $lib and no JSON import.
 */
function blobRegion(): string {
	try {
		const region = JSON.parse(readFileSync('slicemachine.config.json', 'utf-8')).blobRegion;
		return region || 'us-east-2';
	} catch (e) {
		console.error('[send-reminders] slicemachine.config.json nicht lesbar — Region us-east-2:', e);
		return 'us-east-2';
	}
}

export const config: Config = {
	schedule: '0 8,20 * * *'
};

function formatDate(dateStr: string): string {
	const [y, m, d] = dateStr.split('-');
	return `${d}.${m}.${y}`;
}

// Fallback subjects only (translations.ts needs SvelteKit and is not available here)
function isEnglish(buchung: any): boolean {
	return typeof buchung.lang === 'string' && buchung.lang.startsWith('en');
}

// Variablen (incl. multi-line text) first, then booking tokens — see src/lib/variables.js
function replaceTokens(
	field: any[],
	tokens: Record<string, string>,
	vars: ReturnType<typeof mailVariables>,
	theme: MailTheme | null = null
): string {
	// Layout in the page colours (header with site name, page background/text)
	return wrapMail(renderMailHtml(field, tokens, vars, theme), theme);
}

function dateInDays(days: number): string {
	// DATE_OVERRIDE=YYYY-MM-DD erlaubt lokale Tests mit künstlichem Datum
	const d = process.env.DATE_OVERRIDE ? new Date(process.env.DATE_OVERRIDE) : new Date();
	d.setUTCDate(d.getUTCDate() + days);
	return d.toISOString().slice(0, 10);
}

/** Settings «Anrede in Standardtexten» (set in handler): «Ihre» / «Deine» in fallback subjects */
let addressDu = false;
const possessive = () => (addressDu ? 'Deine' : 'Ihre');

/** «Benachrichtigungen an (intern)», else «Verantwortliche E-Mail» / «Korrespondenz E-Mail» (set in handler) */
let operatorEmail = '';

async function sendMail(
	resend: Resend,
	fromEmail: string,
	buchung: any,
	betreff: string,
	html: string,
	typeLabel: string,
	dateLabel: string,
	dateFieldLabel: string
) {
	const { error } = await resend.emails.send({
		from: fromEmail,
		to: buchung.email,
		subject: betreff,
		html
	});
	if (error) return error;

	// Appointment bookings have no ressourceUid → omit it instead of printing "undefined"
	const context = [buchung.ressourceUid, `${dateFieldLabel} ${dateLabel}`]
		.filter(Boolean)
		.join(', ');
	await resend.emails.send({
		from: fromEmail,
		to: operatorEmail || fromEmail,
		subject: `✓ ${typeLabel} gesendet an ${buchung.email}`,
		html: `<p>${typeLabel} für <strong>${buchung.name || buchung.email}</strong>
		         (${context})
		         wurde erfolgreich an <a href="mailto:${buchung.email}">${buchung.email}</a> gesendet.</p>
		         <p><strong>Betreff:</strong> ${betreff}</p>`
	});
	return null;
}

export default async function handler() {
	const access = blobAccess(process.env);
	const resendKey = process.env.RESEND_API_KEY;

	let repoName = process.env.PRISMIC_REPOSITORY_NAME;
	if (!repoName) {
		try {
			repoName = JSON.parse(readFileSync('slicemachine.config.json', 'utf-8')).repositoryName;
		} catch (e) {
			console.error(
				'[send-reminders] slicemachine.config.json nicht lesbar — PRISMIC_REPOSITORY_NAME setzen:',
				e
			);
		}
	}

	// Sender: Settings → «Absender-E-Mail» (main language). Transition: old env var as fallback
	const client = repoName ? prismic.createClient(repoName) : null;
	const settings = client ? await client.getSingle('settings').catch(() => null) : null;
	const settingsFrom = String((settings?.data as any)?.email_from_address ?? '').trim();
	const fromAddress = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(settingsFrom)
		? settingsFrom
		: (process.env.EMAIL_FROM_ADDRESS ?? '');
	// «Absender-Name», else website name / company (same as src/lib/server/mailFrom.ts)
	const sd = (settings?.data ?? {}) as any;
	const isEmail = (v: unknown) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v ?? '').trim());
	addressDu = sd.address_form === 'Du';
	operatorEmail =
		[sd.notification_email, sd.responsible_email, sd.e_mail]
			.map((v) => String(v ?? '').trim())
			.find(isEmail) ?? '';
	const fromName = [sd.email_from_name, sd.site_name, sd.responsible_person_company]
		.map((v) => String(v ?? '').trim())
		.find(Boolean);
	const fromEmail =
		fromAddress && fromName
			? `${/^[\p{L}\p{N} .'-]+$/u.test(fromName) ? fromName : `"${fromName.replace(/["\\<>\r\n]/g, '')}"`} <${fromAddress}>`
			: fromAddress;

	if (!access || !resendKey || !fromEmail || !repoName || !client) {
		console.error('[send-reminders] Fehlende Env-Variablen/Konfiguration:', {
			access: !!access,
			resendKey: !!resendKey,
			fromEmail: !!fromEmail,
			repoName: !!repoName
		});
		return;
	}

	const hour = new Date().getUTCHours();
	const isAbreise = hour >= 18; // 20:00 UTC run

	// `region` works at runtime, the type of getStore() lacks it (@netlify/blobs v10)
	const store = getStore({
		name: 'ressource_buchungen',
		...access.credentials,
		consistency: 'strong',
		region: blobRegion()
	} as Parameters<typeof getStore>[0]);
	const { blobs } = await store.list();
	const allBookings = (
		await Promise.all(
			blobs.map((b) =>
				store.get(b.key, { type: 'json' }).catch((e) => {
					console.error('[send-reminders] Blob-Ladefehler:', e);
					return null;
				})
			)
		)
	).filter(Boolean) as any[];

	const resend = new Resend(resendKey);

	const waTel = (settings?.data as any)?.whatsapp_tel as string | undefined;
	// {{Messenger-Apps}}: Signal, Telegram, WhatsApp; {{WhatsApp}} = old name, same buttons
	const messengerHtml = messengerButtonsHtml(waTel);
	const variablesData = await loadVariablesData(client);
	// Page colours per mail language (cached)
	const themes = new Map<string, MailTheme>();
	async function themeFor(lang?: string): Promise<MailTheme> {
		const key = lang ?? '';
		if (!themes.has(key)) themes.set(key, await loadMailTheme(client, lang));
		return themes.get(key)!;
	}

	function tokens(buchung: any, doorCode: string) {
		return {
			Türcode: doorCode,
			Name: buchung.name || '',
			Anreise: formatDate(buchung.von),
			Abreise: formatDate(buchung.bis),
			Buchungsreferenz: buchung.referenz || buchung.id || '',
			'Messenger-Apps': messengerHtml,
			WhatsApp: messengerHtml
		};
	}

	// Resource document in the booking language (buchung.lang), otherwise main language
	async function getDoc(buchung: any) {
		if (buchung.lang) {
			try {
				return await client.getByUID('ressource', buchung.ressourceUid, { lang: buchung.lang });
			} catch {
				// no translation
			}
		}
		return client.getByUID('ressource', buchung.ressourceUid);
	}

	function doorCode(uid: string) {
		const key = uid.toUpperCase().replace(/-/g, '_');
		return process.env[`DOOR_CODE_${key}`] || process.env.DOOR_CODE || '';
	}

	if (isAbreise) {
		// ── Abreise-Erinnerung: bis = morgen ────────────────────────────────────
		const targetDate = dateInDays(1);
		const upcoming = allBookings.filter(
			(b) => b.bis === targetDate && b.email && !b.abreiseReminderSent
		);
		console.log(`[send-reminders] Abreise-Erinnerungen für ${targetDate}: ${upcoming.length}`);

		for (const buchung of upcoming) {
			try {
				const doc = await getDoc(buchung);
				const d = doc.data as any;

				const textField = d.abreise_text as any[] | undefined;
				if (!textField?.length) {
					console.log(
						`[send-reminders] Kein abreise_text für ${buchung.ressourceUid} – übersprungen`
					);
					continue;
				}

				const betreff =
					renderMailText(
						(d.abreise_betreff as string)?.trim() ?? '',
						tokens(buchung, doorCode(buchung.ressourceUid)),
						mailVariables(variablesData, buchung.lang)
					) ||
					`${isEnglish(buchung) ? 'Your departure tomorrow' : `${possessive()} Abreise morgen`}: ${d.name ?? buchung.ressourceUid}`;

				const mailTheme = await themeFor(buchung.lang);
				const html = replaceTokens(
					textField,
					tokens(buchung, doorCode(buchung.ressourceUid)),
					mailVariables(variablesData, buchung.lang),
					mailTheme
				);

				const error = await sendMail(
					resend,
					fromEmail,
					buchung,
					betreff,
					html,
					'Abreise-Erinnerungsmail',
					formatDate(buchung.bis),
					'Abreise'
				);
				if (error) {
					console.error(
						`[send-reminders] Abreise-Mail fehlgeschlagen für ${buchung.email}:`,
						error
					);
					continue;
				}

				await store.setJSON(buchung.id, { ...buchung, abreiseReminderSent: true });
				console.log(`[send-reminders] Abreise-Erinnerung gesendet an ${buchung.email}`);
			} catch (err) {
				console.error(`[send-reminders] Fehler bei Buchung ${buchung.id}:`, err);
			}
		}
	} else {
		// ── Ankunfts-Erinnerung: von = übermorgen ───────────────────────────────
		const ankunftDate = dateInDays(2);
		const ankunftUpcoming = allBookings.filter(
			(b) => b.von === ankunftDate && b.email && !b.reminderSent
		);
		console.log(
			`[send-reminders] Ankunfts-Erinnerungen für ${ankunftDate}: ${ankunftUpcoming.length}`
		);

		for (const buchung of ankunftUpcoming) {
			try {
				const doc = await getDoc(buchung);
				const d = doc.data as any;

				const textField = d.reminder_text as any[] | undefined;
				if (!textField?.length) {
					console.log(
						`[send-reminders] Kein reminder_text für ${buchung.ressourceUid} – übersprungen`
					);
					continue;
				}

				const betreff =
					renderMailText(
						(d.reminder_betreff as string)?.trim() ?? '',
						tokens(buchung, doorCode(buchung.ressourceUid)),
						mailVariables(variablesData, buchung.lang)
					) ||
					`${isEnglish(buchung) ? 'Your arrival tomorrow' : `${possessive()} Anreise morgen`}: ${d.name ?? buchung.ressourceUid}`;

				const mailTheme = await themeFor(buchung.lang);
				const html = replaceTokens(
					textField,
					tokens(buchung, doorCode(buchung.ressourceUid)),
					mailVariables(variablesData, buchung.lang),
					mailTheme
				);

				const error = await sendMail(
					resend,
					fromEmail,
					buchung,
					betreff,
					html,
					'Ankunfts-Erinnerungsmail',
					formatDate(buchung.von),
					'Anreise'
				);
				if (error) {
					console.error(
						`[send-reminders] Ankunfts-Mail fehlgeschlagen für ${buchung.email}:`,
						error
					);
					continue;
				}

				await store.setJSON(buchung.id, { ...buchung, reminderSent: true });
				console.log(`[send-reminders] Ankunfts-Erinnerung gesendet an ${buchung.email}`);
			} catch (err) {
				console.error(`[send-reminders] Fehler bei Buchung ${buchung.id}:`, err);
			}
		}

		// ── Nach-Ankunft-Mail: von = gestern ────────────────────────────────────
		const nachAnkunftDate = dateInDays(-1);
		const nachAnkunftUpcoming = allBookings.filter(
			(b) => b.von === nachAnkunftDate && b.email && !b.nachAnkunftReminderSent
		);
		console.log(
			`[send-reminders] Nach-Ankunft-Mails für ${nachAnkunftDate}: ${nachAnkunftUpcoming.length}`
		);

		for (const buchung of nachAnkunftUpcoming) {
			try {
				const doc = await getDoc(buchung);
				const d = doc.data as any;

				const textField = d.nach_ankunft_text as any[] | undefined;
				if (!textField?.length) {
					console.log(
						`[send-reminders] Kein nach_ankunft_text für ${buchung.ressourceUid} – übersprungen`
					);
					continue;
				}

				const betreff =
					renderMailText(
						(d.nach_ankunft_betreff as string)?.trim() ?? '',
						tokens(buchung, doorCode(buchung.ressourceUid)),
						mailVariables(variablesData, buchung.lang)
					) || `Willkommen: ${d.name ?? buchung.ressourceUid}`;

				const mailTheme = await themeFor(buchung.lang);
				const html = replaceTokens(
					textField,
					tokens(buchung, doorCode(buchung.ressourceUid)),
					mailVariables(variablesData, buchung.lang),
					mailTheme
				);

				const error = await sendMail(
					resend,
					fromEmail,
					buchung,
					betreff,
					html,
					'Nach-Ankunft-Mail',
					formatDate(buchung.von),
					'Anreise'
				);
				if (error) {
					console.error(
						`[send-reminders] Nach-Ankunft-Mail fehlgeschlagen für ${buchung.email}:`,
						error
					);
					continue;
				}

				await store.setJSON(buchung.id, { ...buchung, nachAnkunftReminderSent: true });
				console.log(`[send-reminders] Nach-Ankunft-Mail gesendet an ${buchung.email}`);
			} catch (err) {
				console.error(`[send-reminders] Fehler bei Buchung ${buchung.id}:`, err);
			}
		}
	}
}
