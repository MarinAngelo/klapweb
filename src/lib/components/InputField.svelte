<script lang="ts">
	import { pageColors } from '$lib/stores/pageColors';
	const pageColorsStore = pageColors();
	import { TIMEZONES } from '$lib/utils/timezones';
	import { theme } from '$lib/stores/theme';
	import { shadeColor } from '$lib/utils/color';
	import Checkbox from '$lib/components/Checkbox.svelte';
	import { _ } from '$lib/stores/i18n';

	export let field: {
		field_name: string | null;
		field_type: string | null;
		required: boolean;
		options?: string | null; // Optionen als String, durch Kommas getrennt
		placeholder?: string | null;
		maxlength?: number | null;
		min?: number | null;
		max?: number | null;
		'invalid_feedback-text'?: string | null;
		invalid_feedback_text?: string | null;
	};
	// compact=true: full border + text-sm styling (matches hardcoded invoice fields)
	export let compact = false;
	// inline=true: Label und Input nebeneinander statt übereinander
	export let inline = false;
	export let showLabel = true;
	export let inputId: string | undefined = undefined;

	// Technischer Schlüssel: Typ hat Vorrang, sonst normalisierter Label
	const typeKeys: Record<string, string> = {
		'E-Mail': 'email',
		Textbereich: 'message',
		Suche: 'search',
		Land: 'land',
		Termin: 'termin',
		Zeitzone: 'zeitzone'
	};
	$: key =
		typeKeys[field.field_type ?? ''] ||
		(field.field_name ?? '').toLowerCase().replace(/[^a-z0-9]/g, '') ||
		'';

	// Mapping von benutzerfreundlichen Typen zu HTML-Typen
	const typeMapping: Record<string, string> = {
		Ankreuzfeld: 'checkbox',
		Einzelauswahl: 'radio',
		Auswahlliste: 'select',
		Textfeld: 'text',
		Suche: 'search',
		Code: 'code',
		Zahl: 'number',
		'E-Mail': 'email',
		Textbereich: 'textarea',
		Telefon: 'tel',
		Land: 'select-country',
		Termin: 'select-termin',
		Zeitzone: 'select-zeitzone'
	};

	// Termin-Auswahl: verfügbare Slots laden
	export let refreshKey: number = 0;
	interface AvailableTermin {
		id: string;
		label: string;
		titel?: string;
		uhrzeit?: string;
		endzeit?: string;
		sessionLaenge?: number | null;
		arbeitstagLabel?: string;
		angebotId?: string;
	}
	// Appointment field without a name in the CMS → default label
	$: fieldLabel = field.field_name || (field.field_type === 'Termin' ? $_('Termin') : '');

	let termine: AvailableTermin[] = [];
	// Offer preselected via ?angebot=<uid> (Kacheln «Buchbare Angebote»); cleared by «Alle Angebote anzeigen»
	let allTermine: AvailableTermin[] = [];
	let preselectedOffer = '';
	let offerWithoutSlots = false;
	let termineLoading = false;
	// Empty-state hint only after the first load (prerendered HTML has no slots yet)
	let termineLoaded = false;
	let termineError = false;
	let selectedTermin = '';
	// Steps from the customer's view: offer → day → time
	let selectedOffer = '';
	let selectedWorkday = '';

	type Offer = { id: string; titel: string; sessionLaenge?: number | null };
	const offerKey = (t: AvailableTermin) => t.angebotId || t.titel || t.label;
	$: offers = Object.values(
		termine.reduce<Record<string, Offer>>((map, t) => {
			map[offerKey(t)] ??= {
				id: offerKey(t),
				titel: t.titel ?? t.label,
				sessionLaenge: t.sessionLaenge
			};
			return map;
		}, {})
	);
	// Only one offer (or preselected) → no offer step
	$: activeOffer = selectedOffer || (offers.length === 1 ? offers[0].id : '');
	$: activeOfferInfo = offers.find((o) => o.id === activeOffer);
	// Days → times of the chosen offer (one slot per time)
	$: termineByWorkday = termine
		.filter((t) => offerKey(t) === activeOffer)
		.reduce<Record<string, Record<string, AvailableTermin>>>((groups, termin) => {
			const workday = termin.arbeitstagLabel || termin.label.split(' – ')[0] || $_('Termin');
			const time = termin.uhrzeit || $_('Ganztägig');
			(groups[workday] ??= {})[time] ??= termin;
			return groups;
		}, {});
	$: selectedWorkdaySlots = termineByWorkday[selectedWorkday] ?? {};

	function showAllOffers() {
		preselectedOffer = '';
		offerWithoutSlots = false;
		termine = allTermine;
		chooseOffer('');
	}

	function chooseOffer(offer: string) {
		selectedOffer = offer;
		chooseWorkday('');
	}

	function chooseWorkday(workday: string) {
		selectedWorkday = workday;
		selectedTermin = '';
	}

	const countries = [
		'Afghanistan',
		'Ägypten',
		'Albanien',
		'Algerien',
		'Andorra',
		'Angola',
		'Antigua und Barbuda',
		'Äquatorialguinea',
		'Argentinien',
		'Armenien',
		'Aserbaidschan',
		'Äthiopien',
		'Australien',
		'Bahamas',
		'Bahrain',
		'Bangladesch',
		'Barbados',
		'Belarus',
		'Belgien',
		'Belize',
		'Benin',
		'Bhutan',
		'Bolivien',
		'Bosnien und Herzegowina',
		'Botswana',
		'Brasilien',
		'Brunei',
		'Bulgarien',
		'Burkina Faso',
		'Burundi',
		'Chile',
		'China',
		'Costa Rica',
		'Dänemark',
		'Deutschland',
		'Dominica',
		'Dominikanische Republik',
		'Dschibuti',
		'Ecuador',
		'El Salvador',
		'Elfenbeinküste',
		'Eritrea',
		'Estland',
		'Eswatini',
		'Fidschi',
		'Finnland',
		'Frankreich',
		'Gabun',
		'Gambia',
		'Georgien',
		'Ghana',
		'Grenada',
		'Griechenland',
		'Guatemala',
		'Guinea',
		'Guinea-Bissau',
		'Guyana',
		'Haiti',
		'Honduras',
		'Indien',
		'Indonesien',
		'Irak',
		'Iran',
		'Irland',
		'Island',
		'Israel',
		'Italien',
		'Jamaika',
		'Japan',
		'Jemen',
		'Jordanien',
		'Kambodscha',
		'Kamerun',
		'Kanada',
		'Kap Verde',
		'Kasachstan',
		'Katar',
		'Kenia',
		'Kirgisistan',
		'Kiribati',
		'Kolumbien',
		'Komoren',
		'Kongo (Dem. Rep.)',
		'Kongo (Rep.)',
		'Kosovo',
		'Kroatien',
		'Kuba',
		'Kuwait',
		'Laos',
		'Lesotho',
		'Lettland',
		'Libanon',
		'Liberia',
		'Libyen',
		'Liechtenstein',
		'Litauen',
		'Luxemburg',
		'Madagaskar',
		'Malawi',
		'Malaysia',
		'Malediven',
		'Mali',
		'Malta',
		'Marokko',
		'Marshallinseln',
		'Mauretanien',
		'Mauritius',
		'Mexiko',
		'Mikronesien',
		'Moldawien',
		'Monaco',
		'Mongolei',
		'Montenegro',
		'Mosambik',
		'Myanmar',
		'Namibia',
		'Nauru',
		'Nepal',
		'Neuseeland',
		'Nicaragua',
		'Niederlande',
		'Niger',
		'Nigeria',
		'Nordkorea',
		'Nordmazedonien',
		'Norwegen',
		'Oman',
		'Österreich',
		'Pakistan',
		'Palau',
		'Panama',
		'Papua-Neuguinea',
		'Paraguay',
		'Peru',
		'Philippinen',
		'Polen',
		'Portugal',
		'Ruanda',
		'Rumänien',
		'Russland',
		'Salomonen',
		'Sambia',
		'Samoa',
		'San Marino',
		'São Tomé und Príncipe',
		'Saudi-Arabien',
		'Schweden',
		'Schweiz',
		'Senegal',
		'Serbien',
		'Seychellen',
		'Sierra Leone',
		'Simbabwe',
		'Singapur',
		'Slowakei',
		'Slowenien',
		'Somalia',
		'Spanien',
		'Sri Lanka',
		'St. Kitts und Nevis',
		'St. Lucia',
		'St. Vincent und die Grenadinen',
		'Sudan',
		'Südafrika',
		'Südkorea',
		'Südsudan',
		'Suriname',
		'Syrien',
		'Tadschikistan',
		'Tansania',
		'Thailand',
		'Timor-Leste',
		'Togo',
		'Tonga',
		'Trinidad und Tobago',
		'Tschad',
		'Tschechien',
		'Tunesien',
		'Türkei',
		'Turkmenistan',
		'Tuvalu',
		'Uganda',
		'Ukraine',
		'Ungarn',
		'Uruguay',
		'Usbekistan',
		'Vanuatu',
		'Vatikanstadt',
		'Venezuela',
		'Vereinigte Arabische Emirate',
		'Vereinigte Staaten',
		'Vereinigtes Königreich',
		'Vietnam',
		'Zentralafrikanische Republik',
		'Zypern'
	];

	// HTML-Typ basierend auf dem Mapping (reaktiv: aktualisiert sich wenn field.field_type ändert)
	$: htmlType = typeMapping[field.field_type ?? ''] || field.field_type || 'text';
	$: choiceOptions = (field.options ?? '')
		.split(',')
		.map((o) => o.trim())
		.filter(Boolean);
	// «Einzelauswahl» with two options (e.g. Ja / Nein): options on the label's line
	$: radioBesideLabel = htmlType === 'radio' && choiceOptions.length === 2 && !inline && !compact;

	async function loadTermine(_key: number) {
		void _key;
		termineLoading = true;
		termineError = false;
		selectedTermin = '';
		selectedWorkday = '';
		selectedOffer = '';
		try {
			const r = await fetch('/api/termine');
			if (!r.ok) {
				termineError = true;
				return;
			}
			allTermine = await r.json();
			const offerUid = new URL(window.location.href).searchParams.get('angebot') ?? '';
			const offerTermine = offerUid
				? allTermine.filter((termin) => termin.angebotId === offerUid)
				: [];
			// No free slots for the chosen offer → hint (other offers on request)
			preselectedOffer = offerTermine.length ? offerTermine[0].titel || offerUid : '';
			selectedOffer = offerTermine.length ? offerKey(offerTermine[0]) : '';
			offerWithoutSlots = !!offerUid && !offerTermine.length;
			termine = offerUid ? offerTermine : allTermine;
		} catch {
			termineError = true;
		} finally {
			termineLoading = false;
			termineLoaded = true;
		}
	}

	$: if (field.field_type === 'Termin' && typeof window !== 'undefined') loadTermine(refreshKey);

	// Telefon: Vorwahl + Nummer
	const countryPrefixes = [
		{ prefix: '+41', label: '🇨🇭 +41' },
		{ prefix: '+49', label: '🇩🇪 +49' },
		{ prefix: '+43', label: '🇦🇹 +43' },
		{ prefix: '+33', label: '🇫🇷 +33' },
		{ prefix: '+39', label: '🇮🇹 +39' },
		{ prefix: '+44', label: '🇬🇧 +44' },
		{ prefix: '+1', label: '🇺🇸 +1' },
		{ prefix: '+34', label: '🇪🇸 +34' },
		{ prefix: '+31', label: '🇳🇱 +31' },
		{ prefix: '+32', label: '🇧🇪 +32' },
		{ prefix: '+352', label: '🇱🇺 +352' },
		{ prefix: '+48', label: '🇵🇱 +48' },
		{ prefix: '+351', label: '🇵🇹 +351' },
		{ prefix: '+420', label: '🇨🇿 +420' },
		{ prefix: '+7', label: '🇷🇺 +7' },
		{ prefix: '+90', label: '🇹🇷 +90' },
		{ prefix: '+86', label: '🇨🇳 +86' },
		{ prefix: '+81', label: '🇯🇵 +81' },
		{ prefix: '+82', label: '🇰🇷 +82' },
		{ prefix: '+91', label: '🇮🇳 +91' },
		{ prefix: '+55', label: '🇧🇷 +55' },
		{ prefix: '+52', label: '🇲🇽 +52' },
		{ prefix: '+54', label: '🇦🇷 +54' },
		{ prefix: '+61', label: '🇦🇺 +61' },
		{ prefix: '+64', label: '🇳🇿 +64' },
		{ prefix: '+27', label: '🇿🇦 +27' },
		{ prefix: '+971', label: '🇦🇪 +971' },
		{ prefix: '+966', label: '🇸🇦 +966' },
		{ prefix: '+20', label: '🇪🇬 +20' }
	];
	let prefix = '+41';
	let localNumber = '';
	export let value: string | number = '';
	// Start value from the parent (e.g. currency switch «CHF»), then two-way via bind:value
	let textValue = typeof value === 'string' ? value : '';
	let numberValue: number | null = typeof value === 'number' ? value : null;
	$: if (
		htmlType === 'text' ||
		htmlType === 'search' ||
		htmlType === 'code' ||
		htmlType === 'email' ||
		htmlType === 'select' ||
		htmlType === 'textarea'
	)
		value = textValue;
	$: if (htmlType === 'number') value = numberValue ?? '';
	$: if (htmlType === 'tel') value = localNumber ? `${prefix} ${localNumber}` : '';

	$: selectOptionBg = shadeColor($pageColorsStore.pageBgColor || '#ffffff', -30);

	function handleCodeInput(e: Event) {
		textValue = (e.target as HTMLInputElement).value.toUpperCase();
	}

	function sanitizeTel(e: Event) {
		const input = e.target as HTMLInputElement;
		const clean = input.value.replace(/[^0-9 \-()]/g, '');
		if (clean !== input.value) {
			input.value = clean;
			localNumber = clean;
		}
	}
