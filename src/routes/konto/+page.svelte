<script lang="ts">
	import type { PageData } from './$types';
	import { _ } from '$lib/stores/i18n';
	import Bounded from '$lib/components/Bounded.svelte';
	import { formatDateWithWeekday } from '$lib/utils/formatDate';
	export let data: PageData;

	const formatDate = (datum: string, uhrzeit: string) =>
		formatDateWithWeekday(datum, uhrzeit || null) + (uhrzeit ? ` ${$_('Uhr')}` : '');

	type BookingWithOrt = (typeof data.bookings)[number] & {
		ort?: { name: string; adresse: string } | null;
	};
	const formatOrt = (booking: BookingWithOrt): string | null => {
		const adresse = booking.ort?.adresse?.trim();
		return adresse || null;
	};

	const today = new Date().toISOString().slice(0, 10);
	$: upcoming = data.bookings.filter((b) => b.datum >= today);
	$: past = data.bookings.filter((b) => b.datum < today);
	// Time sheet (feature stundenabrechnung): open entries + totals
	type Stunde = NonNullable<typeof data.stunden>[number];
	const fmtDuration = (min: number) =>
		`${Math.floor(min / 60)} ${$_('Std.')} ${String(min % 60).padStart(2, '0')} ${$_('Min.')}`;
	const fmtChf = (n: number) =>
		new Intl.NumberFormat('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
			n
		);
	/** «Mo., 05.10.2026, 08:00–12:00» (end with date if on another day) */
	const fmtRange = (e: Stunde) =>
		`${formatDateWithWeekday(e.von.slice(0, 10), e.von.slice(11))}–${
			e.bis.slice(0, 10) === e.von.slice(0, 10)
				? e.bis.slice(11)
				: formatDateWithWeekday(e.bis.slice(0, 10), e.bis.slice(11))
		}`;
	const sumMin = (list: Stunde[], art?: 'tag' | 'nacht') =>
		list.filter((e) => !art || e.art === art).reduce((sum, e) => sum + e.minuten, 0);
	$: stundenOffen = (data.stunden ?? []).filter((e) => !e.abgerechnet);

	$: sections = [
		{ title: $_('Bevorstehende Termine'), bookings: upcoming, muted: false },
		...(past.length ? [{ title: $_('Vergangene Termine'), bookings: past, muted: true }] : [])
	];
</script>

<svelte:head><title>{$_('Mein Konto')}</title></svelte:head>

<!-- Customer account in the look of the site (theme colors/fonts, like the login) -->
<Bounded as="section" class="bg-page-bg text-page">
	<div class="mx-auto flex max-w-2xl flex-col gap-8">
		<!-- E-mail verification notice -->
		{#if !data.user.verified}
			<div role="status" class="panel-tinted rounded-lg border-l-4 p-5">
				<p class="m-0 font-bold">{$_('E-Mail-Adresse noch nicht bestätigt')}</p>
				<p class="m-0 mt-1">
					{$_(
						'Bitte prüfen Sie Ihr Postfach ({email}) und klicken Sie auf den Bestätigungslink.'
					).replace('{email}', data.user.email)}
				</p>
			</div>
		{/if}

		<!-- Header -->
		<div class="flex flex-wrap items-start justify-between gap-4">
			<div>
				<h2 class="m-0">{$_('Mein Konto')}</h2>
				<p class="text-muted m-0 mt-1">{data.user.name} · {data.user.email}</p>
			</div>
			<form method="POST" action="/konto/abmelden">
				<button
					type="submit"
					class="scope-border-solid rounded border px-5 py-2 text-sm font-medium"
					>{$_('Abmelden')}</button
				>
			</form>
		</div>

		<!-- Appointments -->
		{#each sections as section}
			<section class="panel-tinted overflow-hidden rounded-lg" class:text-muted={section.muted}>
				<h3 class="scope-border m-0 border-b px-5 py-4">{section.title}</h3>
				{#if section.bookings.length === 0}
					<p class="text-muted m-0 px-5 py-5">{$_('Keine bevorstehenden Termine.')}</p>
				{:else}
					<ul class="m-0 list-none p-0">
						{#each section.bookings as booking}
							<li class="scope-border flex flex-col gap-1 border-b px-5 py-4 last:border-b-0">
								<span class="font-bold">{booking.titel}</span>
								<span class="text-muted">{formatDate(booking.datum, booking.uhrzeit)}</span>
								{#if formatOrt(booking)}
									<span class="text-muted">📍 {formatOrt(booking)}</span>
								{/if}
							</li>
						{/each}
					</ul>
				{/if}
			</section>
		{/each}

		<!-- Recorded hours (Stundenabrechnung) -->
		{#if data.stunden}
			<section class="panel-tinted overflow-hidden rounded-lg">
				<div class="scope-border border-b px-5 py-4">
					<h3 class="m-0">{$_('Erfasste Stunden')}</h3>
					{#if stundenOffen.length}
						<p class="text-muted m-0 mt-1">
							{$_('Offen')}: {fmtDuration(sumMin(stundenOffen))}
							{#if sumMin(stundenOffen, 'nacht')}
								({$_('Tag')}
								{fmtDuration(sumMin(stundenOffen, 'tag'))} · {$_('Nacht')}
								{fmtDuration(sumMin(stundenOffen, 'nacht'))})
							{/if}
						</p>
					{/if}
				</div>
				{#if data.stunden.length === 0}
					<p class="text-muted m-0 px-5 py-5">{$_('Noch keine Einträge.')}</p>
				{:else}
					<ul class="m-0 list-none p-0">
						{#each data.stunden as e (e.id)}
							<li
								class="scope-border flex flex-col gap-1 border-b px-5 py-4 last:border-b-0"
								class:text-muted={e.abgerechnet}
							>
								<div class="flex flex-wrap items-baseline justify-between gap-x-4">
									<span class="font-bold">{fmtRange(e)}</span>
									<span class="whitespace-nowrap">
										{fmtDuration(e.minuten)} · {e.art === 'nacht' ? $_('Nacht') : $_('Tag')}
									</span>
								</div>
								{#if e.taetigkeit}
									<span class="text-muted whitespace-pre-wrap">{e.taetigkeit}</span>
								{/if}
								{#if e.spesen}
									<span class="text-muted"
										>{$_('Spesen')}: CHF {fmtChf(e.spesen)}{e.spesenText
											? ` – ${e.spesenText}`
											: ''}</span
									>
								{/if}
								<span class="text-muted text-sm"
									>{e.abgerechnet ? $_('Abgerechnet') : $_('Offen')}</span
								>
							</li>
						{/each}
					</ul>
				{/if}
			</section>
		{/if}
	</div>
</Bounded>
