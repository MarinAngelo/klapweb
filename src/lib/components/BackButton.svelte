<script lang="ts">
	// «Zurück» on system pages without header/footer: back to the page of this site the visitor
	// came from (also when opened in a new tab), otherwise `fallback` (default: homepage)
	import { goto } from '$app/navigation';
	import { page } from '$app/stores';
	import { _ } from '$lib/stores/i18n';
	import Button from '$lib/components/Button.svelte';

	/** Bottom margin of the button (false inside a flex container with gap) */
	export let mb = true;
	/** Target without a previous page of this site (opened from a mail or directly) */
	export let fallback: string | undefined = undefined;

	$: lang = $page.data.lang as string | undefined;
	$: mainLang = $page.data.mainLang as string | undefined;
	$: homeHref = lang && mainLang && lang !== mainLang ? `/${lang}` : '/';

	function back() {
		try {
			const ref = document.referrer ? new URL(document.referrer) : null;
			if (ref && ref.origin === location.origin && ref.pathname !== location.pathname) {
				// New tab (e.g. help link in the admin dashboard): no history → open the referrer
				if (history.length > 1) history.back();
				else goto(ref.pathname + ref.search);
				return;
			}
		} catch {
			/* invalid referrer → fallback */
		}
		goto(fallback ?? homeHref);
	}
</script>

<Button size="responsive" {mb} text={$_('Zurück')} on:click={back} />
