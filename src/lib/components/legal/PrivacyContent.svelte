<script lang="ts">
	import PrismicRichText from '$lib/components/PrismicRichText.svelte';
	import AddressBlock from '$lib/components/AddressBlock.svelte';
	import { _ } from '$lib/stores/i18n'; // Unser neuer Store
	import { page } from '$app/stores';
	import {
		consentCategories,
		consentServices,
		isServiceInUse,
		type ConsentCategory
	} from '$lib/consent/services';
	import { consentSettingsOpen } from '$lib/stores/consent';
	import { BLOB_REGION } from '$lib/blobRegion.js';

	// Data in Frankfurt: only branches with «blobRegion» eu-central-1, whose Netlify site also runs
	// its functions in Frankfurt (docs/blobs-region.md) — otherwise the texts say USA
	const hostedInEu = BLOB_REGION === 'eu-central-1';

	export let data: any;

	// Functional services of functions in use; others only if detected in the CMS content (see +page.ts)
	$: siteServices = (data?.siteServices ?? []) as string[];
	$: inUse = ($page.data?.consentInUse ?? []) as string[];
	$: serviceGroups = (Object.keys(consentCategories) as ConsentCategory[])
		.map((category) => ({
			category,
			services: Object.entries(consentServices)
				.filter(
					([id, service]) =>
						service.category === category &&
						isServiceInUse(service, inUse) &&
						(category === 'functional' || siteServices.includes(id))
				)
				.map(([, service]) => service)
		}))
		.filter((group) => group.services.length > 0);

	// 1. Zentrale Datenquelle (Settings)
	$: settings = data?.settings?.data || $page.data?.settings?.data;

	// 2. Einzel-Variablen mit Fallbacks aus dem i18n-Store
	$: personCompany =
		settings?.responsible_person_company ?? $_('Verantwortliche Person/Firma fehlt');
	$: email = settings?.responsible_email ?? settings?.e_mail ?? $_('E-Mail fehlt');

	$: address =
		Array.isArray(settings?.responsible_address) && settings.responsible_address.length > 0
			? settings.responsible_address
			: [{ type: 'paragraph', text: $_('Adresse fehlt'), spans: [] }];

	$: privacyField =
		Array.isArray(settings?.privacy_policy) && settings.privacy_policy.length > 0
			? settings.privacy_policy
			: [];

	$: companyId = settings?.company_identification_number ?? '';

	$: cookiesField =
		Array.isArray(settings?.cookies_text) && settings.cookies_text.length > 0
			? settings.cookies_text
			: [];

	/** * Da das Fallback für die Datenschutzerklärung sehr lang ist,
	 * ist es oft besser, es hier als Objekt zu lassen,
	 * aber die Texte dennoch über den Store zu ziehen.
	 */
	$: fallback = [
		{
			type: 'heading2',
			text: $_('Erhebung und Verarbeitung von Daten'),
			spans: []
		},
		{
			type: 'paragraph',
			text: $_('Beim Besuch dieser Website werden Zugriffsdaten gespeichert...'),
			spans: []
		},
		{ type: 'heading2', text: $_('Hosting'), spans: [] },
		{
			type: 'paragraph',
			text: hostedInEu
				? $_(
						'Diese Website wird bei Netlify, Inc. (San Francisco, USA) betrieben. Die über die Website übermittelten Angaben werden in Frankfurt (EU) gespeichert und verarbeitet; für Deutschland anerkennt die Schweiz einen angemessenen Datenschutz. Seiten und Bilder liefert Netlify über ein weltweites Servernetz aus, dabei können Zugriffsdaten auch in anderen Ländern verarbeitet werden, einschliesslich der USA. Dafür gilt das Swiss-U.S. Data Privacy Framework, für das der Bundesrat einen angemessenen Datenschutz festgestellt hat; wo dieses nicht greift, gelten die Standardvertragsklauseln der EU-Kommission mit den Anpassungen für die Schweiz.'
					)
				: $_(
						'Diese Website wird bei Netlify, Inc. (San Francisco, USA) betrieben; die Zugriffsdaten und die über die Website übermittelten Angaben werden dabei in den USA verarbeitet. Netlify ist unter dem Swiss-U.S. Data Privacy Framework zertifiziert, für das der Bundesrat einen angemessenen Datenschutz festgestellt hat. Wo dieses nicht greift, gelten die Standardvertragsklauseln der EU-Kommission mit den Anpassungen für die Schweiz.'
					),
			spans: []
		}
	];
