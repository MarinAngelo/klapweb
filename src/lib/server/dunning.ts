/**
 * Dunning (Mahnwesen): Settings › Rechnungen «Automatisch mahnen».
 *
 * An unpaid invoice (status 'offen' or 'gemahnt', not cash) is reminded when its deadline plus
 * «Mahnung nach Ablauf der Zahlungsfrist (Tage)» has passed. Deadline = invoice date + «Zahlungsfrist»,
 * after a reminder = the reminder's new deadline (today + «Neue Zahlungsfrist in der Mahnung»).
 * Two levels; afterwards the operator is notified once. Each reminder mails the invoice PDF
 * (same amount and QR bill) and sets the status to 'gemahnt'.
 * Runs daily (netlify/functions/mahnungen.ts → /api/cron/mahnungen) and when /admin/rechnungen opens.
 */
import { env } from '$env/dynamic/private';
import {
	listManualInvoices,
	updateManualInvoice,
	type ManualInvoiceRecord
} from '$lib/server/invoices';
import {
	documentFromRecord,
	invoiceAttachment,
	invoiceTotals,
	loadInvoiceSettings,
	renderInvoicePdf,
	type InvoiceSettings
} from '$lib/server/invoicing';
import { getMailFrom, getNotifyTo, getTextStyle } from '$lib/server/mailFrom';
import { dunningMail, dunningOperatorMail } from '$lib/server/invoiceMails';
import { createClient } from '$lib/prismicio';
import { loadMailTheme } from '$lib/mailLayout.js';

export const MAX_DUNNING_LEVEL = 2;

/** Today as YYYY-MM-DD in Swiss time */
const todaySwiss = () =>
	new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Zurich' }).format(new Date());
const swissDay = (iso: string) =>
	new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Zurich' }).format(new Date(iso));
function addDays(day: string, days: number): string {
	const d = new Date(`${day}T12:00:00Z`);
	d.setUTCDate(d.getUTCDate() + days);
	return d.toISOString().slice(0, 10);
}
const formatDay = (day: string) => day.split('-').reverse().join('.');

/** Current deadline of an invoice (YYYY-MM-DD) */
export function invoiceDeadline(inv: ManualInvoiceRecord, settings: InvoiceSettings): string {
	const last = inv.dunning?.at(-1);
	return last ? last.dueDate : addDays(swissDay(inv.date), settings.paymentTermsDays);
}

async function sendMail(options: {
	to: string;
	subject: string;
	text: string;
	html?: string;
	attachments?: { filename: string; content: string }[];
}): Promise<boolean> {
	const resendKey = env.RESEND_API_KEY;
	const from = await getMailFrom();
	if (!resendKey || !from || !options.to) return false;
	const { Resend } = await import('resend');
	const { error } = await new Resend(resendKey).emails.send({ from, ...options });
	if (error) console.error('[mahnungen] Mail fehlgeschlagen:', error);
	return !error;
}

type ReminderContext = {
	settings: InvoiceSettings;
	today: string;
	style: Awaited<ReturnType<typeof getTextStyle>>;
	theme: Awaited<ReturnType<typeof loadMailTheme>> | null;
};

async function reminderContext(settings: InvoiceSettings): Promise<ReminderContext> {
	return {
		settings,
		today: todaySwiss(),
		style: await getTextStyle(),
		// Reminders in the page colours
		theme: await loadMailTheme(createClient()).catch(() => null)
	};
}

const customerName = (inv: ManualInvoiceRecord) =>
	[inv.vorname, inv.nachname].filter(Boolean).join(' ') || inv.firma || '';

/** Unpaid invoice that can be reminded at all (not cash, not paid/cancelled) */
export const isRemindable = (inv: ManualInvoiceRecord) =>
	(inv.paymentStatus === 'offen' || inv.paymentStatus === 'gemahnt') && inv.paymentMethod !== 'bar';

/**
 * Sends the next reminder (level = reminders so far + 1, max MAX_DUNNING_LEVEL): mail with the
 * invoice PDF, status 'gemahnt', new deadline. Returns whether the mail went out.
 */
