<script lang="ts">
	// Frame of every customer account page (/konto/*): site look, title, back link to the dashboard
	import { _ } from '$lib/stores/i18n';
	import Bounded from '$lib/components/Bounded.svelte';
	import SvgIcons from '$lib/components/SvgIcons.svelte';

	export let title: string;
	/** Area pages: link back to the dashboard */
	export let back = false;
</script>

<svelte:head><title>{title}</title></svelte:head>

<!-- Area pages: less space on top so the back link sits right below the header -->
<Bounded
	as="section"
	class="bg-page-bg text-page"
	paddingTopClass={back ? 'pt-6 md:pt-8' : undefined}
>
	<div class="mx-auto flex max-w-3xl flex-col gap-8">
		<div class="flex flex-wrap items-end justify-between gap-4">
			<div>
				{#if back}
					<a
						href="/konto"
						class="text-muted group -ml-1.5 mb-10 inline-flex md:mb-16 items-center gap-1 text-sm no-underline"
					>
						<span class="transition-transform group-hover:-translate-x-0.5">
							<SvgIcons name="back" size="1.25em" />
						</span>
						<span class="group-hover:underline">{$_('Mein Konto')}</span>
					</a>
				{/if}
				<h2 class="m-0">{title}</h2>
				<slot name="subtitle" />
			</div>
			<slot name="actions" />
		</div>
		<slot />
	</div>
</Bounded>
