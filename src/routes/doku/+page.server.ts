import type { PageServerLoad } from './$types';
import { redirect } from '@sveltejs/kit';
import { createClient } from '$lib/prismicio';
import { hasPageAccess } from '$lib/server/pageAuth';
import { loadPagePassword } from '$lib/server/pagePassword';

export const prerender = false;

export const load: PageServerLoad = async ({ cookies, fetch }) => {
	const client = createClient({ fetch });
	const settings = await client.getSingle('settings', { lang: '*' }).catch(() => null);
	const { signKey } = await loadPagePassword(settings?.data as Record<string, unknown>);

	// Same access as the password-protected pages (signed cookie after /login)
	if (!hasPageAccess(cookies, signKey)) {
		throw redirect(303, `/login?redirect=${encodeURIComponent('/doku')}`);
	}

	return {};
};
