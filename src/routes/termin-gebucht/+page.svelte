<script lang="ts">
	import { _ } from '$lib/stores/i18n';
	import { page } from '$app/stores';
	import Bounded from '$lib/components/Bounded.svelte';
	import Heading from '$lib/components/Heading.svelte';
	import Button from '$lib/components/Button.svelte';
	import HomeButton from '$lib/components/HomeButton.svelte';
	import { KMEET_BASE } from '$lib/meeting';

	export let data: { successTitle: string };

	$: q = $page.url.searchParams;
	$: titel = q.get('titel') ?? '';
	$: datum = q.get('datum') ?? '';
	$: uhrzeit = q.get('uhrzeit') ?? '';
	$: endzeit = q.get('endzeit') ?? '';
	$: dauer = q.get('dauer') ?? '';
	$: name = q.get('name') ?? '';
	$: email = q.get('email') ?? '';
	$: stornoLink = q.get('storno') ?? '';
	$: icsLink = q.get('ics') ?? '';
	$: returnTo = q.get('returnTo') ?? '/';
	$: ort = q.get('ort') ?? '';
	// Map link from the booking API — only OpenStreetMap links are accepted (URL parameter)
	$: karte = (q.get('karte') ?? '').startsWith('https://www.openstreetmap.org/')
		? q.get('karte')
		: '';
	// Video appointment: kMeet room of the booking — only kMeet links are accepted (URL parameter)
	$: meeting = (q.get('meeting') ?? '').startsWith(`${KMEET_BASE}/`) ? q.get('meeting') : '';
</script>

<svelte:head><title>{$_('Termin gebucht')}</title></svelte:head>

<Bounded as="section" yPadding="sm">
	<div class="max-w-prose mx-auto text-center">
		<p class="size-2xl mb-8">{data.successTitle}</p>

		<div class="text-left inline-block">
			{#if titel}
				<p><strong>{$_('Angebot')}:</strong> {titel}</p>
			{/if}
			{#if ort}
				<p>
					<strong>{$_('Ort')}:</strong>
					{ort}
					{#if karte}
						· <a href={karte} target="_blank" rel="noopener noreferrer"
							>{$_('Auf der Karte anzeigen')}</a
						>
					{/if}
				</p>
			{/if}
			{#if meeting}
				<p>
					<strong>{$_('Video-Termin')}:</strong>
					<a href={meeting} target="_blank" rel="noopener noreferrer">{$_('Video-Raum öffnen')}</a>
					<br /><span class="text-muted text-sm"
						>{$_(
							'Öffnen Sie den Link zur Terminzeit und wählen Sie «Aus dem Browser», eine Installation ist nicht nötig.'
						)}
						{$_('Den Link finden Sie auch in der Bestätigungs-Mail.')}</span
					>
				</p>
			{/if}
			{#if datum}
				<p><strong>{$_('Datum')}:</strong> {datum}</p>
			{/if}
			{#if uhrzeit}
				<p><strong>{$_('Zeit')}:</strong> {uhrzeit}{endzeit ? ' – ' + endzeit : ''} {$_('Uhr')}</p>
			{/if}
			{#if dauer}
				<p><strong>{$_('Dauer')}:</strong> {dauer} {$_('Minuten')}</p>
			{/if}
		</div>

		<!-- One container: same gap between all buttons (stacked on mobile) -->
		<div class="mt-8 flex flex-col items-center gap-6 md:flex-row md:flex-wrap md:justify-center">
			{#if icsLink}
				<Button size="responsive" mb={false} href={icsLink} text={$_('Zum Kalender hinzufügen')} />
			{/if}
			<Button size="responsive" mb={false} href={returnTo} text={$_('Weitere Termine buchen')} />
			<HomeButton mb={false} />
			{#if stornoLink}
				<Button
					size="responsive"
					mb={false}
					href={stornoLink}
					text={$_('Buchung stornieren')}
					color="#dc2626"
				/>
			{/if}
		</div>
	</div>
</Bounded>
