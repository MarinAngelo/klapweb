<script lang="ts">
	import type { RTLinkNode } from '@prismicio/client';
	import { linkHref } from '$lib/stores/linkContext';
	import { linkTarget } from '$lib/utils/documentLinks';
	import { _ } from '$lib/stores/i18n';

	export let node: RTLinkNode;

	// node.data is the link field; ressource/leistung URLs + /<lang> prefix via linkHref
	$: href = $linkHref(node.data) ?? undefined;
	$: target = linkTarget(
		href,
		node.data && 'target' in node.data ? (node.data.target as string | undefined) : undefined,
		node.data?.link_type
	);
</script>

<a
	{href}
	{target}
	rel={target === '_blank' ? 'noopener noreferrer' : undefined}
	class="underline decoration-1 underline-offset-2 transition-colors duration-200 italic"
>
	<slot />{#if target === '_blank'}<span class="sr-only">{` (${$_('öffnet in neuem Tab')})`}</span
		>{/if}
</a>

<style>
	a {
		color: var(--page-link-color);
	}
	a:hover,
	a:focus-visible {
		color: var(--page-link-hover-color);
	}
</style>
