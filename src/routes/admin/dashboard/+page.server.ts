import type { PageServerLoad } from './$types';
import { CONFIG_OVERRIDES, getGatedAdminSections } from '$lib/server/features';
import { countNewOrders } from '$lib/server/orders';
import { codeDelivery } from '$lib/server/adminCode';
import { loginKeySource } from '$lib/server/adminAuth';
import { blobAccessSource } from '$lib/server/blobStore';

export const prerender = false;

export const load: PageServerLoad = async ({ fetch }) => {
	// Agency switches of this branch (slicemachine.config.json, build-time)
	const overrides = CONFIG_OVERRIDES;

	// Hidden: manually disabled in agency panel + plan/feature gate in gating.json inactive
	const disabledSections = [
		...new Set([...(overrides.admin_sections_disabled ?? []), ...getGatedAdminSections(overrides)])
	];

	// Tile «Bestellungen»: number of new orders
	const newOrders = disabledSections.includes('bestellungen') ? 0 : await countNewOrders();

	// Login only with the password, because no code can be mailed
	const delivery = await codeDelivery(fetch);
	const loginWithoutCode = delivery.state === 'off' && delivery.reason === 'setup';

	return {
		disabledSections,
		newOrders,
		loginWithoutCode,
		// For the agency: NETLIFY_TOKEN can be removed from the site once neither says «token»
		technical: { storage: blobAccessSource(), loginKey: loginKeySource() }
	};
};
