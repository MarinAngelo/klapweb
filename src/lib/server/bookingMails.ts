/**
 * Texts of all e-mails of the appointment booking (feature `terminbuchung`).
 *
 * Pure builders, used by the senders (api/buche-termin, bookingCancel, bookingInvoices)
 * and by the preview in the admin (/admin/buchungen/e-mails) — so the preview always shows
 * exactly what is sent. `style` = settings «Anrede» / «Begrüssung in Standardtexten» (getTextStyle()).
 */

import { closingLine, duSie, greetingLine, wirIch, type TextStyle } from '$lib/addressForm';
import { applyTokens, richTextToMail, withHtml, type Mail } from '$lib/server/mailText';
import { mailButton, textToMailHtml, wrapMail, type MailTheme } from '$lib/mailLayout.js';

export type ConfirmationInput = {
	titel: string;
	/** «Montag, 9. November 2026» (empty = no date) */
	datumLabel: string;
	uhrzeit: string;
	sessionLaenge: number | null;
	name?: string;
	companyName: string;
	ortName: string;
	ortAdresse: string;
	ortWegbeschreibung: string;
	ortTelefon: string;
	ortKarte: string;
	/** «Kostenlos stornierbar bis …» ('' = no deadline) */
	stornoFrist: string;
	cancelFeePercent: number | null;
	offerPrice: number | null;
	/** Settings «Betreff» / «Text» of the confirmation (with {{tokens}}) */
	customSubject: string | null;
	customBody: Array<{ text?: string }> | null;
	/** Appointment converted to the customer's time zone ('' = same zone) */
	customerTimezone?: string;
	convertedTime?: string;
	icsLink: string;
	stornoLink: string;
	/** Video appointment: kMeet room of the booking (meeting.ts); empty = on site */
	meetingUrl?: string;
	/** Consent to recording given in the summary (offer «Einwilligung zur Aufzeichnung abfragen») */
	recordingConsent?: boolean;
	/** Page colours of the active theme (loadMailTheme); null = neutral */
	theme?: MailTheme | null;
	/** Form of address + greeting */
	style?: TextStyle;
};

/** Reminder before the appointment: same text as the confirmation, other subject + intro */
export type ReminderInput = Omit<
	ConfirmationInput,
	'customSubject' | 'customBody' | 'customerTimezone' | 'convertedTime'
>;

/** Confirmation to the customer (with .ics attachment) */
export function confirmationMail(c: ConfirmationInput): Mail {
	return appointmentMail(c, 'confirmation');
}

/** Reminder X hours before the appointment (setting «Erinnerung: Stunden vor Termin») */
export function reminderMail(c: ReminderInput): Mail {
	return appointmentMail({ ...c, customSubject: null, customBody: null }, 'reminder');
}

