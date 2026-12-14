<script lang="ts">
	import { _ } from '$lib/stores/i18n';
	import AdminTheme from './AdminTheme.svelte';
	import AdminThemeToggle from './AdminThemeToggle.svelte';
	import SvgIcons from '$lib/components/SvgIcons.svelte';

	/** Page title (already translated) */
	export let title: string;
	/** Optional number shown next to the title, e.g. entries */
	export let count: number | undefined = undefined;
	/** Show "← Dashboard" link above the title */
	export let back = true;
	/** Target of the back link (agency pages: /agency) */
	export let backHref = '/admin/dashboard';
	/** Show "Zur Website" button (admin pages have no site header) */
	export let home = true;
</script>

<!-- Also here for pages with their own .admin wrapper (agency) -->
<AdminTheme />

{#if back}
	<!-- Same look as the back link of the customer account (KontoPage) -->
	<a href={backHref} class="admin-back group">
		<span class="transition-transform group-hover:-translate-x-0.5">
			<SvgIcons name="back" size="1.25em" />
		</span>
		<span class="group-hover:underline">{$_('Dashboard')}</span>
	</a>
{/if}
<div class="admin-header">
	<h1>
		{title}
		{#if count != null}<span class="admin-count">({count})</span>{/if}
	</h1>
	<div class="admin-header-actions">
		<AdminThemeToggle />
		{#if home}
			<a href="/" class="admin-btn">⌂ {$_('Zur Website')}</a>
		{/if}
		<slot />
	</div>
</div>
