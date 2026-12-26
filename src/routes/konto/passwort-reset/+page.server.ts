import { fail, error, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { setPasswordByToken, setResetToken } from '$lib/server/users';
import { env } from '$env/dynamic/private';
import { FEATURE_KUNDENKONTO } from '$lib/server/features';
import { getMailFrom, getTextStyle } from '$lib/server/mailFrom';
import { isRateLimited } from '$lib/server/rateLimit';
import { passwordResetMail } from '$lib/server/kontoMails';

export const prerender = false;

export const load: PageServerLoad = async ({ url }) => {
	if (!FEATURE_KUNDENKONTO) throw error(404, 'Funktion nicht verfügbar');
	return {
		token: url.searchParams.get('token') ?? '',
		// Older account without confirmed address (login page, old confirmation links)
		confirm: url.searchParams.has('bestaetigen'),
		// After a successful reset (redirect below): reloading this page sends nothing again
		changed: url.searchParams.has('geaendert')
	};
};

export const actions: Actions = {
	request: async ({ request, url, getClientAddress }) => {
		const data = await request.formData();
		const email = (data.get('email') as string)?.trim().toLowerCase();
		if (!email) return fail(400, { step: 'request', error: 'E-Mail erforderlich' });

		// Counts before the lookup, so the answer does not tell whether the address has an account
		if (await isRateLimited('konto_passwort', getClientAddress())) {
			return fail(429, {
				step: 'request',
				error: 'Zu viele Anfragen. Bitte später erneut versuchen.'
			});
		}

		const result = await setResetToken(email).catch(() => null);

		if (result) {
			const resendKey = env.RESEND_API_KEY;
			const fromEmail = await getMailFrom();
			if (resendKey && fromEmail) {
				try {
					const { Resend } = await import('resend');
					const resend = new Resend(resendKey);
					const resetUrl = `${url.origin}/konto/passwort-reset?token=${result.token}`;
					await resend.emails.send({
						from: fromEmail,
						to: email,
						...passwordResetMail({
							name: result.name,
							link: resetUrl,
							style: await getTextStyle()
						})
					});
				} catch {
					// ignorieren
				}
			}
		}

		// Immer gleiche Meldung (kein User-Enumeration)
		return { step: 'request', sent: true };
	},

	reset: async ({ request }) => {
		const data = await request.formData();
		const token = data.get('token') as string;
		const password = data.get('password') as string;
		const passwordConfirm = data.get('password_confirm') as string;

		if (!token || !password) return fail(400, { step: 'reset', token, error: 'Ungültige Anfrage' });
		if (password.length < 8)
			return fail(400, {
				step: 'reset',
				token,
				error: 'Passwort muss mindestens 8 Zeichen lang sein'
			});
		if (password !== passwordConfirm)
			return fail(400, { step: 'reset', token, error: 'Passwörter stimmen nicht überein' });

		const success = await setPasswordByToken(token, password).catch(() => false);
		if (!success)
			return fail(400, { step: 'reset', token, error: 'Link ungültig oder abgelaufen' });

		// Redirect (PRG): F5 / reload must not post the used token again («Link ungültig»)
		throw redirect(303, '/konto/passwort-reset?geaendert');
	}
};
