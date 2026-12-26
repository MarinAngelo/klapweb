/**
 * Which credentials open the Netlify Blobs stores. Plain JS without $lib/$env: also used by
 * netlify/functions.
 *
 * 1. Access issued by Netlify to the running function (NETLIFY_BLOBS_CONTEXT): only valid for this
 *    site and for a short time → read it on every call, never keep a store in a module variable.
 *    Only modern functions (`export default`) get it.
 * 2. NETLIFY_SITE_ID + NETLIFY_TOKEN: personal token of the agency, opens ALL sites. Needed
 *    locally and as long as (1) is missing.
 */

/**
 * @typedef {{ siteID: string, token: string, edgeURL?: string, uncachedEdgeURL?: string }} BlobCredentials
 * @typedef {{ source: 'netlify' | 'token', credentials: BlobCredentials }} BlobAccess
 */

/** @param {Record<string, string | undefined>} runtimeEnv */
function netlifyContext(runtimeEnv) {
	// `netlify dev` offers an empty local store instead of the data of the site
	if (runtimeEnv.NETLIFY_DEV) return null;
	const raw =
		/** @type {{ netlifyBlobsContext?: string }} */ (globalThis).netlifyBlobsContext ||
		runtimeEnv.NETLIFY_BLOBS_CONTEXT;
	if (!raw) return null;
	try {
		const { siteID, token, edgeURL, uncachedEdgeURL } = JSON.parse(
			Buffer.from(raw, 'base64').toString('utf-8')
		);
		// Without uncachedEdgeURL no strong reads (up to 60 s old data) → not usable for bookings, logins
		if (!siteID || !token || !edgeURL || !uncachedEdgeURL) return null;
		return { siteID, token, edgeURL, uncachedEdgeURL };
	} catch {
		return null;
	}
}

/**
 * @param {Record<string, string | undefined>} env NETLIFY_SITE_ID, NETLIFY_TOKEN
 * @param {Record<string, string | undefined>} [runtimeEnv] live process.env (changes per request)
 * @returns {BlobAccess | null} null = no access configured
 */
export function blobAccess(env, runtimeEnv = process.env) {
	const { NETLIFY_SITE_ID: siteID, NETLIFY_TOKEN: token } = env;
	const context = netlifyContext(runtimeEnv);
	// Another NETLIFY_SITE_ID = this site deliberately uses the data of another one (e.g. staging)
	if (context && (!siteID || siteID === context.siteID)) {
		return { source: 'netlify', credentials: context };
	}
	return siteID && token ? { source: 'token', credentials: { siteID, token } } : null;
}
