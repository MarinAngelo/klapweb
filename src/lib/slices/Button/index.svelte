<script lang="ts">
	import { _ } from '$lib/stores/i18n';
	import { isFilled } from '@prismicio/client';
	import PrismicLink from '$lib/components/PrismicLink.svelte';
	import { theme } from '$lib/stores/theme';
	import { page } from '$app/stores';
	import Bounded from '$lib/components/Bounded.svelte';
	import SvgIcons from '$lib/components/SvgIcons.svelte';
	import { getBeauftragunHref } from '$lib/utils/beauftragungHref';
	import { mapAnimation } from '$lib/utils/animationMapper';
	import AddToCartButton from '$lib/components/AddToCartButton.svelte';
	import { calcDisplayPrice } from '$lib/pricing';
	import SearchDialog from '$lib/components/SearchDialog.svelte';
	import { onMount } from 'svelte';
	import { createClient } from '$lib/prismicio';
	import { linkHref } from '$lib/stores/linkContext';
	import { findBookingPage, bookingHref } from '$lib/utils/bookingPage';

	export let slice: any;
	export let slices: any;
	export let context: any;
	export let index: any;

	const sizeMap: Record<string, string> = {
		Klein: 'px-3 py-1.5 text-sm',
		Mittel: 'px-6 py-3 text-base',
		Gross: 'px-10 py-4 text-lg'
	};

	const alignMap: Record<string, string> = {
		Links: 'flex justify-start',
		Mitte: 'flex justify-center',
		Rechts: 'flex justify-end'
	};

	const yPaddingMap: Record<string, string> = {
		'kein Abstand': 'none',
		wenig: 'sm-top',
		mittel: 'base-top',
		gross: 'lg-top'
	};

	$: p = slice.primary ?? {};
	$: sizeClass = sizeMap[p.button_size] ?? sizeMap['Mittel'];
	$: alignClass = alignMap[p.button_align] ?? alignMap['Mitte'];
	$: mobileFullWidth = p.mobile_full_width ?? false;
	$: yPadding = (yPaddingMap[p.y_padding] ?? 'base-top') as
		| 'none'
		| 'sm-top'
		| 'base-top'
		| 'lg-top';

	$: btnStyleName = p.button_style?.uid || undefined;
	$: btnStyleEntry = btnStyleName
		? ($theme.buttonStile ?? []).find((s) => s.name === btnStyleName)
		: undefined;
	$: btnIcon = btnStyleEntry?.icon || undefined;
	$: buttonColor =
		p.button_color ||
		(btnStyleName
			? `var(--btn-${btnStyleName}-color, var(--page-button-color))`
			: $theme.pageButtonColor);
	$: buttonBgColor =
		p.button_bg_color ||
		(btnStyleName
			? `var(--btn-${btnStyleName}-bg, var(--page-button-bg-color))`
			: $theme.pageButtonBgColor);
	$: buttonHoverColor =
		p.button_hover_color ||
		(btnStyleName
			? `var(--btn-${btnStyleName}-hover-color, var(--page-button-hover-color))`
			: $theme.pageButtonHoverColor);
	$: buttonHoverBgColor =
		p.button_hover_bg_color ||
		(btnStyleName
			? `var(--btn-${btnStyleName}-hover-bg, var(--page-button-hover-bg-color))`
			: $theme.pageButtonHoverBgColor);
	$: beauftragungHref = getBeauftragunHref(p.button_link, $page.params.uid);

	// Kauf-Schaltfläche: the package page can also go into the cart (with Leistungen)
	$: pageData = ($page.data?.page?.data ?? {}) as Record<string, any>;
	$: cartItem =
		slice.variation === 'kauf' && $page.params.uid && pageData.ecommerce_active
			? {
					type: 'page' as const,
					uid: $page.params.uid,
					label: pageData.title?.[0]?.text || $page.params.uid,
					price: calcDisplayPrice(
						pageData.ecommerce_price_chf ?? null,
						pageData.ecommerce_discount_percent ?? null,
						pageData.ecommerce_deposit_percent ??
							$page.data?.settings?.data?.global_deposit_percent ??
							null
					),
					billingType: pageData.ecommerce_billing_type || null
				}
			: null;
	$: cartButtonSize =
		({ Klein: 'sm', Mittel: 'md', Gross: 'lg' } as Record<string, 'sm' | 'md' | 'lg'>)[
			p.button_size
		] ?? 'md';
	// Variation «Suche»: field + button in one element; submit opens the dialog with the term,
	// which searches the current page and jumps to the match
	let searchOpen = false;
	let searchQuery = '';
	const inputSizeMap: Record<string, string> = {
		Klein: 'pl-4 pr-2 text-sm',
		Mittel: 'pl-5 pr-3 text-base',
		Gross: 'pl-6 pr-3 text-lg'
	};
	$: inputSizeClass = inputSizeMap[p.button_size] ?? inputSizeMap['Mittel'];
	$: anim = mapAnimation(p.animate, p.anim_direction, p.anim_delay, p.anim_duration);

	// Variation «Termin»: booking page with the chosen offer preselected (?angebot=<uid>).
	// «Buchungsseite» empty → first page with a form «Mit Termin»; none → no button
	let detectedBookingPage: any = null;
	$: bookingPage = isFilled.link(p.booking_page) ? p.booking_page : detectedBookingPage;
	$: terminHref = bookingHref(
		bookingPage ? $linkHref(bookingPage) || '' : '',
		isFilled.link(p.offer) ? p.offer.uid : null
	);
	onMount(() => {
		if (slice.variation !== 'termin' || isFilled.link(slice.primary?.booking_page)) return;
		findBookingPage(createClient() as any, $page.data.lang).then(
			(link) => (detectedBookingPage = link)
		);
	});
