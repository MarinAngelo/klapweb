<script lang="ts">
	// «Zurück zur Homepage» on confirmation pages (system pages without header/footer):
	// the only way back to the website, keeps the visitor in their language
	import { page } from '$app/stores';
	import { _ } from '$lib/stores/i18n';
	import Button from '$lib/components/Button.svelte';

	/** Bottom margin of the button (false inside a flex container with gap) */
	export let mb = true;

	$: lang = $page.data.lang as string | undefined;
	$: mainLang = $page.data.mainLang as string | undefined;
	$: href = lang && mainLang && lang !== mainLang ? `/${lang}` : '/';
</script>

<Button size="responsive" {mb} {href} text={$_('Zurück zur Homepage')} />
