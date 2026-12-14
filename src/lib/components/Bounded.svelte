<script lang="ts">
	import { claimSliceSpacing } from '$lib/utils/sliceSpacing';
	import clsx from 'clsx';
	import { isMobile } from '$lib/stores/isMobile';
	import { reveal, type RevealOptions } from '$lib/actions/reveal';

	export let tag = 'section';
	export let yPadding: 'none' | 'sm' | 'sm-top' | 'base' | 'base-top' | 'lg' | 'lg-top' =
		'base-top';
	/** CMS-Felder y_padding_same + y_padding direkt übergeben — Mapping passiert zentral hier.
	 *  Wenn gesetzt, überschreibt dies das manuelle yPadding. */
	export let yPaddingSame: boolean | undefined = undefined;
	export let yPaddingSize: string | undefined = undefined; // 'kein Abstand' | 'wenig' | 'mittel' | 'gross'
	/** CMS-Feld für den äußeren oberen Abstand (margin-top). */
	export let marginTopSize: string | undefined = undefined; // 'wenig' | 'mittel' | 'gross'
	/** CMS-gesteuerte Abstände (überschreibt yPadding für die jeweilige Achse) */
	export let paddingTop: string | undefined = undefined;
	export let paddingBottom: string | undefined = undefined;
	/** Fertige Tailwind-Klassen (überschreibt paddingTop/paddingBottom komplett) */
	export let paddingTopClass: string | undefined = undefined;
	export let paddingBottomClass: string | undefined = undefined;
	export let collapsible = true;
	export let specialLayout = false;

	export let animate: boolean = false;
	export let animationOptions: RevealOptions = {};

	export let fullWidth: boolean = false;
	export let noPadding: boolean = false;
	export let fullHeight: boolean = false;
	export let elementRef: HTMLElement | null = null;
	/** Optionaler Hintergrund nur für den inneren Standard-Container. */
	export let innerBackgroundColor: string | undefined = undefined;

	// CMS-Label → Tailwind-Klassen
	const ptMap: Record<string, string> = {
		Kein: 'pt-0',
		Klein: 'pt-8 md:pt-10',
		Mittel: 'pt-20 md:pt-28',
		Gross: 'pt-32 md:pt-48'
	};
	const pbMap: Record<string, string> = {
		Kein: 'pb-0',
		Klein: 'pb-8 md:pb-10',
		Mittel: 'pb-20 md:pb-28',
		Gross: 'pb-32 md:pb-48'
	};
	const mtMap: Record<string, string> = {
		wenig: 'mt-8 md:mt-10',
		mittel: 'mt-20 md:mt-28',
		// Äusserer Abstand darf nicht grösser als das Standard-Padding oben werden.
		gross: 'mt-20 md:mt-28'
	};

	// yPadding → Einzelachsen (Rückwärtskompatibilität)
	const yTop: Record<string, string> = {
		none: '',
		sm: 'pt-8 md:pt-10',
		'sm-top': 'pt-8 md:pt-10',
		base: 'pt-20 md:pt-28',
		'base-top': 'pt-20 md:pt-28',
		lg: 'pt-32 md:pt-48',
		'lg-top': 'pt-32 md:pt-48'
	};
	const yBottom: Record<string, string> = {
		none: 'pb-0',
		sm: 'pb-8 md:pb-10',
		'sm-top': 'pb-0',
		base: 'pb-20 md:pb-28',
		'base-top': 'pb-0',
		lg: 'pb-32 md:pb-48',
		'lg-top': 'pb-0'
	};
	const innerHorizontalPadding: Record<string, string> = {
		none: 'px-0',
		sm: 'px-4 md:px-5',
		'sm-top': 'px-4 md:px-5',
		base: 'px-10 md:px-14',
		'base-top': 'px-10 md:px-14',
		lg: 'px-16 md:px-24',
		'lg-top': 'px-16 md:px-24'
	};

	// CMS-Label (y_padding) + Toggle (y_padding_same) → yPadding-Schlüssel.
	// Einzige Stelle im Projekt, die dieses Mapping kennt.
	function resolveYPadding(size: string, same: boolean): string {
		switch (size) {
			case 'kein Abstand':
				return 'none';
			case 'wenig':
				return same ? 'sm' : 'sm-top';
			case 'gross':
				return same ? 'lg' : 'lg-top';
			default: // 'mittel' oder leer
				return same ? 'base' : 'base-top';
		}
	}

	// «Vertikaler innerer Abstand» / «oben / unten gleich» from SliceShell (slices without own
	// handling): size replaces the default size, «gleich» adds the bottom spacing; otherwise the
	// default stays (size and shape). Never overrides a deliberate 'none' (fullscreen / banner overlap)
	const sliceSpacing = claimSliceSpacing();
	const DEFAULT_SIZE: Record<string, string> = {
		sm: 'wenig',
		'sm-top': 'wenig',
		base: 'mittel',
		'base-top': 'mittel',
		lg: 'gross',
		'lg-top': 'gross'
	};

	$: resolvedYPadding =
		yPaddingSize !== undefined || yPaddingSame !== undefined
			? resolveYPadding(yPaddingSize ?? '', yPaddingSame ?? false)
			: sliceSpacing && yPadding !== 'none'
				? resolveYPadding(
						sliceSpacing.size ?? DEFAULT_SIZE[yPadding] ?? '',
						sliceSpacing.same || ['sm', 'base', 'lg'].includes(yPadding)
					)
				: yPadding;

	$: topClass =
		paddingTopClass !== undefined
			? paddingTopClass
			: paddingTop != null
				? (ptMap[paddingTop] ?? '')
				: (yTop[resolvedYPadding] ?? '');
	$: bottomClass =
		paddingBottomClass !== undefined
			? paddingBottomClass
			: paddingBottom != null
				? (pbMap[paddingBottom] ?? '')
				: (yBottom[resolvedYPadding] ?? '');
	$: marginTopClass = marginTopSize ? (mtMap[marginTopSize] ?? '') : '';
	$: innerHorizontalPaddingClass = innerHorizontalPadding[resolvedYPadding] ?? 'px-10 md:px-14';

	$: finalOptions = animate
		? { duration: 2000, delay: 100, ...animationOptions }
		: { direction: 'none' as const };
</script>

<svelte:element
	this={tag}
	bind:this={elementRef}
	use:reveal={finalOptions}
	data-collapsible={collapsible}
	{...$$restProps}
	class={clsx(
		!noPadding && !innerBackgroundColor && 'px-[var(--page-gutter)]',
		specialLayout && isMobile && 'px-0',
		marginTopClass,
		!innerBackgroundColor && topClass,
		!innerBackgroundColor && bottomClass,
		fullHeight && 'flex flex-col',
		$$props.class
	)}
>
	<div
		class={clsx(
			'mx-auto w-full relative overflow-visible',
			innerBackgroundColor && !noPadding && innerHorizontalPaddingClass,
			innerBackgroundColor && topClass,
			innerBackgroundColor && bottomClass
		)}
		class:flex-1={fullHeight}
		class:flex={fullHeight}
		class:flex-col={fullHeight}
		class:min-h-0={fullHeight}
		style:max-width={!fullWidth ? 'var(--container-max-width, 72rem)' : undefined}
		style:background-color={innerBackgroundColor}
	>
		<slot />
	</div>
</svelte:element>
