<script lang="ts">
	import { page } from '$app/stores';
	import { t } from '$lib/i18n/translations';
	import { get } from 'svelte/store';
	import { isFilled } from '@prismicio/client';
	import { variables } from '$lib/stores/variables';
	import Bounded from '$lib/components/Bounded.svelte';
	import Heading from '$lib/components/Heading.svelte';
	import PrismicRichText from '$lib/components/PrismicRichText.svelte';

	export let data: {
		confirmationTexts: { rechnung: unknown; bar: unknown };
		confirmationHeading: string | null;
		confirmationIntro: string | null;
		paymentTermsDays: number;
	};

	$: method = $page.url.searchParams.get('method') ?? '';
	$: serviceLabel = $page.url.searchParams.get('label') ?? '';
	// «Rechnung erst bei erledigter Bestellung»: no invoice yet
	$: invoiceLater = $page.url.searchParams.get('rechnung') === 'spaeter';
	$: confirmationText = data.confirmationTexts[method as 'rechnung' | 'bar'] ?? null;

	// Inject service label as token so {{Dienstleistung}} works in Prismic confirmation texts
	$: variables.update((v) => ({ ...v, Dienstleistung: serviceLabel }));

	$: lang = $page.data.lang || 'de-ch';

	$: returnUrlRaw = $page.url.searchParams.get('return_url') ?? '';
	$: backHref = returnUrlRaw.startsWith('/') ? returnUrlRaw : '/';
	// Settings «Anrede» / «Absender in Standardtexten» (layout data) → Du / Ich forms of t()
	$: du = !!$page.data.addressDu;
	$: ich = !!$page.data.senderIch;
</script>

<svelte:head>
	<title>{t('Bestellung bestätigt', lang, du, ich)}</title>
</svelte:head>

<Bounded class="bg-page-bg text-page" as="section">
	<Heading tag="h1"
		>{data.confirmationHeading ?? t('Vielen Dank für Ihre Bestellung!', lang, du, ich)}</Heading
	>

	<p class="text-lg mb-6">
		{#if data.confirmationIntro}
			{data.confirmationIntro}
		{:else if serviceLabel}{t(
				'Ihre Bestellung {leistung} ist bei uns eingegangen.',
				lang,
				du,
				ich
			).replace('{leistung}', serviceLabel)}{:else}{t(
				'Ihre Bestellung ist bei uns eingegangen.',
				lang,
				du,
				ich
			)}{/if}
	</p>

	<div class="border-page mb-8 p-6 border">
		{#if isFilled.richText(confirmationText)}
			<PrismicRichText field={confirmationText} />
		{:else if method === 'rechnung'}
			<p class="font-semibold mb-2">{t('Zahlung gegen Rechnung', lang, du, ich)}</p>
			{#if invoiceLater}
				<p>
					{t(
						'Sie erhalten die Rechnung per E-Mail, sobald Ihre Bestellung erledigt ist.',
						lang,
						du,
						ich
					)}
				</p>
			{:else}
				<p>{t('Ihre Rechnung wurde soeben per E-Mail versandt.', lang, du, ich)}</p>
				<p class="text-muted mt-2 text-sm">
					{t('Bitte überweisen Sie den Betrag innerhalb von {tage} Tagen.', lang, du, ich).replace(
						'{tage}',
						String(data.paymentTermsDays)
					)}
				</p>
			{/if}
		{:else if method === 'bar'}
			<p class="font-semibold mb-2">{t('Zahlung gegen Bar', lang, du, ich)}</p>
			<p>
				{t(
					'Wir haben Ihre Bestellung erhalten und melden uns in Kürze zur Terminvereinbarung.',
					lang,
					du,
					ich
				)}
			</p>
			<p class="mt-2 opacity-70 text-sm">
				{t('Die Zahlung erfolgt bei persönlicher Übergabe.', lang, du, ich)}
			</p>
		{:else}
			<p>{t('Sie erhalten in Kürze eine Bestätigungs-E-Mail.', lang, du, ich)}</p>
			<p class="mt-2 opacity-70 text-sm">
				{t('Bei Fragen stehen wir Ihnen gerne zur Verfügung.', lang, du, ich)}
			</p>
		{/if}
	</div>

	<a href={backHref} class="underline text-sm opacity-70 hover:opacity-100"
		>{t('Zurück zur Startseite', lang, du, ich)}</a
	>
</Bounded>
