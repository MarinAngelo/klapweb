/**
 * Mails of the Assistenz area (preview: /admin/assistenz/e-mails).
 * Never AHV number or bank details in a mail — only the name and the link to the admin.
 */
import { closingLine, duSie, greetingLine, wirIch, type TextStyle } from '$lib/addressForm';
import { plainTextMail, type Mail } from '$lib/server/mailText';

/** New application from the website form → operator (getNotifyTo) */
export function antragNotifyMail(c: { name: string; adminLink: string }): Mail {
	return {
		subject: `Neue Personalien Assistenz: ${c.name}`,
		...plainTextMail(
			[
				`${c.name} hat das Formular «Personalien Assistenz» ausgefüllt.`,
				``,
				`Bitte die Angaben prüfen und übernehmen oder ablehnen:`,
				c.adminLink
			].join('\n')
		)
	};
}

/**
 * Employment contract → assistant: personal download link instead of an attachment (the PDF
 * contains AHV numbers and IBAN). Link valid until `gueltigBis` (Swiss date).
 */
export function vertragMail(c: {
	name?: string;
	link: string;
	gueltigBis: string;
	arbeitgeber?: string;
	/** Contract already carries the employer's signature (image) */
	signiert?: boolean;
	style?: TextStyle;
}): Mail {
	const uns = wirIch(c.style?.ich, 'uns', 'mir');
	return {
		subject: duSie(c.style?.du, 'Ihr Arbeitsvertrag', 'Dein Arbeitsvertrag'),
		...plainTextMail(
			[
				greetingLine(c.style, c.name),
				``,
				duSie(
					c.style?.du,
					`Ihr Arbeitsvertrag als Assistenzperson ist bereit. Sie können ihn hier herunterladen:`,
					`Dein Arbeitsvertrag als Assistenzperson ist bereit. Du kannst ihn hier herunterladen:`
				),
				c.link,
				``,
				`Der Link ist bis am ${c.gueltigBis} gültig. Aus Datenschutzgründen (AHV-Nummer, Bankverbindung) ist der Vertrag nicht angehängt.`,
				``,
				c.signiert
					? `Der Vertrag ist bereits von ${uns} unterschrieben. ` +
						duSie(
							c.style?.du,
							`Bitte drucken Sie ihn zweimal aus, unterschreiben Sie beide Exemplare, behalten Sie eines und geben Sie das andere ${uns} zurück.`,
							`Bitte drucke ihn zweimal aus, unterschreibe beide Exemplare, behalte eines und gib das andere ${uns} zurück.`
						)
					: duSie(
							c.style?.du,
							`Bitte drucken Sie den Vertrag zweimal aus, unterschreiben Sie beide Exemplare und geben Sie sie ${uns} zurück. Ein unterschriebenes Exemplar erhalten Sie danach zurück.`,
							`Bitte drucke den Vertrag zweimal aus, unterschreibe beide Exemplare und gib sie ${uns} zurück. Ein unterschriebenes Exemplar erhältst du danach zurück.`
						),
				``,
				duSie(
					c.style?.du,
					`Bei Fragen antworten Sie einfach auf diese E-Mail.`,
					`Bei Fragen antworte einfach auf diese E-Mail.`
				),
				``,
				closingLine(c.style),
				...(c.arbeitgeber ? [c.arbeitgeber] : [])
			].join('\n')
		)
	};
}
