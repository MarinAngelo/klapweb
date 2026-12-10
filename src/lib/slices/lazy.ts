/**
 * Loads only the slice components a page actually uses (instead of all slices in one bundle).
 * Use in a universal load (`+page.ts`) so the components are ready before rendering/hydration:
 *   components: await loadSliceComponents(data.page.data.slices)
 * Slice type → folder comes from the generated index.ts (Slice Machine), so new slices work
 * without changes here. Internal tools (catalog, simulator, preview) keep `components` from index.ts.
 */
import type { ComponentType } from 'svelte';
import indexSource from './index.ts?raw';

const loaders = import.meta.glob<{ default: ComponentType }>('./*/index.svelte');

function parseIndex(source: string): Record<string, string> {
	const folderByName: Record<string, string> = {};
	for (const m of source.matchAll(/import\s+(\w+)\s+from\s+'\.\/([\w-]+)\/index\.svelte'/g)) {
		folderByName[m[1]] = m[2];
	}
	const block = source.match(/export const components = \{([\s\S]*?)\}/)?.[1] ?? '';
	const folderByType: Record<string, string> = {};
	for (const m of block.matchAll(/(\w+)\s*:\s*(\w+)/g)) {
		if (folderByName[m[2]]) folderByType[m[1]] = folderByName[m[2]];
	}
	return folderByType;
}

const folderByType = parseIndex(indexSource);

export async function loadSliceComponents(slices: unknown): Promise<Record<string, ComponentType>> {
	const types = new Set(
		(Array.isArray(slices) ? slices : [])
			.map((s: any) => s?.slice_type)
			.filter((t): t is string => typeof t === 'string')
	);
	const entries = await Promise.all(
		[...types].map(async (type) => {
			const folder = folderByType[type];
			const load = folder ? loaders[`./${folder}/index.svelte`] : undefined;
			return load ? ([type, (await load()).default] as const) : null;
		})
	);
	return Object.fromEntries(entries.filter((e) => e !== null));
}
