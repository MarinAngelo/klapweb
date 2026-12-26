/**
 * Security headers of all pages. Two places, both needed:
 * - responses of the server function: `withSecurityHeaders()` in hooks.server.ts
 * - prerendered pages and files: Netlify serves them without our code → same values in
 *   netlify.toml (`[[headers]]`, compared in securityHeaders.test.ts)
 */

/** Who may show this website in a frame: itself and Prismic (page builder, slice simulator) */
const FRAME_ANCESTORS = "frame-ancestors 'self' https://prismic.io https://*.prismic.io";

export const SECURITY_HEADERS: Record<string, string> = {
	'Content-Security-Policy': FRAME_ANCESTORS,
	'X-Content-Type-Options': 'nosniff',
	// Other websites get only the domain. YouTube and maps need it, so not less than that
	'Referrer-Policy': 'strict-origin-when-cross-origin',
	'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
};

/** Pages with personal links or data: other websites get nothing at all. Not «no-referrer»:
 *  the browser would send «Origin: null» with forms and SvelteKit rejects the POST */
const PRIVATE_ROUTES = /^\/(admin|agency|api|assistenz|konto|newsletter|termin-stornieren)(\/|$)/;

/** Headers a route has set itself (e.g. actionPage) stay */
export function withSecurityHeaders(
	response: Response,
	routeId: string | null | undefined,
	dev = false
): Response {
	const values = { ...SECURITY_HEADERS };
	if (routeId && PRIVATE_ROUTES.test(routeId)) values['Referrer-Policy'] = 'same-origin';
	// Slice Machine runs on its own port
	if (dev) values['Content-Security-Policy'] += ' http://localhost:*';

	const missing = Object.entries(values).filter(([name]) => !response.headers.has(name));
	try {
		for (const [name, value] of missing) response.headers.set(name, value);
		return response;
	} catch {
		// Headers of Response.redirect() and fetch() responses are read-only
		const copy = new Response(response.body, response);
		for (const [name, value] of missing) copy.headers.set(name, value);
		return copy;
	}
}
