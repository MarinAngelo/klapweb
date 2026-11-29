<script lang="ts">
	// Frame of every customer account page (/konto/*): site look, title, back link to the dashboard
	import { _ } from '$lib/stores/i18n';
	import Bounded from '$lib/components/Bounded.svelte';

	export let title: string;
	/** Area pages: link back to the dashboard */
	export let back = false;
</script>

<svelte:head><title>{title}</title></svelte:head>

<Bounded as="section" class="bg-page-bg text-page">
	<div class="mx-auto flex max-w-3xl flex-col gap-8">
		<div class="flex flex-wrap items-end justify-between gap-4">
			<div>
				{#if back}
					<a href="/konto" class="text-muted text-sm">← {$_('Mein Konto')}</a>
				{/if}
				<h2 class="m-0">{title}</h2>
				<slot name="subtitle" />
			</div>
			<slot name="actions" />
		</div>
		<slot />
	</div>
</Bounded>
