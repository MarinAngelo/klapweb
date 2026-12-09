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

export const prerender = false;

// Only redirect inside the admin panel (no open redirect via ?next=)
function safeNext(next: string | null): string {
	return next && next.startsWith('/admin/') && !next.startsWith('//') ? next : '/admin/dashboard';
}

export function load({ cookies, url }) {
	if (isAdmin(cookies)) throw redirect(303, safeNext(url.searchParams.get('next')));
	return { no_index: true };
}

export const actions = {
	login: async ({ request, cookies, url, getClientAddress }) => {
		const ip = getClientAddress();
		// Locked IP: no password check at all (protection against guessing)
		const lockedMinutes = await loginLockedMinutes('admin', ip);
		if (lockedMinutes) return fail(429, { error: LOCKED_MESSAGE, lockedMinutes });
		const form = await request.formData();
		if (!isValidAdminPassword(String(form.get('password') ?? ''))) {
			await loginFailed('admin', ip);
			return fail(401, { error: 'Falsches Passwort.' });
		}
		await loginSucceeded('admin', ip);
		startAdminSession(cookies, wantsRemember(form));
		throw redirect(303, safeNext(url.searchParams.get('next')));
	},

	logout: async ({ cookies }) => {
		endAdminSession(cookies);
		throw redirect(303, '/admin');
	}
};