</script>

<div
	class={inline
		? 'w-full contents'
		: radioBesideLabel
			? 'mb-4 flex flex-wrap items-center gap-x-6 gap-y-2'
			: 'mb-4'}
>
	<!-- Label -->
	{#if htmlType !== 'checkbox' && showLabel}
		<label
			for={inputId ?? key}
			class={inline
				? 'text-base font-bold flex-shrink-0'
				: compact
					? 'block text-sm font-semibold mb-1'
					: 'block text-base font-bold'}
		>
			{fieldLabel}{field.required ? ' *' : ''}
		</label>
	{/if}

	<div class={inline ? 'flex-1' : ''}>
		{#if htmlType === 'search'}
			<input
				type="search"
				id={inputId ?? key}
				name={inputId ?? key}
				bind:value={textValue}
				required={field.required}
				placeholder={field.placeholder ?? ''}
				class={compact ? 'form-input-compact' : 'input form-input'}
				on:input
				on:blur
				on:change
			/>
		{:else if htmlType === 'text'}
			<input
				type="text"
				id={inputId ?? key}
				name={inputId ?? key}
				bind:value={textValue}
				required={field.required}
				placeholder={field.placeholder ?? ''}
				class={compact ? 'form-input-compact' : 'input form-input'}
				on:input
				on:blur
				on:change
			/>
		{:else if htmlType === 'number'}
			<input
				type="number"
				id={inputId ?? key}
				name={inputId ?? key}
				bind:value={numberValue}
				required={field.required}
				min={field.min ?? undefined}
				max={field.max ?? undefined}
				placeholder={field.placeholder ?? ''}
				class={compact ? 'form-input-compact' : 'input form-input'}
				on:blur
				on:change
			/>
		{:else if htmlType === 'code'}
			<input
				type="text"
				id={inputId ?? key}
				name={inputId ?? key}
				bind:value={textValue}
				required={field.required}
				placeholder={field.placeholder ?? ''}
				maxlength={field.maxlength ?? undefined}
				autocomplete="off"
				class={compact
					? 'form-input-compact uppercase tracking-widest font-mono code-input'
					: 'input form-input uppercase tracking-widest font-mono code-input'}
				on:input={handleCodeInput}
				on:blur
				on:change
			/>
		{:else if htmlType === 'email'}
			<input
				type="email"
				id={inputId ?? key}
				name={inputId ?? key}
				bind:value={textValue}
				required={field.required}
				placeholder={field.placeholder ?? ''}
				class={compact ? 'form-input-compact' : 'input form-input'}
				on:blur
				on:change
			/>
		{:else if htmlType === 'tel'}
			{#if compact}
				<div class="form-input-compact flex items-center p-0">
					<select
						bind:value={prefix}
						class="p-2 shrink-0 focus:outline-none bg-transparent text-page border-0"
					>
						{#each countryPrefixes as cp}
							<option value={cp.prefix}>{cp.label}</option>
						{/each}
					</select>
					<input
						type="tel"
						id={inputId ?? key}
						bind:value={localNumber}
						required={field.required}
						placeholder={field.placeholder ?? ''}
						pattern={'[0-9 \\-\\(\\)]{4,25}'}
						inputmode="numeric"
						class="py-2 pr-3 min-w-0 flex-1 focus:outline-none bg-transparent text-page border-0"
						on:input={sanitizeTel}
						on:blur
						on:change
					/>
				</div>
			{:else}
				<div class="form-input-underline flex items-end mt-1">
					<select
						bind:value={prefix}
						class="input p-2 shrink-0 focus:outline-none focus:ring-0 appearance-none cursor-pointer bg-page-bg text-page border-0"
					>
						{#each countryPrefixes as cp}
							<option value={cp.prefix}>{cp.label}</option>
						{/each}
					</select>
					<input
						type="tel"
						id={inputId ?? key}
						bind:value={localNumber}
						required={field.required}
						placeholder={field.placeholder ?? ''}
						pattern={'[0-9 \\-\\(\\)]{4,25}'}
						inputmode="numeric"
						class="input p-2 min-w-0 flex-1 focus:outline-none focus:ring-0 bg-page-bg text-page border-0"
						on:input={sanitizeTel}
						on:blur
						on:change
					/>
				</div>
			{/if}
			<input type="hidden" name={key} value={localNumber ? `${prefix} ${localNumber}` : ''} />
		{:else if htmlType === 'textarea'}
			{#if compact}
				<textarea
					id={inputId ?? key}
					name={key}
					required={field.required}
					placeholder={field.placeholder ?? ''}
					rows="4"
					bind:value={textValue}
					class="form-input-compact"
					on:blur
					on:change
				></textarea>
			{:else}
				<div class="form-input-underline">
					<textarea
						id={inputId ?? key}
						name={key}
						required={field.required}
						placeholder={field.placeholder ?? ''}
						rows="4"
						bind:value={textValue}
						class="input mt-1 p-2 block w-full rounded-md focus:outline-none focus:ring-0 bg-page-bg text-page"
						on:blur
						on:change
					></textarea>
				</div>
			{/if}
		{:else if htmlType === 'select'}
			<select
				id={inputId ?? key}
				name={inputId ?? key}
				required={field.required}
				bind:value={textValue}
				class={compact ? 'form-input-compact' : 'input form-input rounded-md'}
				on:blur
				on:change
			>
				<!-- Optional field: the empty choice can be selected again -->
				<option value="" disabled={!!field.required}>{$_('Bitte auswählen')}</option>
				{#each field.options?.split(',') || [] as option}
					<option
						value={option?.trim() ?? ''}
						class="text-page"
						style:background-color={selectOptionBg}>{option?.trim() ?? ''}</option
					>
				{/each}
			</select>
		{:else if htmlType === 'radio'}
			<div class={radioBesideLabel ? 'flex flex-wrap gap-x-6 gap-y-2' : 'flex flex-col gap-2 mt-3'}>
				{#each field.options?.split(',') || [] as option}
					<label class="inline-flex items-center">
						<input
							type="radio"
							name={key}
							value={option?.trim() ?? ''}
							required={field.required}
							class="shrink-0"
						/>
						<span class="ml-2">{option?.trim() ?? ''}</span>
					</label>
				{/each}
			</div>
		{:else if htmlType === 'select-country'}
			<select
				id={inputId ?? key}
				name={inputId ?? key}
				required={field.required}
				class={compact ? 'form-input-compact' : 'input form-input rounded-md'}
				on:blur
				on:change
			>
				<option value="" disabled selected>{$_('Bitte auswählen')}</option>
				{#each countries as country}
					<option value={country} class="text-page" style:background-color={selectOptionBg}
						>{country}</option
					>
				{/each}
			</select>
		{:else if htmlType === 'checkbox'}
			<div class="flex items-center">
				<label class="flex items-center" for={key}>
					<Checkbox
						id={key}
						name={key}
						checked={false}
						value="Ausgewählt"
						required={!!field.required}
					/>
					<span
						class="{compact ? 'ml-2' : 'ml-4'} {compact
							? 'text-sm font-semibold'
							: 'text-base font-medium'}">{field.field_name ?? ''}{field.required ? ' *' : ''}</span
					>
				</label>
			</div>
		{:else if htmlType === 'select-termin'}
			{#if termineLoading}
				<div class="page-loading-overlay" role="status" aria-live="polite">
					<div class="page-loading-spinner" aria-hidden="true"></div>
					<span class="sr-only">{$_('Termine werden geladen…')}</span>
				</div>
			{:else if termineError}
				<p class="text-sm text-red-500">{$_('Termine konnten nicht geladen werden.')}</p>
			{:else if offerWithoutSlots}
				<p class="termin-offer-hint text-sm">
					{$_('Für das gewählte Angebot sind zurzeit keine Termine frei.')}
					{#if allTermine.length}
						·
						<button type="button" class="underline" on:click={showAllOffers}>
							{$_('Alle Angebote anzeigen')}
						</button>
					{/if}
				</p>
			{:else if termine.length === 0}
				{#if termineLoaded}
					<p class="text-sm text-muted">{$_('Keine verfügbaren Termine.')}</p>
				{/if}
			{:else}
				{#if preselectedOffer}
					<p class="termin-offer-hint text-sm">
						{$_('Termine für')} «{preselectedOffer}» ·
						<button type="button" class="underline" on:click={showAllOffers}>
							{$_('Alle Angebote anzeigen')}
						</button>
					</p>
				{/if}
				<div
					class="termin-selection"
					role="radiogroup"
					aria-label={field.field_name ?? $_('Termin')}
				>
					{#if !activeOffer}
						<section class="termin-step">
							<h4>{$_('Angebot wählen')}</h4>
							<div class="termin-day-options">
								{#each offers as offer (offer.id)}
									<button
										type="button"
										class="termin-time-option"
										on:click={() => chooseOffer(offer.id)}
									>
										<strong>{offer.titel}</strong>
										{#if offer.sessionLaenge}<span>{offer.sessionLaenge} {$_('Minuten')}</span>{/if}
									</button>
								{/each}
							</div>
						</section>
					{:else}
						<div class="termin-step-heading">
							<p class="termin-step-choice">
								<strong>{activeOfferInfo?.titel ?? ''}</strong>{#if activeOfferInfo?.sessionLaenge}
									<small class="termin-step-sub"
										>{activeOfferInfo.sessionLaenge} {$_('Minuten')}</small
									>{/if}
							</p>
							{#if offers.length > 1 && !preselectedOffer}
								<button type="button" class="termin-back" on:click={() => chooseOffer('')}
									>{$_('Angebot ändern')}</button
								>
							{/if}
						</div>
						{#if !selectedWorkday}
							<section class="termin-step">
								<h4 class="termin-step-title">{$_('Tag wählen')}</h4>
								<div class="termin-day-options">
									{#each Object.keys(termineByWorkday) as workday}
										<button
											type="button"
											class="termin-day-option"
											on:click={() => chooseWorkday(workday)}
										>
											{workday}
										</button>
									{/each}
								</div>
							</section>
						{:else}
							<section class="termin-step">
								<div class="termin-step-heading">
									<p class="termin-step-choice"><strong>{selectedWorkday}</strong></p>
									<button type="button" class="termin-back" on:click={() => chooseWorkday('')}
										>{$_('Tag ändern')}</button
									>
								</div>
								<h4 class="termin-step-title">{$_('Zeit wählen')}</h4>
								<div class="termin-options">
									{#each Object.entries(selectedWorkdaySlots) as [time, t] (t.id)}
										<label class:selected={selectedTermin === t.id} class="termin-option">
											<input
												type="radio"
												id={`${key}-${t.id}`}
												name={key}
												value={t.id}
												bind:group={selectedTermin}
												required={field.required}
												on:blur
												on:change
											/>
											<span class="termin-option-content">
												<strong>{time}{t.endzeit ? `–${t.endzeit}` : ''}</strong>
											</span>
										</label>
									{/each}
								</div>
							</section>
						{/if}
					{/if}
				</div>
			{/if}
		{:else if htmlType === 'select-zeitzone'}
			<select
				id={inputId ?? key}
				name={key}
				required={field.required}
				class={compact ? 'form-input-compact' : 'input form-input rounded-md'}
				on:blur
				on:change
			>
				<option value="">{$_('Zeitzone wählen')}</option>
				{#each TIMEZONES as tz}
					<option value={tz.value} class="text-page" style:background-color={selectOptionBg}
						>{tz.label}</option
					>
				{/each}
			</select>
		{/if}
		{#if field['invalid_feedback-text']}
			<p class="text-red-500 text-sm mt-1">{field['invalid_feedback-text']}</p>
		{/if}
	</div>
</div>

<!-- Alle globalen styles hier definieren-->
<style>
	.input {
		font-size: 18px;
		line-height: 1.5;
	}

	.termin-selection {
		display: grid;
		gap: 1.25rem;
		margin-top: 0.75rem;
	}

	.termin-step {
		display: grid;
		gap: 0.75rem;
	}

	.termin-step-heading {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 1rem;
	}

	.termin-step-heading h4,
	.termin-step-title,
	.termin-step-choice {
		margin: 0;
	}

	.termin-step-sub {
		margin-left: 0.5rem;
		font-size: 0.8rem;
		font-weight: 400;
	}

	.termin-day-options,
	.termin-time-options {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(14rem, 100%), 1fr));
		gap: 0.625rem;
	}

	.termin-day-option,
	.termin-time-option {
		border: 1px solid color-mix(in srgb, var(--page-color) 28%, transparent);
		padding: 0.875rem 1rem;
		background: color-mix(in srgb, var(--page-bg-color) 94%, var(--page-color));
		color: var(--page-color);
		text-align: left;
		cursor: pointer;
		transition:
			border-color 0.15s ease,
			background-color 0.15s ease,
			transform 0.15s ease;
	}

	.termin-day-option:hover,
	.termin-time-option:hover {
		border-color: var(--page-color);
		background: color-mix(in srgb, var(--page-color) 12%, var(--page-bg-color));
		transform: translateY(-1px);
	}

	.termin-day-option:focus-visible,
	.termin-time-option:focus-visible,
	.termin-back:focus-visible {
		outline: 2px solid var(--page-color);
		outline-offset: 2px;
	}

	.termin-time-option {
		display: grid;
		gap: 0.25rem;
	}

	.termin-time-option span {
		font-size: 0.8rem;
		opacity: 0.65;
	}

	.termin-back {
		border: 0;
		padding: 0;
		background: none;
		color: var(--page-color);
		font-size: 0.85rem;
		text-decoration: underline;
		cursor: pointer;
	}

	.termin-day {
		margin: 0;
	}

	.termin-day h4 {
		margin: 0 0 0.5rem;
		font-size: 1rem;
		font-weight: 700;
	}

	.termin-time-slots {
		display: grid;
		gap: 0.875rem;
	}

	.termin-time-slot h5 {
		margin: 0 0 0.375rem;
		font-size: 0.95rem;
		font-style: normal;
		font-weight: 700;
	}

	.termin-options {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(12rem, 100%), 1fr));
		gap: 0.625rem;
	}

	.termin-option {
		position: relative;
		display: flex;
		min-height: 4.5rem;
		cursor: pointer;
		align-items: center;
		gap: 0.75rem;
		border: 1px solid color-mix(in srgb, var(--page-color) 28%, transparent);
		padding: 0.75rem 0.875rem;
		background: color-mix(in srgb, var(--page-bg-color) 94%, var(--page-color));
		transition:
			border-color 0.15s ease,
			background-color 0.15s ease,
			transform 0.15s ease;
	}

	.termin-option-static {
		cursor: default;
	}

	.termin-option:hover {
		border-color: var(--page-color);
		transform: translateY(-1px);
	}

	.termin-option:focus-within {
		outline: 2px solid var(--page-color);
		outline-offset: 2px;
	}

	.termin-option.selected {
		border-color: var(--page-color);
		background: color-mix(in srgb, var(--page-color) 12%, var(--page-bg-color));
	}

	.termin-option input {
		width: 1rem;
		height: 1rem;
		margin: 0;
		accent-color: var(--page-color);
		flex: 0 0 auto;
	}

	.termin-option-content {
		display: grid;
		gap: 0.125rem;
	}

	.termin-option-content strong {
		font-size: 0.95rem;
		line-height: 1.25;
	}

	.termin-option-content span {
		font-size: 0.95rem;
		line-height: 1.25;
	}

	.termin-option-content small {
		font-size: 0.8rem;
		opacity: 0.65;
	}

	.code-input::placeholder {
		color: color-mix(in srgb, var(--page-color) 35%, transparent);
	}
</style>
