<script lang="ts">
	// «Zurück zur Homepage» on confirmation pages (system pages without header/footer):
	// the only way back to the website, keeps the visitor in their language
	import { page } from '$app/stores';
	import { _ } from '$lib/stores/i18n';
	import Button from '$lib/components/Button.svelte';

	$: lang = $page.data.lang as string | undefined;
	$: mainLang = $page.data.mainLang as string | undefined;
	$: href = lang && mainLang && lang !== mainLang ? `/${lang}` : '/';
</script>

<Button {href} text={$_('Zurück zur Homepage')} />
