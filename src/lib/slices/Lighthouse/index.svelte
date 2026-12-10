<script lang="ts">
	/**
	 * «Lighthouse-Werte»: Google PageSpeed Insights scores of the home page (mobile), measured daily
	 * by netlify/functions/lighthouse.ts, loaded in the browser via /api/lighthouse. Theme colours only.
	 */
	import { onMount } from 'svelte';
	import { page } from '$app/stores';
	import { isFilled, type RichTextField } from '@prismicio/client';
	import { _ } from '$lib/stores/i18n';
	import { pageColors } from '$lib/stores/pageColors';
	import Bounded from '$lib/components/Bounded.svelte';
	import PrismicRichText from '$lib/components/PrismicRichText.svelte';

	export let slice: {
		id?: string;
		primary: Record<string, unknown>;
		slice_type?: string;
		variation?: string;
	};

	type Scores = {
		performance: number | null;
		accessibility: number | null;
		bestPractices: number | null;
		seo: number | null;
	};

	const pageColorsStore = pageColors();
	const p = slice.primary ?? {};
	$: bgColor = (p.bg_color as string) || $pageColorsStore.pageBgColor;
	$: color = (p.color as string) || $pageColorsStore.pageColor;
	$: titleText = (p.title as { text: string }[] | undefined)?.[0]?.text ?? '';
	const intro = p.text as RichTextField | undefined;
	const showDate = p.show_date !== false;

	$: lang = ($page.data.lang as string) || 'de-ch';

	let scores: Scores | null = null;
	let measuredAt: string | null = null;
	let loading = true;

	onMount(async () => {
		try {
			const resp = await fetch('/api/lighthouse');
			if (resp.ok) {
				const data = await resp.json();
				scores = data.scores ?? null;
				measuredAt = data.measuredAt ?? null;
			}
		} catch {
			scores = null;
		} finally {
			loading = false;
		}
	});

	const CATEGORIES: Array<{ key: keyof Scores; label: string }> = [
		{ key: 'performance', label: 'Geschwindigkeit' },
		{ key: 'accessibility', label: 'Barrierefreiheit' },
		{ key: 'bestPractices', label: 'Best Practices' },
		{ key: 'seo', label: 'SEO' }
	];

	// Same thresholds as Lighthouse
	const rating = (s: number) => (s >= 90 ? 'Gut' : s >= 50 ? 'Verbesserungsbedarf' : 'Schlecht');

	const R = 44;
	const CIRC = 2 * Math.PI * R;
	const dash = (s: number) => `${((s / 100) * CIRC).toFixed(1)} ${CIRC.toFixed(1)}`;

	$: shown = scores
		? CATEGORIES.filter((c) => scores?.[c.key] != null).map((c) => ({
				...c,
				score: scores?.[c.key] as number
			}))
		: [];

	const fmtDate = (iso: string, locale: string) =>
		new Date(iso).toLocaleDateString(locale === 'de-ch' ? 'de-CH' : locale, {
			day: 'numeric',
			month: 'long',
			year: 'numeric'
		});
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
	{#if intro && isFilled.richText(intro)}
		<div class="mb-8"><PrismicRichText field={intro} /></div>
	{/if}

	{#if loading}
		<p class="text-muted" aria-live="polite">{$_('Werte werden geladen…')}</p>
	{:else if shown.length}
		<ul class="m-0 grid list-none grid-cols-2 gap-4 p-0 sm:gap-6 md:grid-cols-4">
			{#each shown as item}
				<li
					class="scope-tint flex min-w-0 flex-col items-center gap-2 rounded-2xl px-2 py-5 text-center sm:p-6"
				>
					<svg
						viewBox="0 0 100 100"
						class="h-20 w-20 sm:h-24 sm:w-24"
						role="img"
						aria-label={$_('{label}: {n} von 100')
							.replace('{label}', $_(item.label))
							.replace('{n}', String(item.score))}
					>
						<circle
							cx="50"
							cy="50"
							r={R}
							fill="none"
							stroke="currentColor"
							stroke-width="8"
							class="opacity-20"
						/>
						<circle
							cx="50"
							cy="50"
							r={R}
							fill="none"
							stroke="currentColor"
							stroke-width="8"
							stroke-linecap="round"
							stroke-dasharray={dash(item.score)}
							transform="rotate(-90 50 50)"
						/>
						<text
							x="50"
							y="50"
							text-anchor="middle"
							dominant-baseline="central"
							fill="currentColor"
							font-size="28"
							font-weight="700">{item.score}</text
						>
					</svg>
					<strong class="text-sm [hyphens:auto] sm:text-base">{$_(item.label)}</strong>
					<span class="text-muted text-sm">{$_(rating(item.score))}</span>
				</li>
			{/each}
		</ul>
		{#if showDate && measuredAt}
			<p class="text-muted mt-6 text-sm">
				{$_('Gemessen mit Lighthouse (Mobil) am {date}').replace(
					'{date}',
					fmtDate(measuredAt, lang)
				)}
			</p>
		{/if}
	{:else}
		<p class="text-muted">{$_('Zurzeit sind keine Messwerte verfügbar.')}</p>
	{/if}
</Bounded>
