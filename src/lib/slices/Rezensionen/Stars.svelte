<script lang="ts">
	import { _ } from '$lib/stores/i18n';

	/** 0–5, decimals are rounded to whole stars for the display */
	export let rating: number;

	$: full = Math.max(0, Math.min(5, Math.round(rating)));
	$: label = $_('Bewertung: {n} von 5 Sternen').replace('{n}', String(rating));
</script>

<span class="stars" role="img" aria-label={label}>
	{#each [1, 2, 3, 4, 5] as star}
		<span aria-hidden="true" class:stars-empty={star > full}>★</span>
	{/each}
</span>

<style>
	.stars {
		letter-spacing: 0.1em;
		white-space: nowrap;
	}
	/* Decorative empty star: same colour, lighter */
	.stars-empty {
		opacity: 0.25;
	}
</style>
