import * as prismic from '@prismicio/client';
import { type CreateClientConfig, enableAutoPreviews } from '@prismicio/svelte/kit';
import sm from '../../slicemachine.config.json';

/**
 * The project's Prismic repository name.
 */
export const repositoryName = import.meta.env.VITE_PRISMIC_ENVIRONMENT || sm.repositoryName;

/**
 * A list of Route Resolver objects that define how a document's `url` field is resolved.
 *
 * {@link https://prismic.io/docs/route-resolver#route-resolver}
 */
const routes: prismic.ClientConfig['routes'] = [
	{
		type: 'page',
		// Das ':lang?' sorgt dafür, dass Prismic die Sprache in den Pfad einbaut,
		// außer es ist die Standard-Sprache (da wird sie weggelassen).
		path: '/:lang?/:uid'
	},
	{
		type: 'page',
		uid: 'home',
		path: '/:lang?' // Homepage-Logik
	},
	{ type: 'settings', path: '/' },
	{ type: 'navigation', path: '/' },
	{ type: 'theme', path: '/' }
];

/** Longest wait per Prismic request: a hanging connection becomes an error instead of a page
 * that loads forever (layout/pages then show «Prismic nicht erreichbar», prismicErrors.ts) */
const PRISMIC_TIMEOUT_MS = 15_000;

function withTimeout(fetchFn: typeof globalThis.fetch | undefined): typeof globalThis.fetch {
	const base = fetchFn ?? globalThis.fetch.bind(globalThis);
	return (input, init) => {
		if (init?.signal) return base(input, init);
		// Own controller + timer instead of AbortSignal.timeout(): SvelteKit wraps the call in a
		// Request that holds the signal only weakly (undici) → it was garbage collected and
		// never fired. The timer keeps the controller alive until the request settles.
		const controller = new AbortController();
		const timer = setTimeout(
			() =>
				controller.abort(new Error(`Prismic: keine Antwort nach ${PRISMIC_TIMEOUT_MS / 1000} s`)),
			PRISMIC_TIMEOUT_MS
		);
		return base(input, { ...init, signal: controller.signal }).finally(() => clearTimeout(timer));
	};
}

/**
 * Creates a Prismic client for the project's repository. The client is used to
 * query content from the Prismic API.
 *
 * @param config - Configuration for the Prismic client.
 */
export const createClient = ({ cookies, ...config }: CreateClientConfig = {}) => {
	const client = prismic.createClient(repositoryName, {
		routes,
		defaultParams: {
			fetchOptions: {
				cache: 'no-store'
			}
		},
		...config,
		fetch: withTimeout(config.fetch as typeof globalThis.fetch | undefined)
	});

	enableAutoPreviews({ client, cookies });

	// Prismic still finds a renamed document under its old UID. After swapping UIDs (e.g. a new
	// page becomes «home», the old one «home_») getByUID('home') would return the old page first
	// → prefer the document whose current UID matches; old UIDs keep working as before.
	const untyped = client as any;
	const getByUIDFirstMatch = untyped.getByUID.bind(client);
	untyped.getByUID = async (documentType: string, uid: string, params?: object) => {
		const { results } = await untyped.getByUIDs(documentType, [uid], { ...params, pageSize: 100 });
		return (
			results.find((doc: { uid?: string | null }) => doc.uid === uid) ??
			getByUIDFirstMatch(documentType, uid, params)
		);
	};

	return client;
};
