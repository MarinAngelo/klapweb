/**
 * Single entry point for Netlify Blobs stores: always with the region of this branch
 * (BLOB_REGION, slicemachine.config.json «blobRegion», src/lib/blobRegion.js).
 * A getStore() without region would read/write us-east-2 and not see data in another region —
 * never call getStore() directly.
 */
import { getStore, type Store } from '@netlify/blobs';
import { BLOB_REGION } from '$lib/blobRegion.js';

export { BLOB_REGION };

export type BlobStoreOptions = {
	name: string;
	siteID: string;
	token: string;
	consistency?: 'strong' | 'eventual';
};

export function getBlobStore(options: BlobStoreOptions): Store {
	// `region` is supported by getStore() at runtime (@netlify/blobs v10) but missing in its type
	return getStore({ ...options, region: BLOB_REGION } as Parameters<typeof getStore>[0]);
}
