<script lang="ts">
	import { page } from '$app/stores';
	import { asText } from '@prismicio/client';
	import Bounded from '$lib/components/Bounded.svelte';
	import Button from '$lib/components/Button.svelte';
	import { _ } from '$lib/stores/i18n';
	import { reveal } from '$lib/actions/reveal';
	import AddToCartButton from '$lib/components/AddToCartButton.svelte';
	import { formatPrice, parseCurrencyCode } from '$lib/pricing';

	export let data;

	$: leistungen = data.leistungen ?? [];
	$: plans = data.plans ?? [];

	// Filter: package (only the services listed on that package page) + free-text search
	let selectedPlan = '';
	let query = '';
	$: terms = query.toLowerCase().split(/\s+/).filter(Boolean);
	$: visible = leistungen.filter(
		(l) =>
			(!selectedPlan || l.plans.some((p) => p.uid === selectedPlan)) &&
			terms.every((term) =>
				`${l.label ?? ''} ${asText(l.beschreibung) ?? ''}`.toLowerCase().includes(term)
			)
	);
	$: langPrefix = $page.params.lang ? `/${$page.params.lang}` : '';
	$: currency = parseCurrencyCode($page.data.settings?.data?.invoice_currency) || 'CHF';
</script>

<svelte:head>
	<title>{$_('Leistungen')} - {$page.data?.siteName || ''}</title>
	<meta name="description" content={$_('Übersicht unserer Leistungen und Services')} />
</svelte:head>

<Bounded tag="section" data-anim-container>
	<div class="space-y-8">
		<div class="text-center">
			<h1 class="h2">{$_('Leistungen')}</h1>
			<p class="text-lg text-muted-foreground mt-4">
				{$_('Entdecken Sie unser Leistungsportfolio')}
			</p>
		</div>

		{#if leistungen.length === 0}
			<div class="text-center py-12">
				<p>{$_('Keine Leistungen verfügbar')}</p>
			</div>
		{:else}
			<div class="grid grid-cols-1 sm:grid-cols-2 gap-6">
				<label class="block">
					<span class="text-muted text-sm">{$_('Suchen')}</span>
					<input type="search" class="form-input" bind:value={query} placeholder={$_('Suchen …')} />
				</label>
				{#if plans.length > 1}
					<label class="block">
						<span class="text-muted text-sm">{$_('Paket')}</span>
						<select class="form-input" bind:value={selectedPlan}>
							<option value="">{$_('Alle Pakete')}</option>
							{#each plans as plan (plan.uid)}
								<option value={plan.uid}>{plan.title}</option>
							{/each}
						</select>
					</label>
				{/if}
			</div>

			{#if visible.length === 0}
				<p class="text-center py-12">{$_('Keine passenden Leistungen gefunden')}</p>
			{/if}

			<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" data-anim-stagger>
				{#each visible as leistung, i (leistung.uid)}
					<div
						class="flex flex-col min-w-0 p-6 border border-border rounded-lg hover:shadow-lg transition-shadow duration-200"
						use:reveal={{
							direction: 'up',
							distance: '20px',
							delay: i * 100
						}}
					>
						<h2 class="h3">
							{leistung.label}
						</h2>
						{#if leistung.plans.length}
							<p class="text-muted mt-1 text-sm">
								{$_('Enthalten in')}
								{#each leistung.plans as plan, j}{#if j > 0},
									{/if}<a
										href="{langPrefix}/{plan.uid}"
										class="text-page-link no-underline hover:underline">{plan.title}</a
									>{/each}
							</p>
						{/if}
						{#if leistung.beschreibung}
							<p class="text-muted-foreground mt-3 line-clamp-2 flex-1">
								{asText(leistung.beschreibung)}
							</p>
						{/if}
						{#if leistung.price !== null}
							<p class="mt-3 font-semibold tabular-nums">
								{formatPrice(leistung.price, currency)}
								<span class="text-sm font-normal opacity-60">{$_('exkl. MwSt.')}</span>
							</p>
						{/if}
						<div class="mt-4 flex flex-wrap gap-3">
							<Button
								href="{langPrefix}/leistung/{leistung.uid}"
								text={$_('Mehr erfahren')}
								size="sm"
								mb={false}
							/>
							{#if leistung.price !== null}
								<AddToCartButton
									item={{
										type: 'leistung',
										uid: leistung.uid ?? '',
										label: leistung.label ?? leistung.uid ?? '',
										price: leistung.price,
										billingType: 'Einmalig'
									}}
								/>
							{/if}
						</div>
					</div>
				{/each}
			</div>
		{/if}
	</div>
</Bounded>

<style>
	:global([data-anim-stagger] > *) {
		opacity: 0;
	}
</style>
