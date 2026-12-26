/**
 * Admin-Anmeldung (ersetzt `?secret=<ADMIN_SECRET>` in URLs).
 *
 * - Login unter /admin: Passwort = ADMIN_SECRET, auf neuen Geräten + Code per Mail (adminCode.ts)
 *   → signiertes Session-Cookie (HttpOnly, 8 h)
 * - Alle /admin/*-Seiten werden zentral in hooks.server.ts geschützt
 * - Links in E-Mails (Freigaben, Bestätigungen) tragen ein eigenes Token pro Aktion + ID
 *   statt des Admin-Passworts: ein weitergeleitetes Mail gibt keinen Admin-Zugang frei
 *
 * Wird ADMIN_SECRET geändert, sind alle Sessions und alle Aktions-Links ungültig.
 */
import { env } from '$env/dynamic/private';
import { dev } from '$app/environment';
import { createHmac, timingSafeEqual } from 'crypto';
import type { Cookies } from '@sveltejs/kit';
import { REMEMBER_SECONDS } from '$lib/auth/remember';

export const ADMIN_COOKIE = 'admin_session';
const SESSION_MAX_AGE_SECONDS = 8 * 60 * 60;

function hmac(purpose: string, value: string): string {
	const secret = env.ADMIN_SECRET;
	if (!secret) throw new Error('ADMIN_SECRET fehlt');
	return createHmac('sha256', `${purpose}:${secret}`).update(value).digest('base64url');
}

/**
 * Signature of everything that proves a finished login (session, known device, mailed code).
 * ADMIN_SECRET is the password itself: signed with it alone, whoever knows the password could
 * forge these cookies and skip the mailed code. ADMIN_SIGN_SECRET is only known to the server;
 * without it NETLIFY_TOKEN (transition). Changing the key ends all admin sessions.
 */
export function loginHmac(purpose: string, value: string): string {
	return hmac(`${purpose}:${env.ADMIN_SIGN_SECRET || env.NETLIFY_TOKEN || ''}`, value);
}

/** Second part of the signing key: own secret, NETLIFY_TOKEN, or missing (cookies can be forged) */
export function loginKeySource(): 'own' | 'token' | null {
	return env.ADMIN_SIGN_SECRET ? 'own' : env.NETLIFY_TOKEN ? 'token' : null;
}

export function safeEqual(a: string, b: string): boolean {
	const bufA = Buffer.from(a);
	const bufB = Buffer.from(b);
	return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

/** Password check in constant time (compares fixed-length hashes) */
export function isValidAdminPassword(password: string | null | undefined): boolean {
	const secret = env.ADMIN_SECRET;
	if (!secret || !password) return false;
	const digest = (value: string) => createHmac('sha256', 'admin-login').update(value).digest();
	return timingSafeEqual(digest(password), digest(secret));
}

/** remember = "Angemeldet bleiben" → REMEMBER_DAYS instead of 8 h */
export function startAdminSession(cookies: Cookies, remember = false): void {
	const maxAge = remember ? REMEMBER_SECONDS : SESSION_MAX_AGE_SECONDS;
	const exp = String(Date.now() + maxAge * 1000);
	cookies.set(ADMIN_COOKIE, `${exp}.${loginHmac('admin-session', exp)}`, {
		path: '/',
		httpOnly: true,
		secure: !dev,
		sameSite: 'lax',
		maxAge
	});
}

export function endAdminSession(cookies: Cookies): void {
	cookies.delete(ADMIN_COOKIE, { path: '/' });
}

export function isAdmin(cookies: Cookies): boolean {
	const value = cookies.get(ADMIN_COOKIE);
	if (!value || !env.ADMIN_SECRET) return false;
	const [exp, signature] = value.split('.');
	if (!exp || !signature || !safeEqual(signature, loginHmac('admin-session', exp))) return false;
	return Number(exp) > Date.now();
}

// ── Aktions-Links in E-Mails ──────────────────────────────────────────────────

export type AdminAction = 'freigabe-aufgabe' | 'bestaetige-buchung' | 'freigabe-abrechnung';

/** Token that authorises exactly one action for one id (no admin access) */
/**
 * Key of a scheduled job calling an own endpoint (netlify/functions → /api/cron/<job>).
 * The Netlify function computes the same HMAC from ADMIN_SECRET (purpose «cron»).
 */
export function cronKey(job: string): string {
	return hmac('cron', job);
}

export function isValidCronKey(job: string, key: string | null): boolean {
	return !!key && !!env.ADMIN_SECRET && safeEqual(key, cronKey(job));
}

export function adminActionToken(action: AdminAction, id: string): string {
	return hmac('admin-action', `${action}:${id}`);
}

/**
 * Authorisation for e-mail action links: action token or admin session. Never the admin password
 * in the URL (unlimited guessing); links from mails before October 2026 need an admin login.
 */
export function isAuthorizedAdminAction(
	action: AdminAction,
	id: string,
	url: URL,
	cookies: Cookies
): boolean {
	const token = url.searchParams.get('token');
	if (id && token && safeEqual(token, adminActionToken(action, id))) return true;
	return isAdmin(cookies);
}
