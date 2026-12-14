import { loadSliceComponents } from '$lib/slices/lazy';
import type { PageLoad } from './$types';

// Only the slices of this page are loaded ($lib/slices/lazy.ts)
export const load: PageLoad = async ({ data }) => ({
	...data,
	components: await loadSliceComponents((data.leistung?.data as any)?.slices)
});
