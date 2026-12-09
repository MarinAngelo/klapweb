<script lang="ts">
	import type { PageData } from './$types';
	import { _ } from '$lib/stores/i18n';
	import KontoPage from '$lib/components/konto/KontoPage.svelte';
	import SvgIcons from '$lib/components/SvgIcons.svelte';
	import { fmtTermin, todayIso } from '$lib/kontoFormat';
	export let data: PageData;

	const today = todayIso();
	const byStart = (a: { datum: string; uhrzeit: string }, b: { datum: string; uhrzeit: string }) =>
		`${a.datum}${a.uhrzeit}`.localeCompare(`${b.datum}${b.uhrzeit}`);
	$: upcoming = data.bookings.filter((b) => b.datum >= today).sort(byStart);
	$: past = data.bookings
		.filter((b) => b.datum < today)
		.sort(byStart)
		.reverse();
	$: sections = [
		{ title: $_('Bevorstehende Termine'), bookings: upcoming, muted: false },
		...(past.length ? [{ title: $_('Vergangene Termine'), bookings: past, muted: true }] : [])
	];
</script>

<KontoPage title={$_('Termine')} back>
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
							<span class="text-muted">{fmtTermin(booking.datum, booking.uhrzeit, $_)}</span>
							{#if booking.ort?.adresse?.trim()}
								<span class="text-muted inline-flex items-center gap-1.5">
									<SvgIcons name="location" size="1.1em" />
									{booking.ort.adresse.trim()}
								</span>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	{/each}
</KontoPage>
