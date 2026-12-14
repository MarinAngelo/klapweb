<script lang="ts">
	import { page } from '$app/stores';
	import Bounded from '$lib/components/Bounded.svelte';
	import Heading from '$lib/components/Heading.svelte';
	import { _ } from '$lib/stores/i18n';

	// Default page «Website im Aufbau»: home placeholder without «Umleitungs-Seite» (and /im-aufbau)
	$: settingsData = ($page.data.settings?.data ?? {}) as Record<string, any>;
	$: contactEmail = (settingsData.responsible_email as string | null)?.trim() || '';
</script>

<svelte:head>
	<title>{$_('Website im Aufbau')}{$page.data?.siteName ? ` - ${$page.data.siteName}` : ''}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<!-- Landing page: <main> is a flex column (+layout.svelte) → fill it and centre vertically above the legal bar -->
<Bounded tag="section" yPadding="none" fullHeight class="flex-1">
	<div class="m-auto max-w-xl py-16 text-center" data-pagefind-ignore data-page-search-ignore>
		<Heading tag="h1">{$_('Website im Aufbau')}</Heading>
		<p class="mt-6">
			{$_('Meine neue Website entsteht gerade. Schau bald wieder vorbei.')}
		</p>
		{#if contactEmail}
			<p class="mt-6">
				{$_('Kontakt')}: <a class="underline" href={`mailto:${contactEmail}`}>{contactEmail}</a>
			</p>
		{/if}
	</div>
</Bounded>
