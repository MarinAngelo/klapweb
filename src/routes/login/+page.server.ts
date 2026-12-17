import { redirect, fail } from '@sveltejs/kit';
import { createClient } from '$lib/prismicio';
import { grantPageAccess, safeRedirectPath } from '$lib/server/pageAuth';
import { loadPagePassword } from '$lib/server/pagePassword';
import {
	LOCKED_MESSAGE,
	loginFailed,
	loginLockedMinutes,
	loginSucceeded
} from '$lib/server/loginThrottle';
import type { Actions } from './$types';
import { wantsRemember } from '$lib/auth/remember';

export const prerender = false;

export const actions: Actions = {
	default: async ({ request, cookies, fetch, getClientAddress }) => {
		const data = await request.formData();
		const password = String(data.get('password') ?? '');
		const redirectTo = safeRedirectPath(data.get('redirect') as string);

		const ip = getClientAddress();
		// Locked IP: no password check at all (protection against guessing)
		if (await loginLockedMinutes('page', ip)) {
			return fail(429, { error: LOCKED_MESSAGE, redirect: redirectTo });
		}

		// Prismic settings only for the transition (old field «Seiten-Passwort»)
		const settings = await createClient({ fetch })
			.getSingle('settings', { lang: '*' })
			.catch(() => null);
		const pagePassword = await loadPagePassword(settings?.data as Record<string, unknown>);

		if (!pagePassword.signKey || !(await pagePassword.verify(password))) {
			await loginFailed('page', ip);
			return fail(403, { error: 'Falsches Passwort', redirect: redirectTo });
		}
		await loginSucceeded('page', ip);

		// Signed cookie — the password itself is never stored in the browser
		grantPageAccess(cookies, pagePassword.signKey, wantsRemember(data));

		throw redirect(303, redirectTo);
	}
};
