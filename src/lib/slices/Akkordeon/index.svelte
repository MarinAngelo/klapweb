<script lang="ts">
	import { pageColors } from '$lib/stores/pageColors';
	const pageColorsStore = pageColors();
	import { _ } from '$lib/stores/i18n';
	import type { Content } from '@prismicio/client';
	import Bounded from '$lib/components/Bounded.svelte';
	import { theme } from '$lib/stores/theme';
	import PrismicRichText from '$lib/components/PrismicRichText.svelte';
	import ImageTextGrid from '$lib/components/ImageTextGrid.svelte';
	import { mapAnimationFromPrimary } from '$lib/utils/animationMapper';
	import { useOpenIndex } from '$lib/utils/useOpenIndex';
	import { reveal } from '$lib/actions/reveal';
	import { shadeColor } from '$lib/utils/color';

	export let slice: Content.AccordionSlice;
	export let context: any = {};
	const p = slice.primary ?? ({} as any);

	const { openIndex, toggleItem } = useOpenIndex(p?.erstes_item_ausgeklappt === false ? null : 0);

	// Animation aus CMS-Feldern mappen
	$: anim = mapAnimationFromPrimary(slice.primary);

	const STAGGER_MS = 150;

	$: leistungenItems = (context?.pageLeistungen ?? []) as Array<{ leistung: any }>;
	$: isLeistungen = (slice.variation as string) === 'leistungen';

	let searchQuery = '';

	function richTextToPlain(field: { text?: string }[]): string {
		if (!Array.isArray(field)) return '';
		return field.map((b) => b.text ?? '').join(' ');
	}

	$: filteredItems =
		p.mit_suche && searchQuery.trim()
			? (p.accordion_items ?? []).filter(
					(item: { label?: string; content?: { text?: string }[] }) => {
						const q = searchQuery.toLowerCase();
						return (
							(item.label ?? '').toLowerCase().includes(q) ||
							richTextToPlain(item.content).toLowerCase().includes(q)
						);
					}
				)
			: (p.accordion_items ?? []);

	/**
	 * Farb-Override-System: CMS-Felder überschreiben Page-Theme-Farben wenn gesetzt.
	 * Alle Felder sind optional (leer = Fallback auf globale Seitenfarbe).
	 *
	 * bg_color      → Hintergrund des inneren Content-Divs (nicht Bounded-Section).
	 *                 Auto-Padding + border-radius wenn gesetzt, damit Schrift nicht am Rand klebt.
	 *                 Angewendet auf: flex-col-Gap-Div (background-color)
	 *
	 * text_color    → Schriftfarbe für den gesamten Slice (Titel, Beschreibung, Labels, Body).
	 *                 Gesetzt via color: + --page-color: (nötig weil app.css h1–h4, p, li auf var(--page-color) zeigen).
	 *                 Angewendet auf: flex-col-Gap-Div
	 *
	 * link_color    → Linkfarbe via --page-link-color CSS-Variable.
	 *                 Angewendet auf: flex-col-Gap-Div
	 *
	 * border_color  → Rahmenfarbe der Akkordeon-Rows + dezenter 11%-Tint als Zeilen-Hintergrund.
	 *                 Fallback: effectiveTextColor (passt automatisch zur Schriftfarbe).
	 *                 Angewendet auf: jeden Row-Wrapper (border-color + background-color)
	 *
	 * contrast_amount → Offset für itemTextColor im geöffneten Panel (siehe unten).
	 */
	$: effectiveBgColor = p.bg_color || $pageColorsStore.pageBgColor;
	$: effectiveTextColor = p.text_color || $pageColorsStore.pageColor;
	$: effectiveLinkColor = p.link_color || $theme.pageLinkColor;
	$: effectiveBorderColor = p.border_color || effectiveTextColor;

	/**
	 * Steuert die Textfarbe des Dropdown-Balkens (klickbare Kopfzeile).
	 * Der ausgeklappte Body übernimmt immer die Seitenfarben (Hintergrund + Text).
	 *
	 * contrast_amount im CMS (oder contrastAmount-Prop) = 0 (Standard):
	 *   Balken-Text in Seiten-Textfarbe
	 *
	 * contrast_amount ≠ 0: manueller Override
	 *   - negativer Wert (z.B. -40) → Balken-Text dunkler
	 *   - positiver Wert (z.B. +40) → Balken-Text heller
	 */
	export let contrastAmount: number = 0;
	$: resolvedContrastAmount = p.contrast_amount ?? contrastAmount;
	$: itemTextColor = resolvedContrastAmount
		? shadeColor(effectiveTextColor || '#000000', resolvedContrastAmount)
		: effectiveTextColor;
	$: isBildUndText = slice.variation === 'bildUndText';
	// Bild und Text: heading level of the item titles (CMS field "Titel-Ebene", default H2)
	$: titleLevel = String((p as any).title_level ?? '');
	// «Runde Ecken ausschalten» (Bild und Text): images, open content and section box square
	$: noRoundedCorners = (p as any).no_rounded_corners === true;
	// Image background / overlay for all entries (element level, Bild und Text)
	$: imageBgColor = ((p as any).image_bg_color as string | null) ?? '';
	$: overlayTransparency = ((p as any).image_overlay_transparency as number | null) ?? 100;
	$: titleTag = /^H[2-6]$/.test(titleLevel) ? titleLevel.toLowerCase() : 'h2';
