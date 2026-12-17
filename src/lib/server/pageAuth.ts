/**
 * Passwortgeschützte Seiten: access cookie `klap_auth` = expiry + signature, never the password.
 * The password (`loadPagePassword()`, src/lib/server/pagePassword.ts) is checked at the login;
 * its `signKey` goes into the signature: changing the password invalidates all access.
 */
import { env } from '$env/dynamic/private';
import { dev } from '$app/environment';
import { createHmac, timingSafeEqual } from 'crypto';
import type { Cookies } from '@sveltejs/kit';
import { REMEMBER_SECONDS } from '$lib/auth/remember';

export const PAGE_AUTH_COOKIE = 'klap_auth';
const MAX_AGE_SECONDS = 24 * 60 * 60;

function sign(exp: string, signKey: string): string {
	// Server secret as key (falls back to the sign key if no admin secret is set)
	const key = `page-auth:${env.ADMIN_SECRET || signKey}`;
	return createHmac('sha256', key).update(`${exp}:${signKey}`).digest('base64url');
}

function safeEqual(a: string, b: string): boolean {
	const bufA = Buffer.from(a);
	const bufB = Buffer.from(b);
	return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

/** remember = "Angemeldet bleiben" → REMEMBER_DAYS instead of 24 h */
export function grantPageAccess(cookies: Cookies, signKey: string, remember = false): void {
	const maxAge = remember ? REMEMBER_SECONDS : MAX_AGE_SECONDS;
	const exp = String(Date.now() + maxAge * 1000);
	cookies.set(PAGE_AUTH_COOKIE, `${exp}.${sign(exp, signKey)}`, {
		path: '/',
		httpOnly: true,
		secure: !dev,
		sameSite: 'strict',
		maxAge
	});
}

export function hasPageAccess(cookies: Cookies, signKey: string | null | undefined): boolean {
	const value = cookies.get(PAGE_AUTH_COOKIE);
	if (!value || !signKey) return false;
	const [exp, signature] = value.split('.');
	if (!exp || !signature || !safeEqual(signature, sign(exp, signKey))) return false;
	return Number(exp) > Date.now();
}

/** Only relative paths on this site (no open redirect via the login form) */
export function safeRedirectPath(target: string | null | undefined): string {
	return target && target.startsWith('/') && !target.startsWith('//') && !target.startsWith('/\\')
		? target
		: '/';
}