function appointmentMail(c: ConfirmationInput, kind: 'confirmation' | 'reminder'): Mail {
	const reminder = kind === 'reminder';
	const dateLabel = c.uhrzeit ? `${c.datumLabel}, ${c.uhrzeit} Uhr` : c.datumLabel;

	const tokens: Record<string, string> = {
		Titel: c.titel,
		Datum: c.datumLabel || '–',
		Uhrzeit: c.uhrzeit || '–',
		Dauer: c.sessionLaenge ? `${c.sessionLaenge} min` : '–',
		Name: c.name || '',
		Firma: c.companyName,
		Ort: c.ortAdresse || c.ortName,
		Wegbeschreibung: c.ortWegbeschreibung,
		'Ort-Telefon': c.ortTelefon,
		'Ort-Karte': c.ortKarte,
		Stornofrist: c.stornoFrist,
		'Meeting-Link': c.meetingUrl ?? ''
	};

	const subject = c.customSubject
		? applyTokens(c.customSubject, tokens)
		: `${reminder ? 'Erinnerung' : 'Terminbestätigung'}: ${c.titel}`;

	// .ics download works with every calendar app (no Google Calendar link)
	const calendarLine = c.datumLabel ? `\nZum Kalender hinzufügen: ${c.icsLink}` : '';
	const customerTzLine = c.convertedTime
		? `\nDer Termin in ${duSie(c.style?.du, 'Ihrer', 'deiner')} Zeitzone (${c.customerTimezone}): ${c.convertedTime}`
		: '';

	const meetingLine = c.meetingUrl ? `Video-Termin (kMeet): ${c.meetingUrl}` : '';
	const consentLine = c.recordingConsent
		? duSie(
				c.style?.du,
				'Sie haben eingewilligt, dass das Gespräch aufgezeichnet werden darf. Sie können die Einwilligung jederzeit widerrufen, auch zu Beginn des Gesprächs.',
				'Du hast eingewilligt, dass das Gespräch aufgezeichnet werden darf. Du kannst die Einwilligung jederzeit widerrufen, auch zu Beginn des Gesprächs.'
			)
		: '';
	const customText = richTextToMail(c.customBody, tokens);
	// Own text: meeting link (without {{Meeting-Link}}) and consent note are appended,
	// so the customer always gets them
	const customExtras = [
		meetingLine && !customText.includes(c.meetingUrl!) ? meetingLine : '',
		consentLine
	].filter(Boolean);
	const bodyText =
		(customText && customExtras.length ? [customText, ...customExtras].join('\n\n') : customText) ||
		[
			greetingLine(c.style, c.name),
			``,
			reminder
				? wirIch(c.style?.ich, 'Wir erinnern', 'Ich erinnere') +
					duSie(c.style?.du, ' Sie an Ihren Termin.', ' dich an deinen Termin.')
				: duSie(c.style?.du, 'Ihr Termin', 'Dein Termin') + ' wurde erfolgreich gebucht.',
			``,
			`Angebot: ${c.titel}`,
			`Datum: ${dateLabel}`,
			...(meetingLine
				? [
						``,
						meetingLine,
						duSie(
							c.style?.du,
							'Öffnen Sie den Link zur Terminzeit und wählen Sie «Aus dem Browser», eine Installation ist nicht nötig.',
							'Öffne den Link zur Terminzeit und wähle «Aus dem Browser», eine Installation ist nicht nötig.'
						)
					]
				: []),
			// Location of the offer (if linked and active)
			...(c.ortName || c.ortAdresse
				? [``, `Ort: ${[c.ortName, c.ortAdresse].filter(Boolean).join(', ')}`]
				: []),
			...(c.ortWegbeschreibung ? [``, `Wegbeschreibung:`, c.ortWegbeschreibung] : []),
			...(c.ortTelefon ? [`Telefon: ${c.ortTelefon}`] : []),
			...(c.ortKarte ? [`Karte: ${c.ortKarte}`] : []),
			``,
			...(consentLine ? [consentLine, ``] : []),
			...(c.stornoFrist
				? [
						c.cancelFeePercent && c.offerPrice
							? `Kostenlos stornierbar bis ${c.stornoFrist} Uhr, danach mit einer Stornogebühr von ${c.cancelFeePercent}%.`
							: `Online stornierbar bis ${c.stornoFrist} Uhr, danach bitte direkt bei ${wirIch(c.style?.ich, 'uns', 'mir')} melden.`,
						``
					]
				: []),
			`Bei Fragen ${wirIch(c.style?.ich, 'stehen wir', 'stehe ich')} ${duSie(c.style?.du, 'Ihnen', 'dir')} gerne zur Verfügung.`,
			``,
			closingLine(c.style),
			c.companyName
		].join('\n');

	// HTML in the page colours (same layout as the guest mails of the resource booking)
	const html = wrapMail(
		textToMailHtml(bodyText + (customerTzLine ? `\n${customerTzLine}` : ''), c.theme) +
			`<p style="margin:20px 0 0;">${
				c.meetingUrl ? mailButton(c.meetingUrl, 'Video-Termin öffnen', c.theme) : ''
			}${
				calendarLine ? mailButton(c.icsLink, 'Zum Kalender hinzufügen', c.theme) : ''
			}${c.stornoLink ? mailButton(c.stornoLink, 'Buchung stornieren', c.theme) : ''}</p>`,
		c.theme,
		{ subject }
	);

	return {
		subject,
		text:
			bodyText +
			customerTzLine +
			calendarLine +
			(c.stornoLink ? `\n\nStornieren: ${c.stornoLink}` : ''),
		html
	};
}

/** Info to the operator that the reminder went out */
export function reminderSentProviderMail(p: {
	titel: string;
	dateLabel: string;
	name?: string;
	email: string;
	subject: string;
}): Mail {
	return {
		subject: `✓ Termin-Erinnerung gesendet an ${p.email}`,
		text: [
			`Die Termin-Erinnerung für ${p.name || p.email} (${p.titel}, ${p.dateLabel}) wurde an ${p.email} gesendet.`,
			``,
			`Betreff: ${p.subject}`
		].join('\n')
	};
}

