/**
 * Single entry point for Netlify Blobs stores: always with the region of this branch
 * (BLOB_REGION, slicemachine.config.json «blobRegion», src/lib/blobRegion.js) and the right
 * credentials (src/lib/blobAccess.js: access issued by Netlify, else NETLIFY_TOKEN).
 * A getStore() without region would read/write us-east-2 and not see data in another region —
 * never call getStore() directly. Call getBlobStore() per use, never keep the store in a module
 * variable: the access issued by Netlify expires.
 */
import { getStore, type Store } from '@netlify/blobs';
import { env } from '$env/dynamic/private';
import { BLOB_REGION } from '$lib/blobRegion.js';
import { blobAccess } from '$lib/blobAccess.js';

export { BLOB_REGION };

/** Credentials in use, null = store not configured */
export function blobAccessSource(): 'netlify' | 'token' | null {
	return blobAccess(env)?.source ?? null;
}

export function getBlobStore(name: string): Store {
	const access = blobAccess(env);
	if (!access) throw new Error('Netlify Blobs: NETLIFY_SITE_ID / NETLIFY_TOKEN fehlt');
	return getStore({
		name,
		...access.credentials,
		// strong: with the access issued by Netlify reads could otherwise be up to 60 s old
		// (double bookings, sessions, locks). With NETLIFY_TOKEN reads are never cached anyway.
		consistency: 'strong',
		// `region` is supported by getStore() at runtime (@netlify/blobs v10) but missing in its type
		region: BLOB_REGION
	} as Parameters<typeof getStore>[0]);
}
