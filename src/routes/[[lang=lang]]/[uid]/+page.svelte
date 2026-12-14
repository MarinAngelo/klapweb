<script lang="ts">
	import { renderableSlices } from '$lib/utils/renderableSlices';
	import { tick } from 'svelte';
	import { _ } from '$lib/stores/i18n';
	import SliceZone from '$lib/components/SliceZone.svelte';
	import { currencySelection } from '$lib/stores/currency';
	import Bounded from '$lib/components/Bounded.svelte';
	import InputField from '$lib/components/InputField.svelte';

	export let data: {
		page: any;
		baseCurrency: string;
		additionalCodes: string[];
		rates: Record<string, number>;
		globalDepositPct?: number | null;
		plaeneData?: Record<string, Array<Array<{ label: string; wert: string | null }>>>;
		pageLeistungen?: any[];
		guideChapters?: Record<string, unknown>;
		components: Record<string, import('svelte').ComponentType>;
	};

	$: hasPrice = data.page?.data?.ecommerce_price_chf != null;
	$: showSelector = hasPrice && data.additionalCodes.length > 0;

	let selectedCurrency = data.baseCurrency;

	function onCurrencyChange() {
		if (selectedCurrency === data.baseCurrency) {
			currencySelection.set(null);
			sessionStorage.removeItem('preferredCurrency');
		} else {
			currencySelection.set({ code: selectedCurrency, rates: data.rates });
			sessionStorage.setItem('preferredCurrency', selectedCurrency);
		}
	}

	$: currencyOptions = [
		data.baseCurrency,
		...data.additionalCodes.filter((c) => data.rates[c] != null)
	];
</script>

{#if showSelector}
	<Bounded yPadding="none" class="bg-page-bg">
		<div class="text-muted flex justify-end items-center gap-2 py-2 text-sm">
			<span>{$_('Währung')}:</span>
			<InputField
				field={{
					field_name: '',
					field_type: 'Auswahlliste',
					required: false,
					options: currencyOptions.join(',')
				}}
				bind:value={selectedCurrency}
				showLabel={false}
				on:change={() => tick().then(onCurrencyChange)}
			/>
		</div>
	</Bounded>
{/if}

<SliceZone
	slices={renderableSlices(data.page.data.slices)}
	components={data.components}
	context={{
		baseCurrency: data.baseCurrency,
		globalDepositPct: data.globalDepositPct ?? null,
		plaeneData: data.plaeneData ?? {},
		pageLeistungen: data.pageLeistungen ?? [],
		guideChapters: data.guideChapters ?? {},
		lang: data.page.lang
	}}
/>