export type ProviderBookingInput = {
	titel: string;
	datumLabel: string;
	uhrzeit: string;
	endzeit: string;
	sessionLaenge: number | null;
	ortName: string;
	ortAdresse: string;
	name?: string;
	email?: string;
	/** Video appointment: kMeet room of the booking */
	meetingUrl?: string;
	/** Answer to «Aufzeichnung» in the summary; undefined = not asked */
	recordingConsent?: boolean;
	/** Further form fields «Label: Wert» */
	extraLines: string[];
	/** Discount code used (price after / before the discount) */
	discount?: { code: string; percent: number; price: number; before: number } | null;
};

/** Notification to the provider about a new online booking (with .ics attachment) */
export function providerBookingMail(p: ProviderBookingInput): Mail {
	return {
		subject: `Neue Buchung: ${p.titel}`,
		text: [
			`Neue Buchung eingegangen.`,
			``,
			`Angebot: ${p.titel}`,
			`Datum: ${p.datumLabel || '–'}`,
			`Zeit: ${p.uhrzeit || '–'}${p.endzeit ? ' – ' + p.endzeit : ''} Uhr`,
			`Dauer: ${p.sessionLaenge ? p.sessionLaenge + ' Minuten' : '–'}`,
			...(p.ortName ? [`Ort: ${p.ortName}`] : []),
			...(p.ortAdresse ? [`Adresse: ${p.ortAdresse}`] : []),
			...(p.meetingUrl ? [`Video-Termin (kMeet): ${p.meetingUrl}`] : []),
			...(p.recordingConsent === undefined
				? []
				: [
						p.recordingConsent
							? `Aufzeichnung: Einwilligung erteilt (jederzeit widerrufbar)`
							: `Aufzeichnung: keine Einwilligung – bitte nicht aufzeichnen`
					]),
			``,
			`Name: ${p.name || 'Kunde/Kundin'}`,
			...(p.email ? [`E-Mail: ${p.email}`] : []),
			...(p.discount
				? [
						``,
						`Rabatt-Code: ${p.discount.code} (-${p.discount.percent}%)`,
						`Preis: ${chf(p.discount.price)} statt ${chf(p.discount.before)}`
					]
				: []),
			...(p.extraLines.length ? [``, ...p.extraLines] : [])
		].join('\n')
	};
}

type CancelBase = {
	titel: string;
	dateLabel: string;
	name?: string;
	style?: TextStyle;
	/** Page colours of the active theme (loadMailTheme); customer mails get an HTML part */
	theme?: MailTheme | null;
};

/** Cancellation confirmation to the customer (free of charge) */
export function cancelCustomerMail(c: CancelBase & { companyName?: string }): Mail {
	return withHtml(
		{
			subject: `Stornierung bestätigt: ${c.titel}`,
			text: [
				greetingLine(c.style, c.name),
				``,
				`${duSie(c.style?.du, 'Ihre', 'Deine')} Buchung wurde erfolgreich storniert.`,
				``,
				`Angebot: ${c.titel}`,
				`Datum: ${c.dateLabel}`,
				``,
				closingLine(c.style),
				...(c.companyName ? [c.companyName] : [])
			].join('\n')
		},
		c.theme
	);
}

/** The provider cancels a booked appointment (admin «Absagen»); `message` = optional reason */
export function cancelByProviderMail(
	c: CancelBase & { message?: string; companyName?: string; paidInvoice?: boolean }
): Mail {
	return withHtml(
		{
			subject: `Termin abgesagt: ${c.titel}`,
			text: [
				greetingLine(c.style, c.name),
				``,
				`Leider ${wirIch(c.style?.ich, 'müssen wir', 'muss ich')} ${duSie(c.style?.du, 'Ihren', 'deinen')} Termin absagen.`,
				``,
				`Angebot: ${c.titel}`,
				`Datum: ${c.dateLabel}`,
				...(c.message?.trim() ? [``, c.message.trim()] : []),
				...(c.paidInvoice
					? [
							``,
							`Den bereits bezahlten Betrag ${wirIch(c.style?.ich, 'erstatten wir', 'erstatte ich')} ${duSie(c.style?.du, 'Ihnen', 'dir')} zurück.`
						]
					: []),
				``,
				`${duSie(c.style?.du, 'Bitte entschuldigen Sie', 'Bitte entschuldige')} die Umstände. Für einen neuen Termin ${wirIch(c.style?.ich, 'sind wir', 'bin ich')} gerne für ${duSie(c.style?.du, 'Sie', 'dich')} da.`,
				``,
				closingLine(c.style),
				...(c.companyName ? [c.companyName] : [])
			].join('\n')
		},
		c.theme
	);
}

