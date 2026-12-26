<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/stores';
	import Bounded from '$lib/components/Bounded.svelte';
	import Heading from '$lib/components/Heading.svelte';
	import InputField from '$lib/components/InputField.svelte';
	import { t } from '$lib/i18n/t';
	import { DOMAIN_FIELDS, normalizeDomain } from '$lib/utils/domain';

	export let data: {
		dienstleistung: string;
		warenkorb?: string;
		pageTitle: string;
		eventCheckout: boolean;
		extraFields: Array<{
			field_name: string | null;
			field_type: string | null;
			required: boolean;
			options?: string | null;
			placeholder?: string | null;
			invalid_feedback_text?: string | null;
		}>;
		showFirmaField: boolean;
		showAddressFields: boolean;
		showCommentField: boolean;
	};

	// Hardcoded invoice fields (always required, always on invoice)
	const allInvoiceFields = [
		{ key: 'vorname', label: 'Vorname', type: 'text', required: true, span: 1 },
		{ key: 'nachname', label: 'Nachname', type: 'text', required: true, span: 1 },
		{ key: 'firma', label: 'Firma', type: 'text', required: false, span: 1 },
		{ key: 'email', label: 'E-Mail', type: 'email', required: true, span: 1 },
		{ key: 'adresse', label: 'Adresse', type: 'text', required: true, span: 2 },
		{ key: 'plz', label: 'PLZ', type: 'text', required: true, span: 1 },
		{ key: 'ort', label: 'Ort', type: 'text', required: true, span: 1 },
		{ key: 'land', label: 'Land', type: 'select', required: true, span: 1 },
		{ key: 'tel', label: 'Tel. Nr.', type: 'tel', required: true, span: 1 },
		// «Projektname» is not asked: /api/invoice takes the registered domain, else it stays empty
		// and is set later in the order intake (/admin/bestellungen)
		{
			key: 'registrierter_domainname',
			label: 'Registrierter Domainname',
			type: 'text',
			required: false,
			span: 1
		},
		{
			key: 'gewuenschter_domainname',
			label: 'Gewünschter Domainname',
			type: 'text',
			required: false,
			span: 1
		}
	];

	const eventOnlyFields = new Set([
		'projektname',
		'registrierter_domainname',
		'gewuenschter_domainname'
	]);
	$: invoiceFields = data.eventCheckout
		? allInvoiceFields.filter((f) => {
				if (eventOnlyFields.has(f.key)) return false;
				if (f.key === 'firma') return data.showFirmaField;
				if (['adresse', 'plz', 'ort', 'land'].includes(f.key)) return data.showAddressFields;
				return true;
			})
		: allInvoiceFields;

	// Map extra fields (from Settings slices3) to InputField-compatible shape
	const vorwahlen = [
		{ code: '+41', label: '🇨🇭 +41' },
		{ code: '+49', label: '🇩🇪 +49' },
		{ code: '+43', label: '🇦🇹 +43' },
		{ code: '+423', label: '🇱🇮 +423' },
		{ code: '—', label: '——————' },
		{ code: '+1', label: '🇺🇸 +1' },
		{ code: '+7', label: '🇷🇺 +7' },
		{ code: '+20', label: '🇪🇬 +20' },
		{ code: '+27', label: '🇿🇦 +27' },
		{ code: '+30', label: '🇬🇷 +30' },
		{ code: '+31', label: '🇳🇱 +31' },
		{ code: '+32', label: '🇧🇪 +32' },
		{ code: '+33', label: '🇫🇷 +33' },
		{ code: '+34', label: '🇪🇸 +34' },
		{ code: '+36', label: '🇭🇺 +36' },
		{ code: '+39', label: '🇮🇹 +39' },
		{ code: '+40', label: '🇷🇴 +40' },
		{ code: '+44', label: '🇬🇧 +44' },
		{ code: '+45', label: '🇩🇰 +45' },
		{ code: '+46', label: '🇸🇪 +46' },
		{ code: '+47', label: '🇳🇴 +47' },
		{ code: '+48', label: '🇵🇱 +48' },
		{ code: '+351', label: '🇵🇹 +351' },
		{ code: '+352', label: '🇱🇺 +352' },
		{ code: '+353', label: '🇮🇪 +353' },
		{ code: '+354', label: '🇮🇸 +354' },
		{ code: '+358', label: '🇫🇮 +358' },
		{ code: '+359', label: '🇧🇬 +359' },
		{ code: '+370', label: '🇱🇹 +370' },
		{ code: '+371', label: '🇱🇻 +371' },
		{ code: '+372', label: '🇪🇪 +372' },
		{ code: '+380', label: '🇺🇦 +380' },
		{ code: '+381', label: '🇷🇸 +381' },
		{ code: '+385', label: '🇭🇷 +385' },
		{ code: '+386', label: '🇸🇮 +386' },
		{ code: '+389', label: '🇲🇰 +389' },
		{ code: '+420', label: '🇨🇿 +420' },
		{ code: '+421', label: '🇸🇰 +421' },
		{ code: '+61', label: '🇦🇺 +61' },
		{ code: '+62', label: '🇮🇩 +62' },
		{ code: '+63', label: '🇵🇭 +63' },
		{ code: '+64', label: '🇳🇿 +64' },
		{ code: '+65', label: '🇸🇬 +65' },
		{ code: '+66', label: '🇹🇭 +66' },
		{ code: '+81', label: '🇯🇵 +81' },
		{ code: '+82', label: '🇰🇷 +82' },
		{ code: '+86', label: '🇨🇳 +86' },
		{ code: '+90', label: '🇹🇷 +90' },
		{ code: '+91', label: '🇮🇳 +91' },
		{ code: '+92', label: '🇵🇰 +92' },
		{ code: '+94', label: '🇱🇰 +94' },
		{ code: '+98', label: '🇮🇷 +98' },
		{ code: '+212', label: '🇲🇦 +212' },
		{ code: '+213', label: '🇩🇿 +213' },
		{ code: '+216', label: '🇹🇳 +216' },
		{ code: '+234', label: '🇳🇬 +234' },
		{ code: '+254', label: '🇰🇪 +254' },
		{ code: '+60', label: '🇲🇾 +60' },
		{ code: '+852', label: '🇭🇰 +852' },
		{ code: '+886', label: '🇹🇼 +886' },
		{ code: '+966', label: '🇸🇦 +966' },
		{ code: '+971', label: '🇦🇪 +971' },
		{ code: '+972', label: '🇮🇱 +972' },
		{ code: '+974', label: '🇶🇦 +974' },
		{ code: '+962', label: '🇯🇴 +962' },
		{ code: '+961', label: '🇱🇧 +961' },
		{ code: '+58', label: '🇻🇪 +58' },
		{ code: '+55', label: '🇧🇷 +55' },
		{ code: '+54', label: '🇦🇷 +54' },
		{ code: '+56', label: '🇨🇱 +56' },
		{ code: '+57', label: '🇨🇴 +57' },
		{ code: '+51', label: '🇵🇪 +51' },
		{ code: '+52', label: '🇲🇽 +52' },
		{ code: '+506', label: '🇨🇷 +506' },
		{ code: '+502', label: '🇬🇹 +502' },
		{ code: '+504', label: '🇭🇳 +504' },
		{ code: '+507', label: '🇵🇦 +507' },
		{ code: '+595', label: '🇵🇾 +595' },
		{ code: '+598', label: '🇺🇾 +598' },
		{ code: '+375', label: '🇧🇾 +375' },
		{ code: '+994', label: '🇦🇿 +994' },
		{ code: '+995', label: '🇬🇪 +995' },
		{ code: '+998', label: '🇺🇿 +998' },
		{ code: '+7', label: '🇰🇿 +7 (KZ)' },
		{ code: '+964', label: '🇮🇶 +964' }
	];
	const laender = [
		'Schweiz',
		'Deutschland',
		'Österreich',
		'Liechtenstein',
		'—',
		'Afghanistan',
		'Albanien',
		'Algerien',
		'Andorra',
		'Angola',
		'Argentinien',
		'Armenien',
		'Australien',
		'Aserbaidschan',
		'Bahrain',
		'Bangladesch',
		'Belarus',
		'Belgien',
		'Bolivien',
		'Bosnien und Herzegowina',
		'Brasilien',
		'Bulgarien',
		'Chile',
		'China',
		'Costa Rica',
		'Dänemark',
		'Ecuador',
		'Estland',
		'Finnland',
		'Frankreich',
		'Georgien',
		'Ghana',
		'Griechenland',
		'Grossbritannien',
		'Guatemala',
		'Honduras',
		'Hong Kong',
		'Indien',
		'Indonesien',
		'Irak',
		'Iran',
		'Irland',
		'Island',
		'Israel',
		'Italien',
		'Japan',
		'Jordanien',
		'Kasachstan',
		'Kenia',
		'Kolumbien',
		'Kroatien',
		'Kuwait',
		'Lettland',
		'Libanon',
		'Litauen',
		'Luxemburg',
		'Malaysia',
		'Malta',
		'Marokko',
		'Mexiko',
		'Moldau',
		'Montenegro',
		'Neuseeland',
		'Niederlande',
		'Nigeria',
		'Nordmazedonien',
		'Norwegen',
		'Pakistan',
		'Panama',
		'Paraguay',
		'Peru',
		'Philippinen',
		'Polen',
		'Portugal',
		'Rumänien',
		'Russland',
		'Saudi-Arabien',
		'Schweden',
		'Serbien',
		'Singapur',
		'Slowakei',
		'Slowenien',
		'Spanien',
		'Sri Lanka',
		'Südafrika',
		'Südkorea',
		'Taiwan',
		'Thailand',
		'Tschechien',
		'Tunesien',
		'Türkei',
		'Ukraine',
		'Ungarn',
		'Uruguay',
		'USA',
		'Usbekistan',
		'Venezuela',
		'Vietnam',
		'Zypern'
	];
	const typeKeys: Record<string, string> = {
		'E-Mail': 'email',
		Textbereich: 'message',
		Land: 'land'
	};
	function extraFieldKey(f: (typeof data.extraFields)[0]): string {
		return (
			typeKeys[f.field_type ?? ''] ||
			(f.field_name ?? '').toLowerCase().replace(/[^a-z0-9]/g, '') ||
			''
		);
	}
	function extraFieldSpan(f: (typeof data.extraFields)[0]): number {
		return f.field_type === 'Textbereich' ? 2 : 1;
	}

	$: hasTabs = data.extraFields.length > 0;
	let activeTab: 'rechnung' | 'weitere' = 'rechnung';

	let fieldErrors: Record<string, string> = {};
	let isSubmitting = false;

	$: invoiceKeys = new Set(invoiceFields.map((f) => f.key));
	$: hasInvoiceErrors = Object.keys(fieldErrors).some((k) => invoiceKeys.has(k) && fieldErrors[k]);
	$: hasExtraErrors = Object.keys(fieldErrors).some((k) => !invoiceKeys.has(k) && fieldErrors[k]);

	function validateInvoice(): boolean {
		const errors: Record<string, string> = {};
		for (const f of invoiceFields) {
			if (f.required) {
				const el = document.querySelector<HTMLInputElement>(`[name="${f.key}"]`);
				if (!el?.value.trim()) errors[f.key] = t('Bitte ausfüllen', lang, du, ich);
			}
		}
		const emailEl = document.querySelector<HTMLInputElement>('[name="email"]');
		if (emailEl?.value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailEl.value)) {
			errors['email'] = t('Bitte gültige E-Mail eingeben', lang, du, ich);
		}
		// Domain names: cleaned («https://www.Beispiel.ch/» → «beispiel.ch»), must be valid
		for (const key of DOMAIN_FIELDS) {
			const el = document.querySelector<HTMLInputElement>(`[name="${key}"]`);
			if (!el?.value.trim()) continue;
			const domain = normalizeDomain(el.value);
			if (domain) el.value = domain;
			else errors[key] = t('Bitte gültigen Domainnamen eingeben, z. B. beispiel.ch', lang, du, ich);
			if (
				key === 'gewuenschter_domainname' &&
				domain &&
				wishedDomain?.domain === domain &&
				wishedDomain.status === 'vergeben'
			) {
				errors[key] = takenMessage(domain);
			}
		}
		// Errors of this tab are re-checked completely (fixed fields lose their message)
		const invoiceKeys = new Set(invoiceFields.map((f) => f.key));
		fieldErrors = {
			...Object.fromEntries(Object.entries(fieldErrors).filter(([k]) => !invoiceKeys.has(k))),
			...errors
		};
		return Object.keys(errors).length === 0;
	}

	/** «Gewünschter Domainname»: still registrable? (/api/checkout/domain-pruefen, RDAP/DNS) */
	let wishedDomain: {
		domain: string;
		status: 'frei' | 'vergeben' | 'unbekannt' | 'pruefe';
	} | null = null;

	async function checkWishedDomain(domain: string) {
		wishedDomain = { domain, status: 'pruefe' };
		const resp = await fetch('/api/checkout/domain-pruefen', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ domain })
		}).catch(() => null);
		const result = resp?.ok
			? ((await resp.json()) as { status: 'frei' | 'vergeben' | 'unbekannt' })
			: null;
		// Ignore answers for an older input
		if (wishedDomain?.domain !== domain) return;
		wishedDomain = { domain, status: result?.status ?? 'unbekannt' };
		if (wishedDomain.status === 'vergeben') {
			fieldErrors = { ...fieldErrors, gewuenschter_domainname: takenMessage(domain) };
		}
	}
	const takenMessage = (domain: string) =>
		t(
			'{domain} ist bereits vergeben. Bitte wählen Sie einen anderen Namen.',
			lang,
			du,
			ich
		).replace('{domain}', domain);

	/** Domain fields: clean the input as soon as the field is left (invalid → message at once) */
	function normalizeDomainField(key: string, event: Event) {
		if (!(DOMAIN_FIELDS as readonly string[]).includes(key)) return;
		const el = event.currentTarget as HTMLInputElement;
		const { [key]: _old, ...rest } = fieldErrors;
		if (!el.value.trim()) {
			fieldErrors = rest;
			if (key === 'gewuenschter_domainname') wishedDomain = null;
			return;
		}
		const domain = normalizeDomain(el.value);
		if (domain) {
			el.value = domain;
			fieldErrors = rest;
			if (key === 'gewuenschter_domainname') checkWishedDomain(domain);
		} else {
			if (key === 'gewuenschter_domainname') wishedDomain = null;
			fieldErrors = {
				...rest,
				[key]: t('Bitte gültigen Domainnamen eingeben, z. B. beispiel.ch', lang, du, ich)
			};
		}
	}

	function validateExtra(): boolean {
		const errors: Record<string, string> = {};
		for (const f of data.extraFields) {
			if (f.required) {
				const key = extraFieldKey(f);
				if (key) {
					const el = document.querySelector<HTMLInputElement>(`[name="${key}"]`);
					if (!el?.value.trim())
						errors[key] = f.invalid_feedback_text || t('Bitte ausfüllen', lang, du, ich);
				}
			}
		}
		fieldErrors = { ...fieldErrors, ...errors };
		return Object.keys(errors).length === 0;
	}

	function handleSubmit(e: SubmitEvent) {
		e.preventDefault();

		// Tab 1 → validate invoice fields only, then advance to Tab 2
		if (hasTabs && activeTab === 'rechnung') {
			if (!validateInvoice()) return;
			activeTab = 'weitere';
			return;
		}

		// Tab 2 or no tabs → validate everything
		const invoiceOk = validateInvoice();
		const extraOk = validateExtra();
		if (!invoiceOk) {
			activeTab = 'rechnung';
			return;
		}
		if (!extraOk) return;

		isSubmitting = true;

		const form = e.target as HTMLFormElement;
		const formData = new FormData(form);
		const checkoutData: { data: Record<string, string>; labels: Record<string, string> } = {
			data: {},
			labels: {}
		};

		// Invoice fields
		for (const f of invoiceFields) {
			if (f.type === 'tel') {
				const vorwahl = (formData.get('tel_vorwahl') as string) || '';
				const nummer = (formData.get(f.key) as string) || '';
				if (nummer.trim()) {
					checkoutData.data[f.key] = `${vorwahl} ${nummer}`.trim();
					checkoutData.labels[f.key] = f.label;
				}
			} else {
				const val = formData.get(f.key);
				if (typeof val === 'string' && val) {
					checkoutData.data[f.key] = val;
					checkoutData.labels[f.key] = f.label;
				}
			}
		}
		// Extra fields
		for (const f of data.extraFields) {
			const key = extraFieldKey(f);
			if (!key) continue;
			const val = formData.get(key);
			if (typeof val === 'string' && val) {
				checkoutData.data[key] = val;
				checkoutData.labels[key] = f.field_name ?? key;
			}
		}
		// Dienstleistung (hidden, needed by zusammenfassung)
		checkoutData.data['dienstleistung'] = data.dienstleistung;
		// Kommentare
		const kommentare = (formData.get('kommentare') as string | null)?.trim();
		if (kommentare) {
			checkoutData.data['kommentare'] = kommentare;
			checkoutData.labels['kommentare'] = t('Kommentare', lang, du, ich);
		}

		sessionStorage.setItem('checkoutData', JSON.stringify(checkoutData));
		const eventParam = data.eventCheckout ? '&event_checkout=true' : '';
		const noChromeParam =
			$page.url.searchParams.get('no_chrome') === 'true' ? '&no_chrome=true' : '';
		const returnUrl = $page.url.searchParams.get('return_url');
		const returnUrlParam = returnUrl ? `&return_url=${encodeURIComponent(returnUrl)}` : '';
		const cartParam = data.warenkorb ? `&warenkorb=${encodeURIComponent(data.warenkorb)}` : '';
		goto(
			`/beauftragung/zusammenfassung?service=${encodeURIComponent(data.dienstleistung)}${cartParam}${eventParam}${noChromeParam}${returnUrlParam}`
		);
	}

	// --- Step 1: e-mail → code (known customers) → form prefilled (src/lib/server/checkoutCode.ts)
	// Direct purchase from a package page (?dienstleistung=<page>, «Jetzt Auftrag vergeben»):
	// most likely a new customer → straight to the form (cart and event checkouts ask first)
	const directPackage = !!data.dienstleistung && !data.warenkorb && !data.eventCheckout;
	let step: 'email' | 'code' | 'form' = directPackage ? 'form' : 'email';
	let emailInput = '';
	let codeInput = '';
	let stepError = '';
	let stepBusy = false;
	/** Values for the form (stored data after a correct code, else only the e-mail) */
	let prefill: Record<string, string> = {};
	/** Form filled with stored data (correct code) → hint to check them */
	let prefilledFromCode = false;

	async function requestCode() {
		stepError = '';
		if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailInput.trim())) {
			stepError = t('Bitte gültige E-Mail-Adresse eingeben', lang, du, ich);
			return;
		}
		stepBusy = true;
		const resp = await fetch('/api/checkout/kunde-code', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ email: emailInput.trim() })
		}).catch(() => null);
		stepBusy = false;
		// Too many requests: no code comes, but «Ohne Code weiter» still leads to the order
		if (resp?.status === 429) {
			stepError = t('Zu viele Anfragen. Bitte später erneut versuchen.', lang, du, ich);
		}
		step = 'code';
	}

	async function useCode() {
		stepError = '';
		stepBusy = true;
		const resp = await fetch('/api/checkout/kunde-daten', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ email: emailInput.trim(), code: codeInput })
		}).catch(() => null);
		stepBusy = false;
		const result = resp?.ok ? ((await resp.json()) as { data?: Record<string, string> }) : null;
		if (!result?.data) {
			stepError = t('Der Code ist falsch oder abgelaufen.', lang, du, ich);
			return;
		}
		prefill = result.data;
		prefilledFromCode = true;
		step = 'form';
	}

	function skipCode() {
		prefill = { email: emailInput.trim() };
		prefilledFromCode = false;
		step = 'form';
	}

	// Stored phone «+41 79 …» → prefix (select) + number
	$: telPrefix = vorwahlen.find((v) => prefill.tel?.startsWith(`${v.code} `))?.code ?? '';
	$: telNumber = telPrefix
		? (prefill.tel ?? '').slice(telPrefix.length).trim()
		: (prefill.tel ?? '');

	$: lang = $page.data.lang || 'de-ch';
	// Settings «Anrede» / «Absender in Standardtexten» (layout data) → Du / Ich forms of t()
	$: du = !!$page.data.addressDu;
	$: ich = !!$page.data.senderIch;
