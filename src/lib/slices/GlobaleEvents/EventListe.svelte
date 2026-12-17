<script lang="ts">
	// Variation «Liste»: all events of the language, upcoming and past in two chronological tables
	import { onMount } from 'svelte';
	import { page } from '$app/stores';
	import { createClient } from '$lib/prismicio';
	import { _ } from '$lib/stores/i18n';
	import { formatEventDateRange } from '$lib/utils/formatDate';
	import { isFilled } from '@prismicio/client';
	import { pageColors } from '$lib/stores/pageColors';
	import { mapAnimationFromPrimary } from '$lib/utils/animationMapper';
	import Bounded from '$lib/components/Bounded.svelte';
	import PrismicRichText from '$lib/components/PrismicRichText.svelte';
	import { linkHref } from '$lib/stores/linkContext';
	import { eventList, eventPages } from './events';

	export let slice: any;

	const pageColorsStore = pageColors();
	$: p = slice.primary ?? {};
	$: anim = mapAnimationFromPrimary(slice.primary);
	$: textColor = p.color || $pageColorsStore.pageColor;
	$: bgColor = p.bg_color || $pageColorsStore.pageBgColor;
	$: mobileFullWidth = p.mobile_full_width ?? false;

	let upcoming: Record<string, any>[] = [];
	let past: Record<string, any>[] = [];
	let loading = true;
	// Event id → page showing it (Eventmanagement «Standard»)
	let pages = new Map<string, Record<string, unknown>>();

	// Only slice type + variation + linked event of each page (keeps the response small)
	const eventPagesQuery = `{
  page {
    slices {
      ...on globale_events {
        variation {
          ...on default {
            primary {
              events
            }
          }
        }
      }
    }
  }
}`;

	// Page of the event, otherwise of its parent (series)
	function eventHref(ev: Record<string, any>, map: typeof pages): string | null {
		const link = map.get(ev._eventId) ?? (ev._parentId ? map.get(ev._parentId) : undefined);
		return link ? ($linkHref(link) ?? null) : null;
	}

	$: locale = $page.data.lang || 'de-CH';

	// Status worth showing next to the title (CMS values of the field «Status»)
	const NOTED_STATUS = ['Abgesagt', 'Verschoben', 'Ausgebucht'];

	function place(ev: Record<string, any>): string {
		if (ev.online_event) return $_('Online');
		return [ev.location_name, ev.location_city].filter(Boolean).join(', ');
	}

	onMount(async () => {
		try {
			const client = createClient();
			const lang = $page.data.lang;
			const loadPages = (params: Record<string, unknown>) =>
				client
					.getAllByType('page', { graphQuery: eventPagesQuery, ...params } as any)
					.catch(() => [] as any[]);
			let docs = await client.getAllByType('event' as any, { lang }).catch(() => [] as any[]);
			if (!docs.length) docs = await client.getAllByType('event' as any).catch(() => [] as any[]);
			// Pages of the visitor's language first, then all (page without translation)
			const [langPages, allPages] = await Promise.all([loadPages({ lang }), loadPages({})]);
			pages = eventPages([...(langPages as any[]), ...(allPages as any[])]);
			({ upcoming, past } = eventList(docs as any[]));
		} catch (e) {
			console.warn('Events konnten nicht geladen werden.', e);
		} finally {
			loading = false;
		}
	});
</script>

<Bounded
	class="color-scope {mobileFullWidth ? 'overflow-x-clip' : ''}"
	style="--scope-color: {textColor}; --scope-bg: {bgColor}; --page-color: {textColor};"
	data-slice-type={slice.slice_type}
	data-slice-variation={slice.variation}
	animate={anim.animate}
	animationOptions={anim.options}
>
	{#if isFilled.richText(p.text)}
		<div class="mb-10">
			<PrismicRichText field={p.text} />
		</div>
	{/if}
	{#if loading}
		<div class="flex items-center justify-center py-10">
			<span
				class="animate-spin inline-block w-5 h-5 border-2 border-t-transparent border-current rounded-full"
			></span>
		</div>
	{:else}
		{#each [{ title: $_('Kommende Events'), rows: upcoming, empty: $_('Keine kommenden Events.') }, { title: $_('Vergangene Events'), rows: past, empty: $_('Keine vergangenen Events.') }] as table, i}
			<section class={i > 0 ? 'mt-16' : ''}>
				<h3>{table.title}</h3>
				{#if table.rows.length}
					<div
						class="overflow-x-auto {mobileFullWidth
							? '-mx-[var(--page-gutter)] md:mx-0 px-[var(--page-gutter)] md:px-0'
							: ''}"
					>
						<table class="w-full border-collapse text-left">
							<thead>
								<tr class="border-b scope-border">
									<th class="py-2 pr-6 font-semibold">{$_('Datum')}</th>
									<th class="py-2 pr-6 font-semibold">{$_('Event')}</th>
									<th class="py-2 font-semibold">{$_('Veranstaltungsort')}</th>
								</tr>
							</thead>
							<tbody>
								{#each table.rows as ev}
									<tr class="border-b scope-border align-top">
										<td class="py-2 pr-6 whitespace-nowrap tabular-nums"
											>{formatEventDateRange(ev.start_date, ev.end_date, false, locale)}</td
										>
										<td class="py-2 pr-6">
											{#if eventHref(ev, pages)}
												<a href={eventHref(ev, pages)} class="underline">{ev.title ?? ''}</a>
											{:else}
												{ev.title ?? ''}
											{/if}
											{#if NOTED_STATUS.includes(ev.status)}
												<span class="text-muted">({ev.status})</span>
											{/if}
										</td>
										<td class="py-2">{place(ev)}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{:else}
					<p class="text-muted">{table.empty}</p>
				{/if}
			</section>
		{/each}
	{/if}
</Bounded>
