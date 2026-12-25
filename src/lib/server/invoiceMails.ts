/**
 * Texts of the invoice e-mails (admin, checkout «gegen Rechnung», recurring invoices, dunning).
 *
 * Pure builders, used by the senders and by the preview /admin/rechnungen/e-mails — so the
 * preview always shows exactly what is sent. `style` = settings «Anrede» / «Begrüssung in
 * Standardtexten» (getTextStyle()); customer mails with `theme` get an HTML part in the page colours.
 */
import { closingLine, duSie, greetingLine, wirIch, type TextStyle } from '$lib/addressForm';
import { applyTokens, richTextToMail, withHtml, type Mail } from '$lib/server/mailText';
import type { MailTheme } from '$lib/mailLayout.js';

type Base = {
	name?: string;
	companyName: string;
	style?: TextStyle;
	/** Page colours of the active theme (loadMailTheme) → HTML part */
	theme?: MailTheme | null;
};

const subjectWith = (style: TextStyle | undefined, invoiceNumber: string, companyName: string) =>
	`${duSie(style?.du, 'Ihre', 'Deine')} Rechnung ${invoiceNumber}${companyName ? ` – ${companyName}` : ''}`;

/** Invoice created or sent in the admin (/admin/rechnungen) */
export function adminInvoiceMail(c: Base & { invoiceNumber: string }): Mail {
	return withHtml(
		{
			subject: subjectWith(c.style, c.invoiceNumber, c.companyName),
			text: [
				greetingLine(c.style, c.name),
				'',
				duSie(
					c.style?.du,
					'Vielen Dank für Ihren Auftrag. Bitte finden Sie Ihre Rechnung im Anhang.',
					'Vielen Dank für deinen Auftrag. Deine Rechnung findest du im Anhang.'
				),
				'',
				closingLine(c.style),
				c.companyName
			].join('\n')
		},
		c.theme
	);
}

/** Settings «Betreff» / «Text» of the checkout e-mail (with {{tokens}}) */
export type MailTemplate = { subject: string | null; body: Array<{ text?: string }> | null };

/** Order «gegen Rechnung» (checkout) to the customer: own template from the settings or standard */
export function checkoutInvoiceMail(
	c: Base & { invoiceNumber: string; template: MailTemplate; tokens: Record<string, string> }
): Mail {
	return withHtml(
		{
			subject: c.template.subject
				? applyTokens(c.template.subject, c.tokens)
				: subjectWith(c.style, c.invoiceNumber, c.companyName),
			text:
				richTextToMail(c.template.body, c.tokens) ||
				[
					greetingLine(c.style, c.name),
					'',
					duSie(
						c.style?.du,
						'Vielen Dank für Ihre Bestellung. Bitte finden Sie Ihre Rechnung im Anhang.',
						'Vielen Dank für deine Bestellung. Deine Rechnung findest du im Anhang.'
					),
					'',
					closingLine(c.style),
					c.companyName
				].join('\n')
		},
		c.theme
	);
}

/** Order «gegen Rechnung» (checkout) to the business */
export function checkoutBusinessMail(c: {
	invoiceNumber: string;
	customerName: string;
	customerEmail: string;
	service: string;
	/** «Label: Wert» of all form fields */
	fieldLines: string[];
}): Mail {
	return {
		subject: `Neue Bestellung gegen Rechnung: ${c.invoiceNumber}`,
		text: `Neue Bestellung eingegangen.\n\nRechnungsnummer: ${c.invoiceNumber}\nKunde: ${c.customerName} <${c.customerEmail}>\nDienstleistung: ${c.service}\n\nAlle Angaben:\n${c.fieldLines.join('\n')}`
	};
}

/**
 * Order confirmation without invoice (settings «Rechnung erst bei erledigter Bestellung»):
 * own template «Bestellbestätigung E-Mail» or standard text
 */
export function orderConfirmationMail(
	c: Base & { orderNumber: string; template: MailTemplate; tokens: Record<string, string> }
): Mail {
	return withHtml(
		{
			subject: c.template.subject
				? applyTokens(c.template.subject, c.tokens)
				: `${duSie(c.style?.du, 'Ihre', 'Deine')} Bestellung ${c.orderNumber}${c.companyName ? ` – ${c.companyName}` : ''}`,
			text:
				richTextToMail(c.template.body, c.tokens) ||
				[
					greetingLine(c.style, c.name),
					'',
					duSie(
						c.style?.du,
						`Vielen Dank für Ihre Bestellung (${c.orderNumber}). ${wirIch(c.style?.ich, 'Wir haben', 'Ich habe')} sie erhalten und ${wirIch(c.style?.ich, 'melden uns', 'melde mich')} bei Ihnen. Die Rechnung erhalten Sie, sobald die Bestellung erledigt ist.`,
						`Vielen Dank für deine Bestellung (${c.orderNumber}). ${wirIch(c.style?.ich, 'Wir haben', 'Ich habe')} sie erhalten und ${wirIch(c.style?.ich, 'melden uns', 'melde mich')} bei dir. Die Rechnung erhältst du, sobald die Bestellung erledigt ist.`
					),
					'',
					closingLine(c.style),
					c.companyName
				].join('\n')
		},
		c.theme
	);
}

