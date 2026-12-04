/**
 * Mails of the Assistenz area (preview: /admin/assistenz/e-mails).
 * Never AHV number or bank details in a mail — only the name and the link to the admin.
 */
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