async function remindInvoice(inv: ManualInvoiceRecord, ctx: ReminderContext): Promise<boolean> {
	const { settings, today } = ctx;
	const level = (inv.dunning?.length ?? 0) + 1;
	const dueDate = addDays(today, settings.dunningTermsDays);
	const pdf = await renderInvoicePdf(documentFromRecord(inv), settings);
	const total =
		typeof inv.total === 'number'
			? inv.total
			: invoiceTotals(inv.items ?? [], settings.vatRate).total;
	const sent =
		!!inv.email &&
		(await sendMail({
			to: inv.email,
			...dunningMail({
				level,
				invoiceNumber: inv.invoiceNumber,
				invoiceDate: formatDay(swissDay(inv.date)),
				amount: `${inv.currency || settings.currency} ${total.toFixed(2)}`,
				dueDate: formatDay(dueDate),
				name: customerName(inv),
				companyName: settings.name,
				style: ctx.style,
				theme: ctx.theme
			}),
			attachments: [invoiceAttachment(inv.invoiceNumber, pdf)]
		}));
	await updateManualInvoice(inv.id, {
		paymentStatus: 'gemahnt',
		dunning: [...(inv.dunning ?? []), { level, at: new Date().toISOString(), dueDate, sent }]
	});
	return sent;
}

/** Sends all due reminders; returns the invoice numbers that were reminded */
export async function sendDueReminders(): Promise<string[]> {
	const settings = await loadInvoiceSettings();
	if (!settings.dunningActive) return [];
	const today = todaySwiss();
	const candidates = (await listManualInvoices()).filter(
		(inv) =>
			isRemindable(inv) &&
			!inv.dunningDone &&
			addDays(invoiceDeadline(inv, settings), settings.dunningDays) <= today
	);
	if (!candidates.length) return [];

	const ctx = await reminderContext(settings);
	const reminded: string[] = [];
	const notes: string[] = [];
	for (const inv of candidates) {
		const name = customerName(inv);
		const level = (inv.dunning?.length ?? 0) + 1;
		try {
			if (level > MAX_DUNNING_LEVEL) {
				await updateManualInvoice(inv.id, { dunningDone: true });
				notes.push(
					`${inv.invoiceNumber} (${name}): auch nach der ${MAX_DUNNING_LEVEL}. Mahnung nicht bezahlt — bitte selbst nachfassen.`
				);
				continue;
			}
			const sent = await remindInvoice(inv, ctx);
			const dueDate = formatDay(addDays(today, settings.dunningTermsDays));
			reminded.push(inv.invoiceNumber);
			notes.push(
				sent
					? `${inv.invoiceNumber} (${name}): ${level}. Mahnung an ${inv.email} gesendet, neue Frist ${dueDate}.`
					: `${inv.invoiceNumber} (${name}): ${level}. Mahnung NICHT gemailt (keine E-Mail-Adresse oder Versand fehlgeschlagen) — bitte selbst mahnen.`
			);
		} catch (e) {
			console.error(`[mahnungen] ${inv.invoiceNumber} fehlgeschlagen:`, e);
		}
	}

	if (notes.length) {
		const to = await getNotifyTo();
		await sendMail({
			to,
			...dunningOperatorMail(notes)
		}).catch((e) => console.error('[mahnungen] Info-Mail:', e));
	}
	return reminded;
}

export type ManualReminderResult = {
	/** Reminder mailed */
	sent: number;
	/** Status 'gemahnt' set, but no mail (no address or sending failed) */
	notSent: number;
	/** Not remindable: paid, cancelled, cash or already MAX_DUNNING_LEVEL reminders */
	skipped: number;
};

/**
 * Admin bulk action «Mahnung senden»: next reminder for the selected invoices right away,
 * regardless of the deadline and of «Automatisch mahnen». No info mail (the admin is acting).
 */
export async function sendRemindersNow(ids: string[]): Promise<ManualReminderResult> {
	const wanted = new Set(ids);
	const invoices = (await listManualInvoices()).filter((inv) => wanted.has(inv.id));
	const result: ManualReminderResult = {
		sent: 0,
		notSent: 0,
		skipped: ids.length - invoices.length
	};
	const due = invoices.filter(
		(inv) => isRemindable(inv) && (inv.dunning?.length ?? 0) < MAX_DUNNING_LEVEL
	);
	result.skipped += invoices.length - due.length;
	if (!due.length) return result;

	const ctx = await reminderContext(await loadInvoiceSettings());
	for (const inv of due) {
		try {
			if (await remindInvoice(inv, ctx)) result.sent++;
			else result.notSent++;
		} catch (e) {
			console.error(`[mahnungen] ${inv.invoiceNumber} fehlgeschlagen:`, e);
			result.notSent++;
		}
	}
	return result;
}
