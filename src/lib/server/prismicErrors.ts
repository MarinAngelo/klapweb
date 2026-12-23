/**
 * Prismic errors in page loads: only a missing document is a 404. Everything else (no network,
 * timeout, Prismic down, invalid preview) is a 503 «Prismic nicht erreichbar» — otherwise the
 * website shows «Seite nicht gefunden» or, in secondary languages, the «Übersetzung fehlt» modal
 * that redirects to the main language.
 */
import * as prismic from '@prismicio/client';
import { error, isHttpError, isRedirect } from '@sveltejs/kit';

/** Message of the 503 (also shown in the server log) */
export const PRISMIC_UNREACHABLE = 'Prismic nicht erreichbar';

/** The document (or language version) does not exist */
export function isPrismicNotFound(e: unknown): boolean {
	return e instanceof prismic.NotFoundError && !(e instanceof prismic.RepositoryNotFoundError);
}

/**
 * Rethrows SvelteKit errors/redirects unchanged and turns all other errors except
 * «not found» into a 503. Returns only for «not found» (caller throws its own 404).
 */
export function rethrowUnlessNotFound(e: unknown, context: string): void {
	if (isHttpError(e) || isRedirect(e)) throw e;
	if (isPrismicNotFound(e)) return;
	console.error(`[prismic] ${context}:`, e);
	throw error(503, { message: PRISMIC_UNREACHABLE });
}
