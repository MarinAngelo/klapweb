import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

// Confirmation links from mails sent before the password was set via the link: they no longer
// confirm anything (the account might belong to someone else) → request a new link
export const GET: RequestHandler = async () => {
	throw redirect(303, '/konto/passwort-reset?bestaetigen');
};
