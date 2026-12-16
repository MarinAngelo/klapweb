<script lang="ts">
	import PrismicLink from '$lib/components/PrismicLink.svelte';
	import { page } from '$app/stores';
	import { t } from '$lib/i18n/t';
	import { getBeauftragunHref } from '$lib/utils/beauftragungHref';
	import { theme } from '$lib/stores/theme';
	import SvgIcons from '$lib/components/SvgIcons.svelte';

	export let link: any = undefined;
	// Für plain-URL-Fälle (kein Prismic-Link-Objekt)
	export let href: string | undefined = undefined;

	// Wir initialisieren text als undefined, um den Default reaktiv zu setzen
	export let text: string | undefined = undefined;

	// Props für Farbüberschreibungen — wenn nicht übergeben, greifen die CSS-Variablen
	export let color: string | undefined = undefined;
	export let bgColor: string | undefined = undefined;
	export let hoverColor: string | undefined = undefined;
	export let hoverBgColor: string | undefined = undefined;
	// CMS-konfigurierter Button-Stil (Name aus Theme › Button-Stile Gruppe)
	export let styleName: string | undefined = undefined;
	// Globaler Button-Stil via CSS-Var-Nummer (Legacy, bleibt für Abwärtskompatibilität)
	export let variant: '1' | '2' | '3' | 'link' | undefined = undefined;
	// 'responsive' = slightly smaller on mobile, md from tablet (e.g. confirmation pages)
	export let size: 'sm' | 'md' | 'lg' | 'responsive' = 'md';
	// Runde Ecken: true = rounded-full (Standard), false = leicht abgerundet
	export let rounded: boolean = true;
	// Abstand unten (mb-6 Standard, false = kein Abstand)
	export let mb: boolean = true;
	// Optionales Standard-Icon vor dem Buttontext, z.B. left/right/up/down
	export let leadingIcon: string | undefined = undefined;

	$: sizeClass =
		size === 'sm'
			? 'px-3 py-1.5 text-sm'
			: size === 'lg'
				? 'px-10 py-4 text-lg'
				: size === 'responsive'
					? 'px-5 py-2 text-sm md:px-6 md:py-3 md:text-base'
					: 'px-6 py-3 text-base';

	$: roundedClass = rounded ? 'rounded-full' : 'rounded';
	$: mbClass = mb ? 'mb-6' : '';

	// Ermittle aktuelle Sprache für den Standard-Text
	$: lang = $page.data.lang || 'de-ch';
	$: finalText = text || t('Mehr erfahren', lang);

	$: beauftragungHref = getBeauftragunHref(link, $page.params.uid);

	// CMS Button-Stil Lookup — findet Eintrag per Slug (legacy) oder Label (neuer CMS-Wert)
	$: stileEntry = styleName
		? ($theme.buttonStile ?? []).find((s) => s.name === styleName || s.label === styleName)
		: undefined;
	$: resolvedStyleSlug = stileEntry?.name || styleName;
	$: resolvedIcon = stileEntry?.icon || undefined;

	$: resolvedColor =
		color ||
		(resolvedStyleSlug
			? `var(--btn-${resolvedStyleSlug}-color, var(--page-button-color))`
			: variant
				? `var(--btn-${variant}-color)`
				: 'var(--page-button-color)');
	$: resolvedBgColor =
		bgColor ||
		(resolvedStyleSlug
			? `var(--btn-${resolvedStyleSlug}-bg, var(--page-button-bg-color))`
			: variant
				? `var(--btn-${variant}-bg)`
				: 'var(--page-button-bg-color)');
	$: resolvedHoverColor =
		hoverColor ||
		(resolvedStyleSlug
			? `var(--btn-${resolvedStyleSlug}-hover-color, var(--page-button-hover-color))`
			: variant
				? `var(--btn-${variant}-hover-color)`
				: 'var(--page-button-hover-color)');
	$: resolvedHoverBgColor =
		hoverBgColor ||
		(resolvedStyleSlug
			? `var(--btn-${resolvedStyleSlug}-hover-bg, var(--page-button-hover-bg-color))`
			: variant
				? `var(--btn-${variant}-hover-bg)`
				: 'var(--page-button-hover-bg-color)');

	$: baseClass = `btn-dynamic button-prismic-link inline-flex items-center gap-2 ${sizeClass} ${roundedClass} ${mbClass} font-semibold border transition duration-200 ease-in-out`;
	// Only CSS variables (CMS/theme values); colors applied by .btn-dynamic (app.css)
	$: baseStyle = `--btn-bg: ${resolvedBgColor}; --btn-color: ${resolvedColor}; --hover-text-color: ${resolvedHoverColor}; --hover-bg-color: ${resolvedHoverBgColor}; --focus-ring-color: ${resolvedColor};`;
</script>

{#if href}
	<a {href} class={baseClass} style={baseStyle}>
		{#if leadingIcon}<SvgIcons
				name={leadingIcon}
				size="1em"
			/>&nbsp;{/if}{finalText}{#if resolvedIcon}&nbsp;<SvgIcons
				name={resolvedIcon}
				size="1em"
				color={stileEntry?.color || 'currentColor'}
			/>{/if}
	</a>
{:else if link}
	{#if beauftragungHref}
		<a href={beauftragungHref} class={baseClass} style={baseStyle}>
			{#if leadingIcon}<SvgIcons
					name={leadingIcon}
					size="1em"
				/>&nbsp;{/if}{finalText}{#if resolvedIcon}&nbsp;<SvgIcons
					name={resolvedIcon}
					size="1em"
					color="currentColor"
				/>{/if}
		</a>
	{:else}
		<PrismicLink field={link} class={baseClass} style={baseStyle}>
			{#if leadingIcon}<SvgIcons
					name={leadingIcon}
					size="1em"
				/>&nbsp;{/if}{finalText}{#if resolvedIcon}&nbsp;<SvgIcons
					name={resolvedIcon}
					size="1em"
					color="currentColor"
				/>{/if}
		</PrismicLink>
	{/if}
{:else}
	<button type="submit" class={baseClass} style={baseStyle} disabled={$$props.disabled} on:click>
		{#if leadingIcon}<SvgIcons
				name={leadingIcon}
				size="1em"
			/>&nbsp;{/if}{finalText}{#if resolvedIcon}&nbsp;<SvgIcons
				name={resolvedIcon}
				size="1em"
				color={stileEntry?.color || 'currentColor'}
			/>{/if}
	</button>
{/if}

<style>
	:global(.button-prismic-link:not(:disabled):hover),
	:global(.button-prismic-link:not(:disabled):focus-visible) {
		color: var(--hover-text-color) !important;
		background-color: var(--hover-bg-color) !important;
		border-color: var(--hover-text-color) !important;
	}
	/* Focus frame in the border colour of the hover state (visible on the page background) */
	:global(.button-prismic-link:focus-visible) {
		outline: 1px solid var(--hover-text-color);
		outline-offset: 2px;
	}
</style>