</script>

<Bounded
	tag="section"
	data-slice-type={slice.slice_type}
	data-slice-variation={slice.variation}
	animate={anim.animate}
	animationOptions={anim.options}
	class={p.mobile_full_width ? 'overflow-x-clip' : ''}
>
	<div
		id="0"
		class="flex flex-col gap-4 {p.mobile_full_width
			? slice.variation === 'bildUndText'
				? p.sektion_rahmen
					? '-mx-[1.3rem] md:mx-0'
					: 'vollbreite-bild-text'
				: p.sektion_rahmen
					? '-mx-[1.3rem] md:mx-0'
					: '-mx-[var(--page-gutter)] md:mx-0'
			: ''} {p.bg_color && !noRoundedCorners
			? p.mobile_full_width
				? 'md:rounded-lg'
				: 'rounded-lg'
			: ''} {p.sektion_rahmen
			? 'sektion-rahmen ' +
				(noRoundedCorners ? '' : p.mobile_full_width ? 'md:rounded-lg' : 'rounded-lg')
			: ''}"
		class:p-6={p.bg_color || p.sektion_rahmen}
		class:acc-border={p.sektion_rahmen}
		style:background-color={effectiveBgColor}
		style:color={effectiveTextColor}
		style:--page-color={effectiveTextColor}
		style:--page-link-color={effectiveLinkColor}
		style:--acc-border={effectiveBorderColor}
		style:--acc-bg={effectiveBgColor}
		style:--acc-item-color={itemTextColor}
	>
		{#if p.heading || p.description || p.mit_suche}
			<div
				class="{p.bg_color || p.sektion_rahmen
					? ''
					: p.mobile_full_width
						? 'px-6 md:px-0'
						: ''} flex flex-col gap-4"
			>
				{#if p.heading}
					<PrismicRichText field={p.heading} />
				{/if}
				{#if p.description}
					<PrismicRichText field={p.description} />
				{/if}
				{#if p.mit_suche}
					<input
						type="search"
						bind:value={searchQuery}
						placeholder={p.suchfeld_platzhalter || $_('Suchen …')}
						class="search-input acc-border acc-bg w-full px-4 py-2 rounded border text-inherit"
					/>
				{/if}
			</div>
		{/if}

		{#if isLeistungen}
			{#each leistungenItems as item, index}
				{@const leistung = item.leistung?.data ?? {}}
				<div
					use:reveal={anim.animate
						? { ...anim.options, delay: (anim.options.delay ?? 500) + index * STAGGER_MS }
						: { direction: 'none' }}
					class="acc-row border-b pb-4 md:rounded-t min-w-0 {p.bg_color
						? 'px-3'
						: p.mobile_full_width && slice.variation === 'bildUndText'
							? 'md:px-3'
							: p.mobile_full_width
								? 'px-6 md:px-3'
								: 'px-3'}"
				>
					<button
						class="acc-item-text text-2xl font-semibold tracking-tight inline-flex items-center justify-between w-full mt-3 py-1"
						aria-haspopup="true"
						aria-expanded={$openIndex === index}
						on:click={() => toggleItem(index)}
					>
						{leistung.label ?? ''}
						<svg
							class="text-page-link w-6 h-6 ml-1 fill-current transform transition-transform shrink-0"
							xmlns="http://www.w3.org/2000/svg"
							viewBox="0 0 20 20"
							class:rotate-180={$openIndex === index}
						>
							<path
								d="M9.293 12.95l.707.707L15.657 8l-1.414-1.414L10 10.828 5.757 6.586 4.343 8z"
							/>
						</svg>
					</button>

					<div id="2" class="collapse-body" class:is-open={$openIndex === index}>
						<div class="overflow-hidden">
							<div class="acc-bg mt-2 px-3 py-2 rounded">
								{#if leistung.beschreibung?.length}
									<PrismicRichText field={leistung.beschreibung} />
								{/if}
							</div>
						</div>
					</div>
				</div>
			{/each}
		{:else}
			{#each filteredItems as item, index}
				<div
					id="1"
					use:reveal={anim.animate
						? { ...anim.options, delay: (anim.options.delay ?? 500) + index * STAGGER_MS }
						: { direction: 'none' }}
					class="acc-row border-b {slice.variation === 'bildUndText'
						? 'pb-0 md:pb-4'
						: 'pb-4'} {noRoundedCorners ? '' : 'md:rounded-t'} min-w-0 {p.bg_color ||
					p.sektion_rahmen
						? 'px-3'
						: p.mobile_full_width
							? 'px-0 md:px-3'
							: 'px-3'}"
				>
					<!-- Bild und Text: Titel als h2–h6 je nach „Titel-Ebene“ (Heading enthält den Button → zugängliches Akkordeon-Muster);
					     Grösse/Schrift kommen global aus app.css -->
					<svelte:element
						this={isBildUndText ? titleTag : 'div'}
						class="accordion-title"
						class:accordion-title-h3={isBildUndText && titleTag === 'h3'}
					>
						<button
							class="acc-item-text {isBildUndText
								? ''
								: 'text-2xl font-semibold tracking-tight'} inline-flex items-center justify-between w-full mt-3 py-1 {isBildUndText
								? 'pb-5 md:pb-1'
								: ''} {!p.bg_color && p.mobile_full_width && !p.sektion_rahmen
								? 'px-6 md:px-0'
								: ''}"
							aria-haspopup="true"
							aria-expanded={$openIndex === index}
							on:click={() => toggleItem(index)}
						>
							{item.label}
							<svg
								class="text-page-link w-6 h-6 ml-1 fill-current transform transition-transform shrink-0"
								xmlns="http://www.w3.org/2000/svg"
								viewBox="0 0 20 20"
								class:rotate-180={$openIndex === index}
							>
								<path
									d="M9.293 12.95l.707.707L15.657 8l-1.414-1.414L10 10.828 5.757 6.586 4.343 8z"
								/>
							</svg>
						</button>
					</svelte:element>

					<div id="2" class="collapse-body" class:is-open={$openIndex === index}>
						<div id="3" class="overflow-hidden">
							<div
								id="4"
								class="acc-bg mt-2 {slice.variation === 'bildUndText'
									? 'pt-2 md:pt-0'
									: 'py-2'} {slice.variation === 'bildUndText'
									? noRoundedCorners
										? ''
										: 'rounded md:rounded-3xl'
									: 'rounded'} {slice.variation === 'bildUndText' ? 'md:px-0' : 'px-3'}"
							>
								{#if slice.variation === 'bildUndText'}
									<ImageTextGrid
										image={'image' in item ? item.image : null}
										text={item.content}
										imageLeft={'standardBildLinks' in item ? item.standardBildLinks : false}
										stacked={'image_on_top' in item ? item.image_on_top === true : false}
										{imageBgColor}
										overlayColor={imageBgColor}
										{overlayTransparency}
										mobilePadding={p.mobile_full_width ? '2rem' : ''}
										mobilePaddingTop={p.mobile_full_width ? '1.5rem' : ''}
										desktopPadding={p.mobile_full_width ? '1.5rem' : ''}
										desktopPaddingY="1.5rem"
										noRoundMobile={p.mobile_full_width}
										noRound={noRoundedCorners}
										noObjectCover
										lupe={'bild_lupe' in item ? (item.bild_lupe ?? false) : false}
									/>
								{:else}
									<PrismicRichText field={item.content} />
								{/if}
							</div>
						</div>
					</div>
				</div>
			{/each}
		{/if}
	</div>
</Bounded>

<style>
	/* h2–h6 keep their global size/font (app.css), but no heading margins inside the accordion */
	.accordion-title {
		margin: 0;
	}
	/* «Titel-Ebene» H3: deliberately one step smaller than the global h3 (accordion lists are dense) */
	.accordion-title-h3 {
		font-size: 1.25rem;
		line-height: 1.75rem;
	}
	@media (min-width: 768px) {
		.accordion-title-h3 {
			font-size: 1.5rem;
			line-height: 2rem;
		}
	}
	button {
		text-align: left;
		min-width: 0;
		overflow-wrap: break-word;
		word-break: break-word;
	}

	@media (max-width: 767px) {
		.vollbreite-bild-text {
			margin-left: -1.5rem;
			margin-right: -1.5rem;
		}
	}

	.sektion-rahmen {
		border-width: 1px;
		border-style: solid;
	}

	@media (max-width: 767px) {
		.bildtext-fullwidth {
			margin-left: -1.5rem;
			margin-right: -1.5rem;
		}
	}

	.search-input::placeholder {
		opacity: 0.5;
	}

	.search-input:focus {
		outline: none;
		box-shadow: 0 0 0 2px currentColor;
	}

	/* Zwingt Listen-Stile zurück */
	:global([data-slice-type='accordion'] ol) {
		list-style-type: decimal !important;
		padding-left: 1.5rem !important;
		margin-bottom: 1rem;
	}

	:global([data-slice-type='accordion'] li) {
		padding-left: 0.5rem;
	}

	/* Mobile: no extra indent — bullet inside the line, list flush with the text (narrow column) */
	@media (max-width: 767px) {
		:global([data-slice-type='accordion'] :is(ul, ol)) {
			list-style-position: inside;
			padding-left: 0 !important;
		}
		:global([data-slice-type='accordion'] li) {
			padding-left: 0;
		}
	}
</style>