/** Cancellation confirmation to the customer with the fee invoice attached */
/** CHF amount «60.00» */
const chf = (n: number | null | undefined) => `CHF ${(n ?? 0).toFixed(2)}`;

/** `invoice` = with invoice attached (setting «Rechnungsstellung»), otherwise only stated */
export function cancelFeeMail(
	c: CancelBase & {
		freeUntilLabel: string | null;
		feePercent: number | null;
		fee: number | null;
		invoice: boolean;
		companyName: string;
	}
): Mail {
	return withHtml(
		{
			subject: `Stornierung bestätigt: ${c.titel}`,
			text: [
				greetingLine(c.style, c.name),
				``,
				`${duSie(c.style?.du, 'Ihre', 'Deine')} Buchung wurde storniert.`,
				``,
				`Angebot: ${c.titel}`,
				`Datum: ${c.dateLabel}`,
				``,
				`Da die kostenlose Stornierungsfrist (bis ${c.freeUntilLabel}) abgelaufen war, ` +
					(c.invoice
						? `${wirIch(c.style?.ich, 'stellen wir', 'stelle ich')} ${duSie(c.style?.du, 'Ihnen', 'dir')} die Stornogebühr von ${c.feePercent}% (${chf(c.fee)}) in Rechnung (siehe Anhang).`
						: `fällt eine Stornogebühr von ${c.feePercent}% (${chf(c.fee)}) an. ` +
							`${wirIch(c.style?.ich, 'Wir melden uns', 'Ich melde mich')} für die Bezahlung bei ${duSie(c.style?.du, 'Ihnen', 'dir')}.`),
				``,
				closingLine(c.style),
				c.companyName
			].join('\n')
		},
		c.theme
	);
}

/** Cancellation notice to the provider */
export function cancelProviderMail(
	c: CancelBase & {
		email?: string;
		feePercent: number | null;
		fee?: number | null;
		feeInvoiceNumber: string | null;
		notes: string[];
	}
): Mail {
	return {
		subject: `Buchung storniert: ${c.titel}`,
		text: [
			`Eine Buchung wurde storniert.`,
			``,
			`Angebot: ${c.titel}`,
			`Datum: ${c.dateLabel}`,
			``,
			`Name: ${c.name ?? '–'}`,
			...(c.email ? [`E-Mail: ${c.email}`] : []),
			...(c.feeInvoiceNumber
				? [``, `Stornogebühr ${c.feePercent}% (${chf(c.fee)}): Rechnung ${c.feeInvoiceNumber}`]
				: c.feePercent && c.fee
					? [
							``,
							`Stornogebühr ${c.feePercent}% (${chf(c.fee)}): keine Rechnung erstellt (Rechnungsstellung ausgeschaltet)`
						]
					: []),
			...(c.notes.length ? [``, ...c.notes] : []),
			``,
			`Der Termin ist wieder verfügbar.`
		].join('\n')
	};
}

/** Invoice after the appointment (setting «Rechnungsstellung») */
export function bookingInvoiceMail(
	c: CancelBase & { invoiceNumber: string; companyName: string }
): Mail {
	return withHtml(
		{
			subject: `${duSie(c.style?.du, 'Ihre', 'Deine')} Rechnung ${c.invoiceNumber}${c.companyName ? ` – ${c.companyName}` : ''}`,
			text: [
				greetingLine(c.style, c.name),
				``,
				duSie(
					c.style?.du,
					'Vielen Dank für Ihren Besuch. Im Anhang finden Sie die Rechnung für:',
					'Vielen Dank für deinen Besuch. Im Anhang findest du die Rechnung für:'
				),
				``,
				`${c.titel}`,
				c.dateLabel,
				``,
				closingLine(c.style),
				c.companyName
			].join('\n')
		},
		c.theme
	);
}
