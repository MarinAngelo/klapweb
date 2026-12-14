<script lang="ts">
	import type { PageData } from './$types';
	import MailPreview from '$lib/components/admin/MailPreview.svelte';

	export let data: PageData;
</script>

<MailPreview
	mails={data.mails}
	backHref="/admin/assistenz"
	backLabel="Assistenz"
	intro="Diese E-Mails verschickt die Website zur Assistenz. AHV-Nr. und Bankverbindung stehen nie in einer E-Mail. Der Name ist ein Beispiel."
	from={data.from}
	style={data.style}
/>
