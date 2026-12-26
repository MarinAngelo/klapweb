import { redirect, type Handle } from '@sveltejs/kit';
import { building, dev } from '$app/environment';
import { env } from '$env/dynamic/private';
import { installMailCapture, installMailRedirect } from '$lib/server/mailRedirect';
import { isAdmin } from '$lib/server/adminAuth';
import { getSession } from '$lib/server/sessions';
import { getUserByEmail, isSessionValid } from '$lib/server/users';
import { dropInvalidPreviewCookie } from '$lib/server/previewCookie';
import { withSecurityHeaders } from '$lib/server/securityHeaders';

// Local tests: all e-mails to MAIL_TEST_TO instead of customers/operator (dev server only);
// automated tests capture them as files instead (MAIL_CAPTURE_DIR, nothing is sent)
if (dev && env.MAIL_CAPTURE_DIR) installMailCapture(env.MAIL_CAPTURE_DIR.trim());
else if (dev && env.MAIL_TEST_TO) installMailRedirect(env.MAIL_TEST_TO.trim());

// In-Memory-Cache für Session→User-Auflösung.
// Ohne Cache kostet jeder Request mit Session-Cookie zwei serielle
// Netlify-Blobs-Calls (getSession + getUserByEmail) = 2–5 s pro Navigation in Dev.
// Kurzer TTL: Logout löscht das Cookie clientseitig, E-Mail-Verifizierung
// spätestens nach TTL sichtbar.
type CachedUser = { id: string; email: string; name: string; verified: boolean } | null;
const _userCache = new Map<string, { user: CachedUser; at: number }>();
const USER_CACHE_TTL_MS = 60 * 1000; // 60 Sekunden
const USER_CACHE_MAX = 500;

function getCachedUser(token: string): CachedUser | undefined {
	const entry = _userCache.get(token);
	if (!entry) return undefined;
	if (Date.now() - entry.at > USER_CACHE_TTL_MS) {
		_userCache.delete(token);
		return undefined;
	}
	return entry.user;
}

function setCachedUser(token: string, user: CachedUser): void {
	if (_userCache.size >= USER_CACHE_MAX) {
		// Ältesten Eintrag entfernen (Map iteriert in Insertion-Order)
		const oldest = _userCache.keys().next().value;
		if (oldest) _userCache.delete(oldest);
	}
	_userCache.set(token, { user, at: Date.now() });
}

export const handle: Handle = async ({ event, resolve }) => {
	// ── Admin-Panel: nur mit Session-Cookie (Login unter /admin) ─────────────────
	// Never read event.url.searchParams/search outside this branch: SvelteKit throws on
	// prerendered pages if the hook merely accesses them. /admin/* is never prerendered.
	const { pathname } = event.url;
	// Decide by the matched route, not only by the URL: event.url.pathname stays encoded while
	// SvelteKit routes on the decoded path, so /%61dmin/… would reach admin pages without a login.
	// The pathname check only adds unknown /admin/… URLs (no route → login instead of 404).
	const isAdminRoute = !!event.route.id?.startsWith('/admin/') || pathname.startsWith('/admin/');
	if (!building && isAdminRoute) {
		// Old bookmarks with ?secret=…: only removed from the URL, never checked — a login without
		// loginThrottle would allow unlimited guessing. Logging in works only under /admin.
		if (event.url.searchParams.has('secret')) {
			const clean = new URL(event.url);
			clean.searchParams.delete('secret');
			throw redirect(303, clean.pathname + clean.search);
		}
		if (!isAdmin(event.cookies)) {
			throw redirect(303, `/admin?next=${encodeURIComponent(pathname + event.url.search)}`);
		}
	}

	// Expired/invalid Prismic preview token would turn every page into the error page
	if (!building) await dropInvalidPreviewCookie(event.cookies, globalThis.fetch);

	const sessionToken = event.cookies.get('klap_user_session');
	if (sessionToken) {
		const cached = getCachedUser(sessionToken);
		if (cached !== undefined) {
			if (cached) event.locals.user = cached;
		} else {
			try {
				const session = await getSession(sessionToken);
				if (session) {
					const user = await getUserByEmail(session.email);
					// Only confirmed accounts: an address alone must never open its bookings
					if (user && isSessionValid(session, user)) {
						event.locals.user = {
							id: user.id,
							email: user.email,
							name: user.name,
							verified: user.verified
						};
						setCachedUser(sessionToken, event.locals.user);
					} else {
						setCachedUser(sessionToken, null);
					}
				} else {
					setCachedUser(sessionToken, null);
				}
			} catch {
				// Blobs nicht verfügbar (z.B. lokal ohne ENV) — ignorieren
			}
		}
	}

	const response = await resolve(event, {
		transformPageChunk: ({ html }) => {
			const htmlLang = event.locals.htmlLang;
			if (htmlLang && /^[a-z]{2}(-[a-z]{2})?$/i.test(htmlLang)) {
				html = html.replace('<html lang="de"', `<html lang="${htmlLang}"`);
			}
			const css = event.locals.themeColorsCss;
			if (!css) return html;
			// Inline-Style auf <html>: schlägt immer alle Stylesheets,
			// egal in welcher Reihenfolge Vite/Browser sie lädt.
			return html.replace('<html ', `<html style="${css}" `);
		}
	});
	return withSecurityHeaders(response, event.route.id, dev);
};
