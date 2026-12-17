/**
 * Region of the Netlify Blobs stores of this branch (slicemachine.config.json «blobRegion»).
 *
 * Without «blobRegion» → us-east-2 (Ohio), the default of Netlify for getStore() without region.
 * Switching a branch to another region makes existing data invisible until it is copied:
 * first `node scripts/migrate-blobs-region.mjs`, then set «blobRegion» and deploy
 * (order: docs/blobs-region.md). Every store access goes through getBlobStore()
 * (src/lib/server/blobStore.ts); netlify/functions read the value themselves.
 */
import config from '../../slicemachine.config.json' assert { type: 'json' };

export const BLOB_REGIONS = [
	'us-east-1',
	'us-east-2',
	'eu-central-1',
	'ap-southeast-1',
	'ap-southeast-2'
];

/** Netlify's region for getStore() without the option (checked 2026-12-04) */
export const DEFAULT_BLOB_REGION = 'us-east-2';

/** @param {Record<string, unknown>} cfg */
export function blobRegionFromConfig(cfg) {
	const region = cfg?.blobRegion ?? DEFAULT_BLOB_REGION;
	if (!BLOB_REGIONS.includes(/** @type {string} */ (region))) {
		throw new Error(
			`slicemachine.config.json: blobRegion «${region}» ungültig (erlaubt: ${BLOB_REGIONS.join(', ')})`
		);
	}
	return /** @type {string} */ (region);
}

/** Region of this branch — build-time constant */
export const BLOB_REGION = blobRegionFromConfig(config);
