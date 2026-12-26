import { fail, redirect } from '@sveltejs/kit';
import {
	endAdminSession,
	isAdmin,
	isValidAdminPassword,
	startAdminSession
} from '$lib/server/adminAuth';
import { wantsRemember } from '$lib/auth/remember';
import {
	LOCKED_MESSAGE,
	loginFailed,
	loginLockedMinutes,
	loginSucceeded
} from '$lib/server/loginThrottle';

import {
	cancelCode,
	checkCode,
	CODE_MINUTES,
	codeDelivery,
	isCodePending,
	maskEmail,
	passwordIsEnough,
	sendCode
} from '$lib/server/adminCode';
import { getNotifyTo } from '$lib/server/mailFrom';

export const prerender = false;

// Only redirect inside the admin panel (no open redirect via ?next=)
function safeNext(next: string | null): string {
	return next && next.startsWith('/admin/') && !next.startsWith('//') ? next : '/admin/dashboard';
}

export async function load({ cookies, url, fetch }) {
	if (isAdmin(cookies)) throw redirect(303, safeNext(url.searchParams.get('next')));
	// Password was correct, code is mailed (adminCode.ts)
	const codeStep = isCodePending(cookies)
		? { email: maskEmail(await getNotifyTo(fetch)), minutes: CODE_MINUTES }
		: null;
	return { no_index: true, codeStep };
}

/** Login page again, keeping the target page */
function loginPage(url: URL): string {
	const next = url.searchParams.get('next');
	return next ? `/admin?next=${encodeURIComponent(next)}` : '/admin';
}

export const actions = {
	login: async ({ request, cookies, url, fetch, getClientAddress }) => {
		const ip = getClientAddress();
		// Locked IP: no password check at all (protection against guessing)
		const lockedMinutes = await loginLockedMinutes('admin', ip);
		if (lockedMinutes) return fail(429, { error: LOCKED_MESSAGE, lockedMinutes });
		const form = await request.formData();
		if (!isValidAdminPassword(String(form.get('password') ?? ''))) {
			await loginFailed('admin', ip);
			return fail(401, { error: 'Falsches Passwort.' });
		}
		const remember = wantsRemember(form);
		if (!passwordIsEnough(cookies)) {
			const delivery = await codeDelivery(fetch);
			if (delivery.state !== 'off') {
				const sent =
					delivery.state === 'ready'
						? await sendCode(delivery, { cookies, ip, host: url.host, remember })
						: 'failed';
				if (sent === 'limited') {
					return fail(429, { error: 'Zu viele Versuche. Bitte versuchen Sie es später erneut.' });
				}
				if (sent === 'failed') {
					return fail(503, {
						error: 'Der Code konnte nicht gesendet werden. Bitte versuchen Sie es später erneut.'
					});
				}
				throw redirect(303, loginPage(url));
			}
		}
		await loginSucceeded('admin', ip);
		startAdminSession(cookies, remember);
		throw redirect(303, safeNext(url.searchParams.get('next')));
	},

	code: async ({ request, cookies, url, getClientAddress }) => {
		const ip = getClientAddress();
		const lockedMinutes = await loginLockedMinutes('admin', ip);
		if (lockedMinutes) return fail(429, { error: LOCKED_MESSAGE, lockedMinutes });
		const check = await checkCode(cookies, String((await request.formData()).get('code') ?? ''));
		if (check.result === 'expired') {
			return fail(400, { error: 'Der Code ist abgelaufen. Bitte melden Sie sich erneut an.' });
		}
		if (check.result === 'limited') {
			return fail(429, { error: 'Zu viele Versuche. Bitte versuchen Sie es später erneut.' });
		}
		if (check.result !== 'ok') {
			// Counts like a wrong password
			await loginFailed('admin', ip);
			return fail(401, { error: 'Falscher Code.' });
		}
		await loginSucceeded('admin', ip);
		startAdminSession(cookies, check.remember);
		throw redirect(303, safeNext(url.searchParams.get('next')));
	},

	// «Neuen Code anfordern»: back to the password
	restart: async ({ cookies, url }) => {
		cancelCode(cookies);
		throw redirect(303, loginPage(url));
	},

	logout: async ({ cookies }) => {
		endAdminSession(cookies);
		throw redirect(303, '/admin');
	}
};