/**
 * Completion mail of a first package order (order intake, «Erledigt»): draft for the admin.
 * Order tokens are filled in; {{Rechnungsnummer}} and {{CMS-…}} stay as placeholders and are
 * replaced when sending (completionMail), so the password is never stored.
 */
export function completionMailDraft(
	c: Base & {
		template: MailTemplate;
		tokens: Record<string, string>;
		/** «gegen Rechnung» (invoice attached) or «bar» (no attachment) */
		withInvoice: boolean;
	}
): { subject: string; text: string } {
	const keep = ['Rechnungsnummer', 'CMS-URL', 'CMS-Benutzername', 'CMS-Passwort'];
	const tokens = Object.fromEntries(Object.entries(c.tokens).filter(([k]) => !keep.includes(k)));
	const subject = c.template.subject
		? applyTokens(c.template.subject, tokens)
		: `${duSie(c.style?.du, 'Ihre', 'Deine')} Bestellung ${c.tokens.Bestellnummer ?? ''} ist erledigt${c.companyName ? ` – ${c.companyName}` : ''}`;
	const text =
		richTextToMail(c.template.body, tokens) ||
		[
			greetingLine(c.style, c.name),
			'',
			duSie(
				c.style?.du,
				`Ihre Bestellung ${c.tokens.Bestellnummer ?? ''} ist erledigt. Hier sind Ihre Zugangsdaten zum CMS:`,
				`Deine Bestellung ${c.tokens.Bestellnummer ?? ''} ist erledigt. Hier sind deine Zugangsdaten zum CMS:`
			),
			'',
			'CMS: {{CMS-URL}}',
			duSie(
				c.style?.du,
				'Benutzername: {{CMS-Benutzername}}',
				'Benutzername: {{CMS-Benutzername}}'
			),
			'Passwort: {{CMS-Passwort}}',
			...(c.withInvoice
				? [
						'',
						duSie(
							c.style?.du,
							'Die Rechnung {{Rechnungsnummer}} finden Sie im Anhang.',
							'Die Rechnung {{Rechnungsnummer}} findest du im Anhang.'
						)
					]
				: []),
			'',
			closingLine(c.style),
			c.companyName
		].join('\n');
	return { subject, text };
}

/** Completion mail ready to send: edited draft + remaining placeholders filled in */
export function completionMail(
	draft: { subject: string; text: string },
	tokens: Record<string, string>,
	theme?: MailTheme | null
): Mail {
	return withHtml(
		{ subject: applyTokens(draft.subject, tokens), text: applyTokens(draft.text, tokens) },
		theme
	);
}

/** Checkout step 1: code to take over the stored data of a known customer (checkoutCode.ts) */
export function checkoutCodeMail(c: Base & { code: string; minutes: number }): Mail {
	return withHtml(
		{
			subject: `${duSie(c.style?.du, 'Ihr', 'Dein')} Code für die Bestellung${c.companyName ? ` – ${c.companyName}` : ''}`,
			text: [
				greetingLine(c.style, c.name),
				'',
				duSie(
					c.style?.du,
					`Mit diesem Code übernehmen Sie Ihre gespeicherten Angaben in die Bestellung:`,
					`Mit diesem Code übernimmst du deine gespeicherten Angaben in die Bestellung:`
				),
				'',
				c.code,
				'',
				duSie(
					c.style?.du,
					`Der Code ist ${c.minutes} Minuten gültig. Haben Sie keine Bestellung begonnen, können Sie diese E-Mail ignorieren.`,
					`Der Code ist ${c.minutes} Minuten gültig. Hast du keine Bestellung begonnen, kannst du diese E-Mail ignorieren.`
				),
				'',
				closingLine(c.style),
				c.companyName
			].join('\n')
		},
		c.theme
	);
}

/** New shop order to the business (order intake /admin/bestellungen) */
export function orderBusinessMail(c: {
	orderNumber: string;
	customerName: string;
	customerEmail: string;
	service: string;
	paymentMethod: 'rechnung' | 'bar';
	/** Invoice already created (invoice immediately) */
	invoiceNumber?: string;
	/** «Label: Wert» of all form fields */
	fieldLines: string[];
}): Mail {
	const payment = c.paymentMethod === 'bar' ? 'bar' : 'gegen Rechnung';
	return {
		subject: `Neue Bestellung (${payment}): ${c.orderNumber}`,
		text: [
			'Neue Bestellung eingegangen.',
			'',
			`Bestellnummer: ${c.orderNumber}`,
			c.invoiceNumber
				? `Rechnungsnummer: ${c.invoiceNumber}`
				: 'Rechnung: wird erstellt, sobald die Bestellung im Bestelleingang auf «Erledigt» steht',
			`Kunde: ${c.customerName} <${c.customerEmail}>`,
			`Bestellt: ${c.service}`,
			'',
			'Alle Angaben:',
			...c.fieldLines
		].join('\n')
	};
}

