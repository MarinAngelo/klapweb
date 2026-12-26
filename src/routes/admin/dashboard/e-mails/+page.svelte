<script lang="ts">
	import type { PageData } from './$types';
	import MailPreview from '$lib/components/admin/MailPreview.svelte';

	export let data: PageData;
</script>

<MailPreview
	mails={data.mails}
	backHref="/admin/dashboard"
	backLabel="Dashboard"
	intro="Diese E-Mail verschickt die Website bei der Anmeldung im Admin-Bereich auf einem neuen Gerät. Der Code in der Vorschau ist ein Beispiel."
	from={data.from}
	style={data.style}
/>