</script>

<svelte:head>
	<title>{data.pageTitle || t('Beauftragung', lang, du, ich)}</title>
</svelte:head>

<Bounded as="section" class="bg-page-bg text-page">
	<Heading tag="h1">{data.pageTitle || t('Beauftragung', lang, du, ich)}</Heading>

	{#if step === 'email'}
		<!-- Step 1: e-mail only -->
		<form
			on:submit|preventDefault={requestCode}
			novalidate
			class="mx-auto mt-8 max-w-md space-y-4 text-center"
		>
			<p class="m-0">
				{t(
					'Geben Sie zuerst Ihre E-Mail-Adresse ein. Sind Sie schon Kunde, können Sie Ihre gespeicherten Angaben übernehmen.',
					lang,
					du,
					ich
				)}
			</p>
			<div>
				<label class="block text-base font-bold" for="checkout-email"
					>{t('E-Mail', lang, du, ich)} *</label
				>
				<input
					id="checkout-email"
					type="email"
					autocomplete="email"
					required
					bind:value={emailInput}
					class="mt-1 p-2 block w-full rounded-none border-b focus:border-b-2 focus:outline-none focus:ring-0 bg-page-bg text-page border-page text-[18px] sm:leading-5"
				/>
			</div>
			{#if stepError}<p class="text-red-600 text-sm">{stepError}</p>{/if}
			<button
				type="submit"
				disabled={stepBusy}
				class="btn-page button-prismic-link inline-block px-6 py-3 font-semibold rounded-full border transition duration-200 ease-in-out"
			>
				{stepBusy ? t('Bitte warten…', lang, du, ich) : t('Weiter', lang, du, ich)}
			</button>
			<!-- New customers skip the e-mail / code steps -->
			<div>
				<button type="button" class="underline" on:click={skipCode}>
					{t('Ich bin Neukunde', lang, du, ich)}
				</button>
			</div>
		</form>
	{:else if step === 'code'}
		<!-- Step 2: neutral — never reveals whether the address is known -->
		<form
			on:submit|preventDefault={useCode}
			novalidate
			class="mx-auto mt-8 max-w-md space-y-4 text-center"
		>
			<p class="m-0">
				{t(
					'Falls wir Sie bereits kennen, haben wir Ihnen einen Code an {email} geschickt. Mit dem Code übernehmen Sie Ihre gespeicherten Angaben.',
					lang,
					du,
					ich
				).replace('{email}', emailInput.trim())}
			</p>
			<div>
				<label class="block text-base font-bold" for="checkout-code"
					>{t('Code', lang, du, ich)}</label
				>
				<input
					id="checkout-code"
					type="text"
					inputmode="numeric"
					autocomplete="one-time-code"
					maxlength="6"
					bind:value={codeInput}
					class="mt-1 p-2 block w-full rounded-none border-b focus:border-b-2 focus:outline-none focus:ring-0 bg-page-bg text-page border-page text-[18px] tracking-widest sm:leading-5"
				/>
			</div>
			{#if stepError}<p class="text-red-600 text-sm">{stepError}</p>{/if}
			<div class="flex flex-wrap items-center justify-center gap-4">
				<button
					type="submit"
					disabled={stepBusy || codeInput.replace(/\s/g, '').length !== 6}
					class="btn-page button-prismic-link inline-block px-6 py-3 font-semibold rounded-full border transition duration-200 ease-in-out"
				>
					{stepBusy ? t('Bitte warten…', lang, du, ich) : t('Angaben übernehmen', lang, du, ich)}
				</button>
				<button type="button" class="underline" on:click={skipCode}>
					{t('Ohne Code weiter', lang, du, ich)}
				</button>
			</div>
			<button
				type="button"
				class="text-muted text-sm underline"
				on:click={() => {
					step = 'email';
					codeInput = '';
					stepError = '';
				}}
			>
				{t('Andere E-Mail-Adresse', lang, du, ich)}
			</button>
		</form>
	{:else}
		{#if prefilledFromCode}
			<p role="note" class="panel-tinted mt-8 mb-0 rounded-lg border-l-4 p-4">
				{t(
					'Ihre gespeicherten Angaben wurden übernommen. Bitte prüfen Sie die Daten auf Gültigkeit und korrigieren Sie sie, wenn nötig.',
					lang,
					du,
					ich
				)}
			</p>
		{/if}
		<form on:submit={handleSubmit} novalidate class="mt-8 space-y-6">
			<!-- Tab navigation (only when extra fields exist) -->
			{#if hasTabs}
				<div class="scope-border-strong flex border-b">
					<button
						type="button"
						on:click={() => (activeTab = 'rechnung')}
						class="px-4 py-2 text-sm font-semibold border-b-2 transition-colors {activeTab ===
						'rechnung'
							? 'border-page'
							: 'border-transparent text-muted'}"
					>
						{t('Rechnungsadresse', lang, du, ich)}{hasInvoiceErrors ? ' ●' : ''}
					</button>
					<button
						type="button"
						on:click={() => (activeTab = 'weitere')}
						class="px-4 py-2 text-sm font-semibold border-b-2 transition-colors {activeTab ===
						'weitere'
							? 'border-page'
							: 'border-transparent text-muted'}"
					>
						{t('Weitere Angaben', lang, du, ich)}{hasExtraErrors ? ' ●' : ''}
					</button>
				</div>
			{/if}

			<!-- Rechnungsadresse -->
			<fieldset class:hidden={hasTabs && activeTab !== 'rechnung'}>
				<div class="grid grid-cols-1 sm:grid-cols-2 gap-x-8">
					{#each invoiceFields as f}
						<div class="mb-4 {f.span === 2 ? 'sm:col-span-2' : ''}">
							<label class="block text-base font-bold" for={f.key}>
								{t(f.label, lang, du, ich)}{f.required ? ' *' : ''}
							</label>
							{#if f.type === 'tel'}
								<div class="flex mt-1">
									<select
										name="tel_vorwahl"
										value={telPrefix || vorwahlen[0].code}
										class="p-2 rounded-none border-b focus:border-b-2 focus:outline-none focus:ring-0 shrink-0 bg-page-bg text-page border-page text-[18px] w-[110px]"
									>
										{#each vorwahlen as v}
											{#if v.code === '—'}<option disabled>──────────</option>{:else}<option
													value={v.code}>{v.label}</option
												>{/if}
										{/each}
									</select>
									<input
										id={f.key}
										name={f.key}
										type="tel"
										value={telNumber}
										required={f.required}
										inputmode="numeric"
										pattern="[0-9\s\-\+\(\)]*"
										class="p-2 block w-full rounded-none border-b focus:border-b-2 focus:outline-none focus:ring-0 bg-page-bg text-page border-page text-[18px] sm:leading-5"
									/>
								</div>
							{:else if f.type === 'select'}
								<select
									id={f.key}
									name={f.key}
									value={prefill[f.key] ?? ''}
									class="mt-1 p-2 block w-full rounded-none border-b focus:border-b-2 focus:outline-none focus:ring-0 bg-page-bg text-page border-page text-[18px] sm:leading-5"
								>
									<option value="">{t('Bitte wählen', lang, du, ich)}</option>
									{#each laender as l}
										{#if l === '—'}<option disabled>──────────</option>{:else}<option value={l}
												>{l}</option
											>{/if}
									{/each}
								</select>
							{:else}
								<input
									id={f.key}
									name={f.key}
									type={f.type}
									value={prefill[f.key] ?? ''}
									on:blur={(e) => normalizeDomainField(f.key, e)}
									required={f.required}
									class="mt-1 p-2 block w-full rounded-none border-b focus:border-b-2 focus:outline-none focus:ring-0 bg-page-bg text-page border-page text-[18px] sm:leading-5"
								/>
							{/if}
							{#if fieldErrors[f.key]}
								<p class="text-red-500 text-xs mt-1">{fieldErrors[f.key]}</p>
							{:else if f.key === 'gewuenschter_domainname' && wishedDomain}
								<p class="text-muted text-xs mt-1">
									{wishedDomain.status === 'pruefe'
										? t('Verfügbarkeit wird geprüft …', lang, du, ich)
										: wishedDomain.status === 'frei'
											? `✓ ${t('{domain} ist noch frei.', lang, du, ich).replace('{domain}', wishedDomain.domain)}`
											: t(
													'Die Verfügbarkeit von {domain} konnte nicht geprüft werden.',
													lang,
													du,
													ich
												).replace('{domain}', wishedDomain.domain)}
								</p>
							{/if}
						</div>
					{/each}
				</div>
			</fieldset>

			<!-- Weitere Angaben (extra fields from Settings) -->
			{#if hasTabs}
				<fieldset class:hidden={activeTab !== 'weitere'}>
					<div class="grid grid-cols-1 sm:grid-cols-2 gap-x-8">
						{#each data.extraFields as field}
							{@const key = extraFieldKey(field)}
							{@const span = extraFieldSpan(field)}
							{#if key}
								<div class={span === 2 ? 'col-span-2' : ''}>
									<InputField {field} />
									{#if fieldErrors[key]}
										<p class="text-red-500 text-xs mt-1">{fieldErrors[key]}</p>
									{/if}
								</div>
							{/if}
						{/each}
					</div>
				</fieldset>
			{/if}

			<!-- Kommentare (immer sichtbar) -->
			{#if !data.eventCheckout || data.showCommentField}
				<div>
					<label class="block text-base font-bold mb-1" for="kommentare">
						{t('Kommentare', lang, du, ich)}
					</label>
					<textarea
						id="kommentare"
						name="kommentare"
						rows="4"
						class="mt-1 p-2 block w-full rounded-none border-b focus:border-b-2 focus:outline-none focus:ring-0 resize-none bg-page-bg text-page border-page text-[18px]"
					></textarea>
				</div>
			{/if}

			<p class="text-xs text-muted">* {t('Pflichtfelder', lang, du, ich)}</p>

			<button
				type="submit"
				disabled={isSubmitting}
				class="btn-page button-prismic-link inline-block px-6 py-3 font-semibold rounded-full border transition duration-200 ease-in-out"
			>
				{isSubmitting
					? t('Bitte warten…', lang, du, ich)
					: hasTabs && activeTab === 'rechnung'
						? t('Weiter', lang, du, ich)
						: t('Weiter zur Übersicht', lang, du, ich)}
			</button>
		</form>
	{/if}
</Bounded>
