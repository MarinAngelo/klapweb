/**
 * Admin login, second step: on a new device the password alone is not enough, a 6-digit code is
 * mailed to «Benachrichtigungen an (intern)» (Prismic settings). After that the device is known
 * for DEVICE_DAYS and only needs the password.
 *
 * Nothing is stored: the code is only part of a signature in a cookie of this browser
 * (`admin_code`), so a login also works while the blob store is down. The key contains
 * a secret of the server (loginHmac), so the password does not help to compute the code. Tries are
 * counted per code and per IP (rateLimit.ts, loginThrottle.ts).
 *
 * No code (password only):
 * - known device
 * - mail delivery not set up (no key, sender or recipient) → warning in the dashboard
 * - active agency login in the same browser: way in if mails do not arrive
 * - dev server, unless mails are redirected or captured: a customer must not get codes from a
 *   developer's login
 */
import { dev } from '$app/environment';
import { env } from '$env/dynamic/private';
import type { Cookies } from '@sveltejs/kit';
import { randomBytes, randomInt } from 'node:crypto';
import type { TextStyle } from '$lib/addressForm';
import { loginHmac, safeEqual } from '$lib/server/adminAuth';
import { isAgencyAuthenticated } from '$lib/server/agencyAuth';
import { adminCodeMail } from '$lib/server/adminMails';
import { getMailFrom, getNotifyTo, getTextStyle, mailSettingsLoaded } from '$lib/server/mailFrom';
import { isRateLimited } from '$lib/server/rateLimit';

export const CODE_COOKIE = 'admin_code';
export const DEVICE_COOKIE = 'admin_device';
export const CODE_MINUTES = 10;
const DEVICE_DAYS = 30;

const cookieOptions = { path: '/admin', httpOnly: true, secure: !dev, sameSite: 'lax' } as const;

// ── Is a code needed? ─────────────────────────────────────────────────────────

type Delivery =
	| { state: 'ready'; from: string; to: string; style: TextStyle }
	/** No code possible: `setup` = delivery not configured, `dev` = local dev server */
	| { state: 'off'; reason: 'setup' | 'dev' }
	/** Settings not readable right now → no login without a code */
	| { state: 'error' };

export async function codeDelivery(fetchFn?: typeof fetch): Promise<Delivery> {
	if (dev && !env.MAIL_TEST_TO && !env.MAIL_CAPTURE_DIR) return { state: 'off', reason: 'dev' };
	if (!env.RESEND_API_KEY) return { state: 'off', reason: 'setup' };
	if (!(await mailSettingsLoaded(fetchFn))) return { state: 'error' };
	const [from, to, style] = await Promise.all([
		getMailFrom(fetchFn),
		getNotifyTo(fetchFn),
		getTextStyle(fetchFn)
	]);
	return from && to ? { state: 'ready', from, to, style } : { state: 'off', reason: 'setup' };
}

/** Browser that has completed a login with a code within DEVICE_DAYS */
export function isKnownDevice(cookies: Cookies): boolean {
	const [exp, signature] = (cookies.get(DEVICE_COOKIE) ?? '').split('.');
	if (!exp || !signature || !safeEqual(signature, loginHmac('admin-device', exp))) return false;
	return Number(exp) > Date.now();
}

/** Second secret already proven (worthless if both passwords are the same) */
const hasAgencyLogin = (cookies: Cookies) =>
	env.AGENCY_SECRET !== env.ADMIN_SECRET && isAgencyAuthenticated(cookies);

/** Password was correct: is that enough on this device? */
export const passwordIsEnough = (cookies: Cookies) =>
	isKnownDevice(cookies) || hasAgencyLogin(cookies);

// ── Code ──────────────────────────────────────────────────────────────────────

type Pending = { head: string; nonce: string; remember: boolean; codeSignature: string };

const codeSignatureOf = (head: string, code: string) => loginHmac('admin-code', `${head}:${code}`);

/** Started login of this browser (cookie `<expiry>.<remember>.<nonce>.<signature>.<code signature>`) */
function readPending(cookies: Cookies): Pending | null {
	const parts = (cookies.get(CODE_COOKIE) ?? '').split('.');
	if (parts.length !== 5) return null;
	const [exp, remember, nonce, signature, codeSignature] = parts;
	const head = `${exp}.${remember}.${nonce}`;
	if (!safeEqual(signature, loginHmac('admin-code-head', head))) return null;
	if (Number(exp) <= Date.now()) return null;
	return { head, nonce, remember: remember === '1', codeSignature };
}

export const isCodePending = (cookies: Cookies) => !!readPending(cookies);

export const cancelCode = (cookies: Cookies) => cookies.delete(CODE_COOKIE, { path: '/admin' });

/** Mails a new code and remembers the started login in this browser */
export async function sendCode(
	delivery: Extract<Delivery, { state: 'ready' }>,
	{ cookies, ip, host, remember }: { cookies: Cookies; ip: string; host: string; remember: boolean }
): Promise<'sent' | 'limited' | 'failed'> {
	if ((await isRateLimited('admin_code', ip)) || (await isRateLimited('admin_code_total', 'all'))) {
		return 'limited';
	}
	const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
	try {
		const { Resend } = await import('resend');
		const { error } = await new Resend(env.RESEND_API_KEY).emails.send({
			from: delivery.from,
			to: delivery.to,
			...adminCodeMail({ code, minutes: CODE_MINUTES, host, style: delivery.style })
		});
		if (error) throw error;
	} catch (error) {
		console.error('Admin-Anmeldung: Code konnte nicht gesendet werden:', error);
		return 'failed';
	}
	const exp = Date.now() + CODE_MINUTES * 60_000;
	const head = `${exp}.${remember ? 1 : 0}.${randomBytes(16).toString('hex')}`;
	cookies.set(
		CODE_COOKIE,
		`${head}.${loginHmac('admin-code-head', head)}.${codeSignatureOf(head, code)}`,
		{ ...cookieOptions, maxAge: CODE_MINUTES * 60 }
	);
	return 'sent';
}

/** Checks the code; correct → the device is known from now on */
export async function checkCode(
	cookies: Cookies,
	input: string
): Promise<{ result: 'ok'; remember: boolean } | { result: 'wrong' | 'expired' | 'limited' }> {
	const pending = readPending(cookies);
	if (!pending) return { result: 'expired' };
	if (await isRateLimited('admin_code_try', pending.nonce)) {
		cancelCode(cookies);
		return { result: 'limited' };
	}
	const code = input.replace(/\D/g, '');
	if (!safeEqual(pending.codeSignature, codeSignatureOf(pending.head, code))) {
		return { result: 'wrong' };
	}
	cancelCode(cookies);
	const exp = String(Date.now() + DEVICE_DAYS * 24 * 60 * 60_000);
	cookies.set(DEVICE_COOKIE, `${exp}.${loginHmac('admin-device', exp)}`, {
		...cookieOptions,
		maxAge: DEVICE_DAYS * 24 * 60 * 60
	});
	return { result: 'ok', remember: pending.remember };
}

/** «info@praxis.ch» → «i…@praxis.ch» */
export const maskEmail = (email: string) => email.replace(/^(.)[^@]*/, '$1…');
