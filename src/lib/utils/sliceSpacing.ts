import { getContext, setContext } from 'svelte';

/**
 * «Vertikaler innerer Abstand» (y_padding) and «Innerer Abstand oben / unten gleich»
 * (y_padding_same), common slice fields, for slices that do not handle them themselves:
 * SliceShell provides them, the slice's outermost Bounded claims them (once).
 */
type SliceSpacing = { size: string | null | undefined; same: boolean; claimed: boolean };

const KEY = Symbol('sliceSpacing');

export function provideSliceSpacing(size: string | null | undefined, same = false): void {
	setContext<SliceSpacing>(KEY, { size, same, claimed: false });
}

/** First caller (outermost Bounded of the slice) gets the values; nested ones get undefined */
export function claimSliceSpacing(): { size: string | undefined; same: boolean } | undefined {
	const spacing = getContext<SliceSpacing | undefined>(KEY);
	if (!spacing || spacing.claimed || (!spacing.size && !spacing.same)) return undefined;
	spacing.claimed = true;
	return { size: spacing.size || undefined, same: spacing.same };
}