/** Yearly invoice created from a recurring template, to the customer */
export function recurringInvoiceMail(c: Base & { invoiceNumber: string }): Mail {
	return withHtml(
		{
			subject: subjectWith(c.style, c.invoiceNumber, c.companyName),
			text: [
				greetingLine(c.style, c.name),
				'',
				duSie(
					c.style?.du,
					`Im Anhang erhalten Sie die jährliche Rechnung ${c.invoiceNumber}.`,
					`Im Anhang erhältst du die jährliche Rechnung ${c.invoiceNumber}.`
				),
				'',
				closingLine(c.style),
				c.companyName
			].join('\n')
		},
		c.theme
	);
}

/** Info to the operator about a created recurring invoice */
export function recurringOperatorMail(c: {
	invoiceNumber: string;
	templateNumber: string;
	name: string;
	sentTo: string | null;
	nextDate: string;
}): Mail {
	return {
		subject: `Wiederkehrende Rechnung ${c.invoiceNumber} – ${c.name}`,
		text: [
			`Die jährliche Rechnung ${c.invoiceNumber} wurde erstellt (Vorlage ${c.templateNumber}).`,
			c.sentTo
				? `Sie wurde an ${c.sentTo} gesendet.`
				: 'Sie wurde NICHT gemailt (keine E-Mail-Adresse oder Versand fehlgeschlagen) – bitte im Admin unter «Rechnungen» versenden.',
			`Nächste Rechnung: ${c.nextDate}`
		].join('\n\n')
	};
}

/** Payment reminder (level 1 or 2) with the invoice PDF */
export function dunningMail(
	c: Base & {
		level: number;
		invoiceNumber: string;
		/** «12.11.2026» */
		invoiceDate: string;
		amount: string;
		dueDate: string;
	}
): Mail {
	return withHtml(
		{
			subject: `${c.level}. Mahnung: Rechnung ${c.invoiceNumber} – ${c.companyName}`,
			text: [
				greetingLine(c.style, c.name),
				'',
				`${wirIch(c.style?.ich, 'Unsere', 'Meine')} Rechnung ${c.invoiceNumber} vom ${c.invoiceDate} über ${c.amount} ist noch offen.`,
				duSie(
					c.style?.du,
					`Bitte begleichen Sie den Betrag bis ${c.dueDate}. Die Rechnung mit Einzahlungsschein liegt bei.`,
					`Bitte begleiche den Betrag bis ${c.dueDate}. Die Rechnung mit Einzahlungsschein liegt bei.`
				),
				'',
				duSie(
					c.style?.du,
					'Falls Sie die Zahlung bereits ausgelöst haben, betrachten Sie dieses Schreiben bitte als gegenstandslos.',
					'Falls du die Zahlung bereits ausgelöst hast, betrachte dieses Schreiben bitte als gegenstandslos.'
				),
				'',
				closingLine(c.style),
				c.companyName
			].join('\n')
		},
		c.theme
	);
}

/** Daily summary of the dunning run to the operator */
export function dunningOperatorMail(notes: string[]): Mail {
	return {
		subject: `Mahnwesen: ${notes.length} Rechnung${notes.length === 1 ? '' : 'en'}`,
		text: notes.join('\n\n')
	};
}

/** Registration with cash payment (event, /api/invoice) to the participant */
export function barRegistrationMail(c: {
	name?: string;
	service: string;
	amount: string;
	style?: TextStyle;
}): Mail {
	return {
		subject: `Anmeldebestätigung – ${c.service}`,
		text: [
			greetingLine(c.style, c.name),
			'',
			`Vielen Dank für ${duSie(c.style?.du, 'Ihre', 'deine')} Anmeldung zu «${c.service}».`,
			'',
			`Betrag: ${c.amount}`,
			'Zahlungsart: Barzahlung',
			'',
			`${wirIch(c.style?.ich, 'Wir freuen uns', 'Ich freue mich')} auf ${duSie(c.style?.du, 'Ihre', 'deine')} Teilnahme!`,
			'',
			closingLine(c.style)
		].join('\n')
	};
}

/** Registration with cash payment (event) to the event manager / operator */
export function barRegistrationBusinessMail(c: {
	service: string;
	invoiceNumber: string;
	amount: string;
	/** «Label: Wert» of all form fields */
	fieldLines: string[];
}): Mail {
	return {
		subject: `Neue Anmeldung (Bar): ${c.service} – ${c.invoiceNumber}`,
		text: [
			'Neue Bar-Anmeldung eingegangen.',
			'',
			`Veranstaltung: ${c.service}`,
			`Rechnungsnummer: ${c.invoiceNumber}`,
			`Betrag: ${c.amount}`,
			'',
			...c.fieldLines
		].join('\n')
	};
}
