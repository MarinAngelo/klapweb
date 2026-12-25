/**
 * E-mails of the customer account (feature `kundenkonto`): registration, password reset.
 * Pure builders in the style of the settings (Du/Sie, greeting, closing — getTextStyle()).
 */
import { closingLine, duSie, greetingLine, type TextStyle } from '$lib/addressForm';
import { plainTextMail, type Mail } from '$lib/server/mailText';

/** Registration: the link proves the mailbox and sets the password (valid 24 h) */
export function setupAccountMail(c: { name?: string; link: string; style?: TextStyle }): Mail {
	return {
		subject: 'Konto bestätigen und Passwort festlegen',
		...plainTextMail(
			[
				greetingLine(c.style, c.name),
				``,
				duSie(
					c.style?.du,
					'Für Ihre E-Mail-Adresse wurde ein Konto angefragt. Bitte legen Sie über diesen Link Ihr Passwort fest:',
					'Für deine E-Mail-Adresse wurde ein Konto angefragt. Bitte lege über diesen Link dein Passwort fest:'
				),
				c.link,
				``,
				`Der Link ist 24 Stunden gültig.`,
				``,
				duSie(
					c.style?.du,
					'Haben Sie kein Konto angefragt? Dann können Sie diese E-Mail ignorieren, es wird kein Konto erstellt.',
					'Hast du kein Konto angefragt? Dann kannst du diese E-Mail ignorieren, es wird kein Konto erstellt.'
				),
				``,
				closingLine(c.style)
			].join('\n')
		)
	};
}

/** Password reset link (valid 1 h) */
export function passwordResetMail(c: { name?: string; link: string; style?: TextStyle }): Mail {
	return {
		subject: 'Passwort zurücksetzen',
		...plainTextMail(
			[
				greetingLine(c.style, c.name),
				``,
				duSie(
					c.style?.du,
					'Klicken Sie auf den Link, um Ihr Passwort zurückzusetzen:',
					'Klicke auf den Link, um dein Passwort zurückzusetzen:'
				),
				c.link,
				``,
				`Der Link ist 1 Stunde gültig.`,
				``,
				closingLine(c.style)
			].join('\n')
		)
	};
}