</script>

<Bounded
	tag="section"
	{yPadding}
	marginTopSize={p.margin_top}
	data-slice-type={slice.slice_type}
	data-slice-variation={slice.variation}
	animate={anim.animate}
	animationOptions={anim.options}
	class={slice.primary.mobile_full_width ? 'overflow-x-clip' : ''}
>
	<div
		class="{alignClass} flex-wrap items-center gap-3 {slice.primary.mobile_full_width
			? '-mx-[var(--page-gutter)] md:mx-0 px-[var(--page-gutter)] md:px-0'
			: ''}"
	>
		{#if slice.variation === 'suche'}
			<form
				role="search"
				data-page-search-ignore
				on:submit|preventDefault={() => (searchOpen = true)}
				class="search-combo flex items-stretch rounded-full border overflow-hidden {mobileFullWidth
					? 'w-full sm:w-auto'
					: ''}"
				style:--btn-bg={buttonBgColor}
				style:--btn-color={buttonColor}
				style:--hover-text-color={buttonHoverColor}
				style:--hover-bg-color={buttonHoverBgColor}
				style:--focus-ring-color={buttonColor}
			>
				<input
					type="search"
					bind:value={searchQuery}
					placeholder={p.search_placeholder || $_('Suchen …')}
					aria-label={$_('Diese Seite durchsuchen')}
					class="search-combo-input min-w-0 flex-1 border-0 bg-transparent text-page focus:outline-none focus:ring-0 {inputSizeClass}"
				/>
				<button
					type="submit"
					class="btn-dynamic button-prismic-link font-semibold rounded-full border-0 transition duration-200 ease-in-out cursor-pointer inline-flex shrink-0 items-center gap-2 {sizeClass}"
				>
					<svg
						width="1em"
						height="1em"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2.5"
						stroke-linecap="round"
						aria-hidden="true"
					>
						<circle cx="11" cy="11" r="7" />
						<path d="M20 20l-3.5-3.5" />
					</svg>
					{p.button_text || $_('Suchen')}
				</button>
			</form>
			{#if searchOpen}
				<SearchDialog
					scope="page"
					placeholder={p.search_placeholder}
					initialQuery={searchQuery}
					onClose={() => (searchOpen = false)}
				/>
			{/if}
		{:else if slice.variation === 'kauf'}
			<a
				href="/beauftragung{$page.params.uid
					? `?dienstleistung=${encodeURIComponent($page.params.uid)}`
					: ''}"
				class="btn-dynamic button-prismic-link font-semibold rounded-full border transition duration-200 ease-in-out {sizeClass} {mobileFullWidth
					? 'flex w-full items-center justify-center sm:inline-flex sm:items-center sm:w-auto'
					: 'inline-flex items-center gap-2'}"
				style:--btn-bg={buttonBgColor}
				style:--btn-color={buttonColor}
				style:--hover-text-color={buttonHoverColor}
				style:--hover-bg-color={buttonHoverBgColor}
				style:--focus-ring-color={buttonColor}
			>
				{p.button_text || $_('Jetzt beauftragen')}{#if btnIcon}&nbsp;<SvgIcons
						name={btnIcon}
						size="1em"
						color={btnStyleEntry?.color || 'currentColor'}
					/>{/if}
			</a>
			{#if cartItem}
				<AddToCartButton item={cartItem} size={cartButtonSize} />
			{/if}
		{:else if slice.variation === 'termin'}
			{#if terminHref}
				<a
					href={terminHref}
					class="btn-dynamic button-prismic-link font-semibold rounded-full border transition duration-200 ease-in-out {sizeClass} {mobileFullWidth
						? 'flex w-full items-center justify-center sm:inline-flex sm:items-center sm:w-auto'
						: 'inline-flex items-center gap-2'}"
					style:--btn-bg={buttonBgColor}
					style:--btn-color={buttonColor}
					style:--hover-text-color={buttonHoverColor}
					style:--hover-bg-color={buttonHoverBgColor}
					style:--focus-ring-color={buttonColor}
				>
					{p.button_text || $_('Termin buchen')}{#if btnIcon}&nbsp;<SvgIcons
							name={btnIcon}
							size="1em"
							color={btnStyleEntry?.color || 'currentColor'}
						/>{/if}
				</a>
			{/if}
		{:else if isFilled.link(p.button_link)}
			{#if beauftragungHref}
				<a
					href={beauftragungHref}
					class="btn-dynamic button-prismic-link font-semibold rounded-full border transition duration-200 ease-in-out {sizeClass} {mobileFullWidth
						? 'flex w-full items-center justify-center sm:inline-flex sm:items-center sm:w-auto'
						: 'inline-flex items-center gap-2'}"
					style:--btn-bg={buttonBgColor}
					style:--btn-color={buttonColor}
					style:--hover-text-color={buttonHoverColor}
					style:--hover-bg-color={buttonHoverBgColor}
					style:--focus-ring-color={buttonColor}
				>
					{p.button_text || $_('Mehr erfahren')}{#if btnIcon}&nbsp;<SvgIcons
							name={btnIcon}
							size="1em"
							color={btnStyleEntry?.color || 'currentColor'}
						/>{/if}
				</a>
			{:else}
				<PrismicLink
					field={p.button_link}
					class="btn-dynamic button-prismic-link font-semibold rounded-full border transition duration-200 ease-in-out {sizeClass} {mobileFullWidth
						? 'flex w-full items-center justify-center sm:inline-flex sm:items-center sm:w-auto'
						: 'inline-flex items-center gap-2'}"
					style="--btn-bg: {buttonBgColor}; --btn-color: {buttonColor}; --hover-text-color: {buttonHoverColor}; --hover-bg-color: {buttonHoverBgColor}; --focus-ring-color: {buttonColor};"
				>
					{p.button_text || $_('Mehr erfahren')}{#if btnIcon}&nbsp;<SvgIcons
							name={btnIcon}
							size="1em"
							color={btnStyleEntry?.color || 'currentColor'}
						/>{/if}
				</PrismicLink>
			{/if}
		{/if}
	</div>
</Bounded>

<style>
	/* Field + button as one pill: neutral frame (button may be filled or outlined), button flush right */
	.search-combo {
		border-color: color-mix(in srgb, var(--page-color) 30%, transparent);
	}
	.search-combo:focus-within {
		box-shadow: 0 0 0 2px var(--focus-ring-color);
	}
	.search-combo-input::-webkit-search-cancel-button {
		cursor: pointer;
	}
</style>
