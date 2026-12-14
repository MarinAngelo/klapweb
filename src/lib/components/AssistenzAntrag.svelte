<script lang="ts">
	import type { RichTextField } from '@prismicio/client';
	import { _ } from '$lib/stores/i18n';
	import Heading from '$lib/components/Heading.svelte';
	import Button from '$lib/components/Button.svelte';
	import PrismicRichText from '$lib/components/PrismicRichText.svelte';
	import Checkbox from '$lib/components/Checkbox.svelte';
	import { page } from '$app/stores';
	import { getLegalHref } from '$lib/utils/legalHref';
	import {
		ANSTELLUNGEN,
		ANTRAG_REQUIRED,
		CHECKED_DETAILS,
		DETAIL_INPUT_TYPE,
		DETAIL_OPTIONS,
		DETAIL_PLACEHOLDER,
		PERSON_DETAILS,
		type PersonDetail
	} from '$lib/assistenz';

	/**
	 * Formular slice, variation "assistenzAntrag": personal details of a new assistant →
	 * /api/assistenz/antrag → approval in the admin (Assistenz › Personalien) → person.
	 */
	export let primary: {
		heading?: string | null;
		intro_text?: RichTextField;
		submit_label?: string | null;
		success_text?: RichTextField;
	};
	/** Unique per slice on the page (ids of the inputs) */
	export let idPrefix = 'assistenz-antrag';

	const EMPTY = [] as unknown as RichTextField;
	$: introText = primary.intro_text ?? EMPTY;
	$: successText = primary.success_text ?? EMPTY;

	const AUTOCOMPLETE: Partial<Record<PersonDetail, string>> = {
		vorname: 'given-name',
		nachname: 'family-name',
		geburtsdatum: 'bday',
		email: 'email',
		adresse: 'address-line1',
		adresszusatz: 'address-line2',
		plz: 'postal-code',
		ort: 'address-level2'
	};
	/** Two fields side by side from md (PLZ + Ort, Vorname + Nachname) */
	const WIDE: PersonDetail[] = [
		'anrede',
		'nationalitaet',
		'email',
		'adresse',
		'adresszusatz',
		'ahvNr',
		'bank'
	];

	let values: Partial<Record<PersonDetail, string>> = {};
	let errors: Partial<Record<PersonDetail, string | null>> = {};
	let anstellung = '';
	let website = ''; // honeypot
	let privacyAccepted = false;
	$: privacyHref = getLegalHref(
		$page.data.lang,
		$page.data.mainLang,
		'datenschutzerklaerung',
		'privacy-policy'
	);
	let state: 'idle' | 'sending' | 'done' = 'idle';
	let errorKey = '';

	$: hasFieldError = Object.values(errors).some(Boolean);

	/**
	 * AHV-Nr. / IBAN: while typing only once complete (or to clear a shown error), otherwise on
	 * leaving the field; a valid value is shown in the usual notation.
	 */
	function check(key: PersonDetail, final: boolean) {
		const rule = CHECKED_DETAILS[key];
		if (!rule) return;
		const value = (values[key] ?? '').trim();
		const error = value ? rule.error(value) : null;
		if (final || rule.complete(value) || !error) errors = { ...errors, [key]: error };
		if (final && value && !error) values = { ...values, [key]: rule.format(value) };
	}

	/** Without bind:value (the input type differs per field, Svelte allows no dynamic type there) */

	function setValue(key: PersonDetail, event: Event) {
		values = { ...values, [key]: (event.currentTarget as HTMLInputElement).value };

		check(key, false);
	}

	async function submit() {
		for (const key of Object.keys(CHECKED_DETAILS) as PersonDetail[]) check(key, true);
		if (hasFieldError) return;
		if (!privacyAccepted) {
			errorKey = 'Bitte die Datenschutzbestimmungen akzeptieren.';
			return;
		}
		errorKey = '';
		state = 'sending';
		try {
			const res = await fetch('/api/assistenz/antrag', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ ...values, anstellung, website, privacy: privacyAccepted })
			});
			if (res.ok) {
				state = 'done';
				values = {};
				anstellung = '';
				return;
			}
			const { error } = await res.json().catch(() => ({ error: '' }));
			errorKey = error || 'Die Angaben konnten nicht gesendet werden.';
		} catch {
			errorKey = 'Die Angaben konnten nicht gesendet werden.';
		}
		state = 'idle';
	}