</script>

<main class="prose mx-auto py-12 px-4 sm:px-6">
	<h1 class="break-words hyphens-auto">
		{$_('Datenschutz')}
	</h1>

	<p>
		{$_('Diese Website verarbeitet personenbezogene Daten gemäß den gesetzlichen Bestimmungen.')}
	</p>

	<h2>{$_('Verantwortliche Stelle')}</h2>

	<AddressBlock
		responsible_person_company={personCompany}
		responsible_address={address}
		responsible_email={email}
	/>

	{#if companyId}
		<p>{$_('UID')}: {companyId}</p>
	{/if}

	<h2>{$_('Einsatz von Cookies')}</h2>

	{#if cookiesField && cookiesField.length > 0}
		<PrismicRichText field={cookiesField} />
	{:else}
		<p class="whitespace-pre-line">{$_('Cookie-Informationstext')}</p>
	{/if}

	<!-- Generated from src/lib/consent/services.ts + services detected in the CMS content -->
	<h3>{$_('Verwendete Cookies und Dienste')}</h3>
	{#each serviceGroups as group}
		<h4>{$_(consentCategories[group.category].label)}</h4>
		<p>{$_(consentCategories[group.category].description)}</p>
		<ul>
			{#each group.services as service}
				<li>
					<strong>{$_(service.label)}</strong> – {$_(service.provider)}<br />
					{$_('Zweck')}: {$_(service.purpose)}<br />
					{$_('Cookies / Daten')}: {service.storage.map((entry) => $_(entry)).join(', ')}
					{#if service.privacyUrl}
						<br /><a href={service.privacyUrl} target="_blank" rel="noopener noreferrer"
							>{$_('Datenschutz des Anbieters')}</a
						>
					{/if}
				</li>
			{/each}
		</ul>
	{/each}
	{#if serviceGroups.some((group) => group.category !== 'functional')}
		<p>
			{$_('Nicht-funktionale Dienste können Sie jederzeit ablehnen oder wieder zulassen')}:
			<button
				type="button"
				class="consent-settings-link"
				on:click={() => consentSettingsOpen.set(true)}
			>
				{$_('Cookie-Einstellungen')}
			</button>
		</p>
	{/if}

	<PrismicRichText field={privacyField && privacyField.length > 0 ? privacyField : fallback} />

	<!-- Feature assistenz: personal details of assistants (form «Personalien Assistenz», admin) -->
	{#if $page.data?.assistenzActive}
		<h2>{$_('Personalien von Assistenzpersonen')}</h2>
		<p>
			{$_(
				'Assistenzpersonen können ihre Personalien über ein Formular auf dieser Website übermitteln. Verarbeitet werden Anrede, Vor- und Nachname, Geburtsdatum, Zivilstand, Nationalität, E-Mail-Adresse, Adresse, AHV-Nummer, Bankverbindung (IBAN) und die gewünschte Anstellungsform, nach der Anstellung zusätzlich der Arbeitsvertrag, die geleisteten Stunden und die Lohnangaben.'
			)}
		</p>
		<p>
			{$_(
				'Zweck ist ausschliesslich die Anstellung und Lohnabrechnung: Lohnzahlung sowie Abrechnung mit AHV, IV und weiteren Sozialversicherungen. Die Angaben werden nicht an Dritte weitergegeben, ausser an Stellen, an die sie für diese Abrechnung gesetzlich übermittelt werden müssen.'
			)}
		</p>
		<p>
			{hostedInEu
				? $_(
						'Die Angaben werden beim Hosting-Anbieter dieser Website (Netlify, Inc.) in Frankfurt (EU) gespeichert. AHV-Nummer, Bankverbindung, Arbeitsverträge und Lohnabrechnungen werden zusätzlich verschlüsselt, sodass auch der Hosting-Anbieter sie nicht lesen kann. Zugriff hat nur die verantwortliche Stelle über einen passwortgeschützten Verwaltungsbereich. Eine Benachrichtigung über neue Angaben wird per E-Mail versendet (Resend, Inc., USA) und enthält nur den Namen, nie AHV-Nummer oder Bankverbindung. Arbeitsvertrag und monatliche Lohnabrechnung erhält die Assistenzperson nicht als Anhang, sondern über einen persönlichen Link, der nach 30 Tagen abläuft. Über diesen Link kann sie die Lohnabrechnung bestätigen oder eine Unstimmigkeit melden; die verantwortliche Stelle wird darüber per E-Mail informiert.'
					)
				: $_(
						'Die Angaben werden beim Hosting-Anbieter dieser Website (Netlify, Inc., USA) gespeichert. AHV-Nummer, Bankverbindung, Arbeitsverträge und Lohnabrechnungen werden zusätzlich verschlüsselt, sodass auch der Hosting-Anbieter sie nicht lesen kann. Zugriff hat nur die verantwortliche Stelle über einen passwortgeschützten Verwaltungsbereich. Eine Benachrichtigung über neue Angaben wird per E-Mail versendet (Resend, Inc., USA) und enthält nur den Namen, nie AHV-Nummer oder Bankverbindung. Arbeitsvertrag und monatliche Lohnabrechnung erhält die Assistenzperson nicht als Anhang, sondern über einen persönlichen Link, der nach 30 Tagen abläuft. Über diesen Link kann sie die Lohnabrechnung bestätigen oder eine Unstimmigkeit melden; die verantwortliche Stelle wird darüber per E-Mail informiert.'
					)}
		</p>
		<p>
			{hostedInEu
				? $_(
						'Netlify speichert und verarbeitet die Daten in Frankfurt (EU). Resend versendet die E-Mails aus den USA. Für den Versand durch Resend und für allfällige Zugriffe von Netlify aus den USA (z. B. Support) gelten die Standardvertragsklauseln der EU-Kommission mit den Anpassungen für die Schweiz (Art. 16 Abs. 2 lit. d DSG): Es gilt das Schweizer Datenschutzgesetz, zuständig ist der Eidgenössische Datenschutz- und Öffentlichkeitsbeauftragte (EDÖB).'
					)
				: $_(
						'Netlify und Resend verarbeiten die Daten in den USA. Grundlage der Übermittlung sind bei beiden Anbietern die Standardvertragsklauseln der EU-Kommission mit den Anpassungen für die Schweiz (Art. 16 Abs. 2 lit. d DSG): Es gilt das Schweizer Datenschutzgesetz, zuständig ist der Eidgenössische Datenschutz- und Öffentlichkeitsbeauftragte (EDÖB).'
					)}
		</p>
		<p>
			{$_(
				'Nicht übernommene Angaben werden gelöscht. Lohnrelevante Angaben werden während der Anstellung und danach so lange aufbewahrt, wie es die gesetzlichen Aufbewahrungspflichten verlangen (in der Regel 10 Jahre).'
			)}
		</p>
		<p>
			{$_(
				'Betroffene Personen können jederzeit Auskunft über ihre Daten verlangen und deren Berichtigung oder Löschung beantragen, soweit keine gesetzliche Aufbewahrungspflicht entgegensteht. Anfragen gehen an die oben genannte verantwortliche Stelle.'
			)}
		</p>
	{/if}
</main>

<style>
	.prose {
		max-width: 65ch;
	}

	.consent-settings-link {
		background: none;
		border: none;
		padding: 0;
		font: inherit;
		color: var(--page-link-color, inherit);
		text-decoration: underline;
		cursor: pointer;
	}
</style>
