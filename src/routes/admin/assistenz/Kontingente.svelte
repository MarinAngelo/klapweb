<script lang="ts">
	/** Hour quotas of a month (IV …): maximum, used, not used up / exceeded */
	import { _ } from '$lib/stores/i18n';
	import { fmtStunden, type KontingentStand } from '$lib/assistenz';

	export let kontingente: KontingentStand[];

	$: zeilen = kontingente.flatMap((k) => [
		...(k.tag
			? [
					{
						titel: `${k.name} ${$_('Tagstunden')}`,
						hinweis: k.tag.zusatz
							? $_('inkl. {zusatz} Std. aus {naechte} nicht genutzten Nächten')
									.replace('{zusatz}', fmtStunden(k.tag.zusatz))
									.replace('{naechte}', fmtStunden(k.tag.ungenutzteNaechte))
							: '',
						...k.tag
					}
				]
			: []),
		...(k.nacht
			? [
					{
						titel: `${k.name} ${$_('Nachtstunden')}`,
						hinweis: `${k.nacht.naechte} ${$_('Nächte')}`,
						...k.nacht
					}
				]
			: [])
	]);
</script>

{#if zeilen.length}
	<h2 class="mb-2 text-base font-semibold">{$_('Stundenkontingente')}</h2>
	<div class="admin-stats mb-4 md:grid-cols-4">
		{#each zeilen as z (z.titel)}
			<div class="admin-stat">
				<span class="admin-stat-value">
					{z.rest < 0 ? `+${fmtStunden(-z.rest)}` : fmtStunden(z.rest)}
					{$_('Std.')}
				</span>
				<span class="admin-stat-label">
					{z.titel}: {$_(z.rest < 0 ? 'überschritten' : 'nicht ausgeschöpft')}
				</span>
				<span class="admin-stat-label">
					{fmtStunden(z.genutzt)} / {fmtStunden(z.max)}
					{$_('Std.')}{z.hinweis ? ` (${z.hinweis})` : ''}
				</span>
			</div>
		{/each}
	</div>
{/if}