</script>

<div class="assistenz-antrag">
	{#if primary.heading}
		<Heading tag="h2" class="mt-0">{primary.heading}</Heading>
	{/if}

	{#if state === 'done'}
		<div role="status">
			{#if successText.length}
				<PrismicRichText field={successText} />
			{:else}
				<p>{$_('Vielen Dank! Ihre Angaben wurden gesendet und werden geprüft.')}</p>
			{/if}
		</div>
	{:else}
		{#if introText.length}
			<PrismicRichText field={introText} />
		{/if}

		<form on:submit|preventDefault={submit} class="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
			{#each PERSON_DETAILS as d (d.key)}
				{@const required = ANTRAG_REQUIRED.includes(d.key)}
				<div class={WIDE.includes(d.key) ? 'md:col-span-2' : ''}>
					<label class="block text-base font-bold" for="{idPrefix}-{d.key}">
						{$_(d.label)}{required ? ' *' : ''}
					</label>
					{#if DETAIL_OPTIONS[d.key]}
						<select
							id="{idPrefix}-{d.key}"
							{required}
							bind:value={values[d.key]}
							class="form-input form-input-lg md:max-w-xs"
						>
							<option value="">–</option>
							{#each DETAIL_OPTIONS[d.key] ?? [] as option}
								<option value={option}>{$_(option)}</option>
							{/each}
						</select>
					{:else}
						<input
							id="{idPrefix}-{d.key}"
							type={DETAIL_INPUT_TYPE[d.key] ?? 'text'}
							{required}
							value={values[d.key] ?? ''}
							placeholder={DETAIL_PLACEHOLDER[d.key] ?? ''}
							autocomplete={AUTOCOMPLETE[d.key] ?? 'off'}
							inputmode={d.key === 'ahvNr' || d.key === 'plz' ? 'numeric' : undefined}
							aria-invalid={!!errors[d.key] || undefined}
							aria-describedby={errors[d.key] ? `${idPrefix}-${d.key}-error` : undefined}
							on:input={(e) => setValue(d.key, e)}
							on:blur={() => check(d.key, true)}
							class="form-input form-input-lg"
						/>
						{#if errors[d.key]}
							<p id="{idPrefix}-{d.key}-error" class="m-0 mt-1 text-sm text-red-600">
								{$_(String(errors[d.key]))}
							</p>
						{/if}
					{/if}
				</div>
			{/each}

			<div class="md:col-span-2">
				<label class="block text-base font-bold" for="{idPrefix}-anstellung">
					{$_('Gewünschte Anstellungsform')} *
				</label>
				<select
					id="{idPrefix}-anstellung"
					required
					bind:value={anstellung}
					class="form-input form-input-lg md:max-w-xs"
				>
					<option value="" disabled>–</option>
					{#each ANSTELLUNGEN as a}
						<option value={a}>{a}</option>
					{/each}
				</select>
			</div>

			<!-- Honeypot: hidden from people and screen readers, bots fill it -->
			<div class="form-honeypot" aria-hidden="true">
				<label for="{idPrefix}-website">Website</label>
				<input
					id="{idPrefix}-website"
					type="text"
					tabindex="-1"
					autocomplete="off"
					bind:value={website}
				/>
			</div>

			<label for="{idPrefix}-privacy" class="flex cursor-pointer items-start gap-3 md:col-span-2">
				<Checkbox id="{idPrefix}-privacy" bind:checked={privacyAccepted} />
				<span>
					{$_('Ich akzeptiere die')}
					<a href={privacyHref} target="_blank" rel="noopener" class="underline"
						>{$_('Datenschutzbestimmungen')}</a
					>. *
				</span>
			</label>

			{#if errorKey}
				<p role="alert" class="m-0 text-sm text-red-600 md:col-span-2">{$_(errorKey)}</p>
			{/if}

			<div class="md:col-span-2">
				<Button
					link={undefined}
					mb={false}
					disabled={state === 'sending' || hasFieldError}
					text={state === 'sending'
						? $_('Wird gesendet …')
						: primary.submit_label || $_('Angaben senden')}
				/>
			</div>
		</form>
	{/if}
</div>
