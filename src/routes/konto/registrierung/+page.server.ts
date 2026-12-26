import { fail, redirect, error } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { startRegistration } from '$lib/server/users';
import { env } from '$env/dynamic/private';
import { FEATURE_KUNDENKONTO } from '$lib/server/features';
import { getMailFrom, getTextStyle } from '$lib/server/mailFrom';
import { isRateLimited } from '$lib/server/rateLimit';
import { passwordResetMail, setupAccountMail } from '$lib/server/kontoMails';

export const prerender = false;

export const load: PageServerLoad = async ({ locals }) => {
	if (!FEATURE_KUNDENKONTO) throw error(404, 'Funktion nicht verfügbar');
	if (locals.user) throw redirect(303, '/konto');
};

export const actions: Actions = {
	default: async ({ request, url, getClientAddress }) => {
		const data = await request.formData();
		const honeypot = data.get('website') as string;
		if (honeypot) return { sent: true };

		const name = (data.get('name') as string)?.trim();
		const email = (data.get('email') as string)?.trim().toLowerCase();

		if (!name || !email) return fail(400, { error: 'Alle Felder sind erforderlich' });

		if (await isRateLimited('konto_registrierung', getClientAddress())) {
			return fail(429, { error: 'Zu viele Anfragen. Bitte später erneut versuchen.' });
		}

		// The password is set via the link in the mail (proof of the mailbox), see startRegistration()
		try {
			const resendKey = env.RESEND_API_KEY;
			const from = await getMailFrom();
			if (!resendKey || !from) throw new Error('RESEND_API_KEY / Absender-E-Mail fehlt');

			const signup = await startRegistration(email, name.slice(0, 100));
			const mail = signup.existing ? passwordResetMail : setupAccountMail;
			const { Resend } = await import('resend');
			const { error: mailError } = await new Resend(resendKey).emails.send({
				from,
				to: email,
				...mail({
					name: signup.name,
					link: `${url.origin}/konto/passwort-reset?token=${signup.token}`,
					style: await getTextStyle()
				})
			});
			if (mailError) throw new Error(mailError.message);
		} catch (e) {
			console.error('[konto] Registrierung fehlgeschlagen:', e);
			return fail(500, { error: 'Fehler bei der Registrierung' });
		}

		// Same answer whether or not the address already has an account
		return { sent: true };
	}
};
