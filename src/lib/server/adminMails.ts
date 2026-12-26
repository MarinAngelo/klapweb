/** E-mails of the admin login. Pure builder in the style of the settings (getTextStyle()). */
import { closingLine, duSie, greetingLine, type TextStyle } from '$lib/addressForm';
import { plainTextMail, type Mail } from '$lib/server/mailText';

/** Login on a new device: code in addition to the password (adminCode.ts) */
export function adminCodeMail(c: {
	code: string;
	minutes: number;
	/** Website the login belongs to, e.g. «www.example.ch» */
	host: string;
	style?: TextStyle;
}): Mail {
	return {
		subject: `Code für den Admin-Bereich – ${c.host}`,
		...plainTextMail(
			[
				greetingLine(c.style),
				``,
				duSie(
					c.style?.du,
					`Mit diesem Code schliessen Sie die Anmeldung im Admin-Bereich von ${c.host} ab:`,
					`Mit diesem Code schliesst du die Anmeldung im Admin-Bereich von ${c.host} ab:`
				),
				``,
				c.code,
				``,
				`Der Code ist ${c.minutes} Minuten gültig.`,
				``,
				duSie(
					c.style?.du,
					'Haben Sie sich nicht angemeldet? Dann kennt jemand das Admin-Passwort: Geben Sie den Code nicht weiter und lassen Sie das Passwort sofort ändern.',
					'Hast du dich nicht angemeldet? Dann kennt jemand das Admin-Passwort: Gib den Code nicht weiter und lass das Passwort sofort ändern.'
				),
				``,
				closingLine(c.style)
			].join('\n')
		)
	};
}
