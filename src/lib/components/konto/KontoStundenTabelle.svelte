<script lang="ts">
	// Table of time sheet entries in the customer account (/konto/stunden), with totals;
	// table style as in the «Preisaufstellung» slice
	import { _ } from '$lib/stores/i18n';
	import { fmtChf, fmtDuration, fmtStundenRange, sumMinuten } from '$lib/kontoFormat';

	export let entries: {
		id: string;
		von: string;
		bis: string;
		minuten: number;
		art: 'tag' | 'nacht';
		taetigkeit: string;
		spesen: number;
		spesenText: string;
	}[];

	$: hasSpesen = entries.some((e) => e.spesen);
	$: spesenTotal = entries.reduce((sum, e) => sum + (e.spesen || 0), 0);
</script>

<div class="overflow-x-auto">
	<table class="w-full border-collapse text-left">
		<thead>
			<tr class="border-b border-page-13">
				<th class="py-2 pr-6">{$_('Zeitraum')}</th>
				<th class="py-2 pr-6">{$_('Stundenart')}</th>
				<th class="py-2 pr-6">{$_('Tätigkeit')}</th>
				<th class="py-2 pr-6 text-right">{$_('Dauer')}</th>
				{#if hasSpesen}<th class="py-2 text-right">{$_('Spesen')}</th>{/if}
			</tr>
		</thead>
		<tbody>
			{#each entries as e (e.id)}
				<tr class="border-b border-page-13 align-top">
					<td class="py-2 pr-6 whitespace-nowrap">{fmtStundenRange(e.von, e.bis)}</td>
					<td class="py-2 pr-6">{e.art === 'nacht' ? $_('Nacht') : $_('Tag')}</td>
					<td class="py-2 pr-6 whitespace-pre-wrap">{e.taetigkeit}</td>
					<td class="py-2 pr-6 text-right tabular-nums whitespace-nowrap"
						>{fmtDuration(e.minuten, $_)}</td
					>
					{#if hasSpesen}
						<td class="py-2 text-right tabular-nums">
							{#if e.spesen}
								<span class="whitespace-nowrap">CHF {fmtChf(e.spesen)}</span>
								{#if e.spesenText}<span class="text-muted block text-sm">{e.spesenText}</span>{/if}
							{/if}
						</td>
					{/if}
				</tr>
			{/each}
		</tbody>
		<tfoot>
			<tr>
				<td class="pt-3 pr-6 font-bold" colspan="3">
					{$_('Total')}
					{#if sumMinuten(entries, 'nacht')}
						<span class="text-muted block text-sm font-normal">
							{$_('Tag')}
							{fmtDuration(sumMinuten(entries, 'tag'), $_)} · {$_('Nacht')}
							{fmtDuration(sumMinuten(entries, 'nacht'), $_)}
						</span>
					{/if}
				</td>
				<td class="pt-3 pr-6 text-right font-bold tabular-nums whitespace-nowrap"
					>{fmtDuration(sumMinuten(entries), $_)}</td
				>
				{#if hasSpesen}
					<td class="pt-3 text-right font-bold tabular-nums whitespace-nowrap"
						>CHF {fmtChf(spesenTotal)}</td
					>
				{/if}
			</tr>
		</tfoot>
	</table>
</div>
