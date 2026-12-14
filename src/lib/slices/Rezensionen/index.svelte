<script lang="ts">
	/**
	 * «Rezensionen»: Google reviews (loaded in the browser via /api/rezensionen, the place is
	 * configured in Prismic) plus reviews entered by hand (any platform). Feature `rezensionen`.
	 */
	import { onMount } from 'svelte';
	import { page } from '$app/stores';
	import { isFilled, type LinkField, type RichTextField } from '@prismicio/client';
	import { _ } from '$lib/stores/i18n';
	import { pageColors } from '$lib/stores/pageColors';
	import Bounded from '$lib/components/Bounded.svelte';
	import PrismicRichText from '$lib/components/PrismicRichText.svelte';
	import PrismicLink from '$lib/components/PrismicLink.svelte';
	import Stars from './Stars.svelte';

	export let slice: {
		id?: string;
		primary: Record<string, unknown>;
		slice_type?: string;
		variation?: string;
	};

	type GoogleData = {
		placeName: string;
		rating: number | null;
		count: number | null;
		mapsUrl?: string;
		reviews: Array<{
			author: string;
			authorUrl?: string;
			rating: number;
			text: string;
			relativeDate?: string;
			url?: string;
		}>;
	};
	type ManualReview = {
		platform?: string;
		author?: string;
		rating?: string;
		text?: RichTextField;
		date?: string;
		link?: LinkField;
	};

	const pageColorsStore = pageColors();
	const p = slice.primary ?? {};
	$: bgColor = (p.bg_color as string) || $pageColorsStore.pageBgColor;
	$: color = (p.color as string) || $pageColorsStore.pageColor;
	$: cardBgColor = (p.card_bg_color as string) || undefined;
	$: titleText = (p.title as { text: string }[] | undefined)?.[0]?.text ?? '';
	const showSummary = p.show_summary !== false;
	const maxReviews = Number(p.max_reviews) > 0 ? Number(p.max_reviews) : 5;
	const hasGooglePlace = !!String(p.google_place ?? '').trim();
	const manual = ((p.reviews as ManualReview[] | undefined) ?? []).filter(
		(r) => r.author || isFilled.richText(r.text)
	);

	$: lang = ($page.data.lang as string) || 'de-ch';
	const fmtDate = (iso: string) =>
		new Date(iso).toLocaleDateString(lang === 'de-ch' ? 'de-CH' : lang, {
			day: 'numeric',
			month: 'long',
			year: 'numeric'
		});

	let google: GoogleData | null = null;
	let loading = hasGooglePlace;

	onMount(async () => {
		const docId = ($page.data.page as { id?: string } | undefined)?.id;
		if (!hasGooglePlace || !docId || !slice.id) {
			loading = false;
			return;
		}
		try {
			const params = new URLSearchParams({ doc: docId, slice: slice.id });
			const resp = await fetch(`/api/rezensionen?${params}`);
			google = resp.ok ? ((await resp.json()).google ?? null) : null;
		} catch {
			google = null;
		} finally {
			loading = false;
		}
	});

	$: googleReviews = (google?.reviews ?? []).slice(0, maxReviews);
</script>

<Bounded
	class="color-scope"
	tag="section"
	style="--scope-bg: {bgColor}; --scope-color: {color}; --page-color: {color};"
	data-slice-type={slice.slice_type}
	data-slice-variation={slice.variation}
>
	{#if titleText}
		<h2 class="mb-6">{titleText}</h2>
	{/if}

	{#if showSummary && google?.rating}
		<p class="mb-8 flex flex-wrap items-center gap-x-3 gap-y-1">
			<strong class="text-2xl"
				>{google.rating.toLocaleString(lang, { maximumFractionDigits: 1 })}</strong
			>
			<Stars rating={google.rating} />
			{#if google.count}
				<span class="text-muted">
					{$_('{n} Rezensionen auf Google').replace('{n}', google.count.toLocaleString(lang))}
				</span>
			{/if}
			{#if google.mapsUrl}
				<a href={google.mapsUrl} target="_blank" rel="noopener" class="underline">
					{$_('Alle Rezensionen auf Google')}
				</a>
			{/if}
		</p>
	{/if}

	{#if loading && !manual.length}
		<p class="text-muted" aria-live="polite">{$_('Rezensionen werden geladen…')}</p>
	{/if}

	{#if googleReviews.length || manual.length}
		<ul class="m-0 grid list-none gap-6 p-0 sm:grid-cols-2 lg:grid-cols-3">
			{#each googleReviews as review}
				<li
					class="scope-tint flex flex-col gap-3 rounded-2xl p-6"
					style:background-color={cardBgColor}
				>
					<Stars rating={review.rating} />
					{#if review.text}
						<p class="m-0 whitespace-pre-line">{review.text}</p>
					{/if}
					<p class="m-0 mt-auto text-sm">
						{#if review.authorUrl}
							<a href={review.authorUrl} target="_blank" rel="noopener" class="font-bold"
								>{review.author}</a
							>
						{:else}
							<strong>{review.author}</strong>
						{/if}
						<br />
						<span class="text-muted">
							{#if review.url}
								<a href={review.url} target="_blank" rel="noopener" class="underline">Google</a>
							{:else}
								Google
							{/if}
							{#if review.relativeDate}· {review.relativeDate}{/if}
						</span>
					</p>
				</li>
			{/each}
			{#each manual as review}
				<li
					class="scope-tint flex flex-col gap-3 rounded-2xl p-6"
					style:background-color={cardBgColor}
				>
					<Stars rating={Number(review.rating) || 5} />
					{#if isFilled.richText(review.text)}
						<div class="[&>p]:m-0"><PrismicRichText field={review.text} /></div>
					{/if}
					<p class="m-0 mt-auto text-sm">
						{#if review.author}<strong>{review.author}</strong><br />{/if}
						<span class="text-muted">
							{#if review.platform && review.platform !== 'Andere'}
								{#if isFilled.link(review.link)}
									<PrismicLink field={review.link} class="underline">{review.platform}</PrismicLink>
								{:else}
									{review.platform}
								{/if}
							{:else if isFilled.link(review.link)}
								<PrismicLink field={review.link} class="underline"
									>{$_('Zur Rezension')}</PrismicLink
								>
							{/if}
							{#if review.date}· {fmtDate(review.date)}{/if}
						</span>
					</p>
				</li>
			{/each}
		</ul>
	{/if}
</Bounded>
