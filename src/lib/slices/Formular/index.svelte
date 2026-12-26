<script lang="ts">
	import type { FormSlice, FormSliceDefaultPrimaryFormFieldsItem } from '../../../prismicio-types';
	import PrismicRichText from '$lib/components/PrismicRichText.svelte';
	import Heading from '$lib/components/Heading.svelte';
	import Bounded from '$lib/components/Bounded.svelte';
	import InputField from '$lib/components/InputField.svelte';
	import Checkbox from '$lib/components/Checkbox.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import Button from '$lib/components/Button.svelte';
	import NewsletterSignup from '$lib/components/NewsletterSignup.svelte';
	import StundenErfassung from '$lib/components/StundenErfassung.svelte';
	import AssistenzAntrag from '$lib/components/AssistenzAntrag.svelte';
	import DiscountCodeInput from '$lib/components/DiscountCodeInput.svelte';
	import { mapAnimation } from '$lib/utils/animationMapper';
	import { goto } from '$app/navigation';
	import { page } from '$app/stores';
	import { onMount } from 'svelte';
	import { t } from '$lib/i18n/t';
	import { _ } from '$lib/stores/i18n';
	import { getLegalHref } from '$lib/utils/legalHref';
	import { formatDateWithWeekday } from '$lib/utils/formatDate';
	export let slice: FormSlice;
	export let index: number = 0;
	export let slices: any[] = [];

	$: lang = $page.data.lang || 'de-ch';

	// kauf variation: config-only slice used in Settings/E-Commerce, never rendered on a page
	$: isKauf = (slice.variation as string) === 'kauf';
	$: isEinChecken = (slice.variation as string) === 'einChecken';
	$: isAusChecken = (slice.variation as string) === 'ausChecken';
	$: isNewsletterSignup = (slice.variation as string) === 'newsletterSignup';
	$: isStunden = (slice.variation as string) === 'stunden';
	$: isAssistenzAntrag = (slice.variation as string) === 'assistenzAntrag';
	$: stundenPrimary = slice.primary as any;
	// Feature-gated variation → not part of the generated Prismic types
	$: newsletterPrimary = slice.primary as any;
	$: checkPrimary = slice.primary as any;
	$: submitBtnStyle = (slice.primary as any)?.button_style?.uid || undefined;

	// Check-in / Check-out state
	let buchungsref = '';
	let checkedItems: Set<number> = new Set();
	let checkSubmitting = false;
	let checkSuccess = false;
	let checkError = '';
	let checkStep = 1; // 1 = Ref eingeben, 2 = Checkliste
	let checkKommentar = '';

	function onBuchungsrefInput(e: Event) {
		buchungsref = (e.target as HTMLInputElement).value;
	}

	function checklistItemText(item: unknown): string {
		return ((item as Record<string, unknown>)?.checklist_item as string) ?? '';
	}

	/** Too many wrong references (buchungsReferenz.ts) */
	function lockedText(data: { error: string; lockedMinutes: number }): string {
		return `${t(data.error, lang)} ${t('Erneut möglich in', lang)} ${data.lockedMinutes} ${t('Min.', lang)}`;
	}

	async function handleStep1() {
		checkError = '';
		checkSubmitting = true;
		try {
			const res = await fetch('/api/pruefe-buchungsref', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					referenz: buchungsref.trim(),
					typ: isEinChecken ? 'einChecken' : 'ausChecken'
				})
			});
			const data = await res.json();
			if (data.ok) {
				checkStep = 2;
			} else {
				const code = data.error;
				if (code === 'NOT_FOUND')
					checkError = checkPrimary.error_not_found || t('Buchungsreferenz nicht gefunden.', lang);
				else if (code === 'ALREADY_DONE')
					checkError =
						checkPrimary.error_already_done ||
						t(isEinChecken ? 'Bereits eingecheckt.' : 'Bereits ausgecheckt.', lang);
				else if (code === 'TOO_EARLY')
					checkError = t(isEinChecken ? 'Check-in ab' : 'Check-out ab', lang) + ' ' + data.von;
				else if (data.code === 'LOCKED') checkError = lockedText(data);
				else checkError = t('Ein Fehler ist aufgetreten.', lang);
			}
		} catch {
			checkError = t('Ein Fehler ist aufgetreten.', lang);
		}
		checkSubmitting = false;
	}

	async function handleStep2() {
		checkError = '';
		checkSubmitting = true;
		const endpoint = isEinChecken ? '/api/ressource-check-in' : '/api/ressource-check-out';
		const items = (slice.items as any[]).map((item, i) => {
			const text = item.checklist_item ?? '';
			return (checkedItems.has(i) ? '✓ ' : '✗ ') + text;
		});
		try {
			const res = await fetch(endpoint, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					referenz: buchungsref.trim(),
					items,
					kommentar: checkKommentar.trim() || undefined
				})
			});
			const data = await res.json();
			if (data.success) {
				checkSuccess = true;
				const redirectTo = (checkPrimary as any).redirect_url?.trim() || '/';
				setTimeout(() => goto(redirectTo), 4000);
			} else {
				const code = data.error;
				if (code === 'NOT_FOUND')
					checkError = checkPrimary.error_not_found || t('Buchungsreferenz nicht gefunden.', lang);
				else if (code === 'ALREADY_DONE')
					checkError =
						checkPrimary.error_already_done ||
						t(isEinChecken ? 'Bereits eingecheckt.' : 'Bereits ausgecheckt.', lang);
				else if (data.code === 'LOCKED') checkError = lockedText(data);
				else checkError = t('Ein Fehler ist aufgetreten.', lang);
			}
		} catch {
			checkError = t('Ein Fehler ist aufgetreten.', lang);
		}
		checkSubmitting = false;
	}
	$: isDefaultZweiSpalten =
		((slice.variation as string) === 'default' || (slice.variation as string) === 'mitTermin') &&
		(slice.primary as any)?.zwei_spalten === true;

	// Animation aus CMS-Feldern mappen
	$: anim = mapAnimation(
		slice.primary?.animate,
		slice.primary?.anim_direction,
		slice.primary?.anim_delay,
		slice.primary?.anim_duration
	);
	$: yPaddingSize = (slice.primary as any)?.y_padding as string | undefined;
	// «Innerer Abstand oben / unten gleich»: Bounded ignores the SliceShell context once the slice
	// passes yPaddingSize itself → pass it as well (otherwise «Ja» had no effect)
	$: yPaddingSame = ((slice.primary as any)?.y_padding_same as boolean | undefined) ?? false;
	$: marginTopSize = (slice.primary as any)?.margin_top as string | undefined;

	// CMS-Name hat Vorrang; Fallback: per-Seite-Zählung (form_1, form_2 ...)
	const formIndex = slices.slice(0, index + 1).filter((s) => s.slice_type === 'form').length;
	// «Formularname» → name in Netlify Forms (letters, digits, - and _), empty = form_<n>
	const formName =
		String((slice.primary as any)?.form_name ?? '')
			.trim()
			.toLowerCase()
			.replace(/ä/g, 'ae')
			.replace(/ö/g, 'oe')
			.replace(/ü/g, 'ue')
			.replace(/ß/g, 'ss')
			.normalize('NFD')
			.replace(/[̀-ͯ]/g, '')
			.replace(/[^a-z0-9_-]+/g, '-')
			.replace(/^-+|-+$/g, '') || `form_${formIndex}`;
	const cmsFormFields = (slice.primary?.form_fields ??
		[]) as FormSliceDefaultPrimaryFormFieldsItem[];
	// Variation «Mit Termin»: appointment field is built in (first position) unless the editor added one
	const needsTerminField =
		(slice.variation as string) === 'mitTermin' &&
		!cmsFormFields.some((f) => (f as any)?.field_type === 'Termin');
	$: formFields = needsTerminField
		? [
				{
					field_name: t('Termin', lang),
					field_type: 'Termin',
					required: true,
					invalid_feedback_text: null,
					options: null,
					placeholder: null
				} as unknown as FormSliceDefaultPrimaryFormFieldsItem,
				...cmsFormFields
			]
		: cmsFormFields;

	// With an appointment picker: appointment section on top, personal details below (separated)
	$: terminFields = formFields.filter((f) => (f as any)?.field_type === 'Termin');
	$: detailFields = formFields.filter((f) => (f as any)?.field_type !== 'Termin');
	$: fieldGroups = terminFields.length ? [terminFields, detailFields] : [formFields];

	// Two-column layout: message and appointment picker take the full row
	function spansFullRow(field: FormSliceDefaultPrimaryFormFieldsItem): boolean {
		const type = (field as any).field_type as string | null;
		return type === 'Textbereich' || type === 'Termin';
	}

	// Checkout-Modus: Wenn gesetzt → "Weiter" statt Netlify-Submit
	$: checkoutUrl =
		((slice.primary as any)?.checkout_url as string | null | undefined)?.trim() || null;
	$: mobileVollbreite = (slice.primary as any)?.mobile_full_width ?? false;

	// Technischer Schlüssel: E-Mail-Typ → immer "email", Textbereich → immer "message",
	// sonst normalisierter field_name (lowercase, nur a-z0-9) → konsistent über alle Sprachen
	const typeKeys: Record<string, string> = {
		'E-Mail': 'email',
		Textbereich: 'message',
		Land: 'land',
		Termin: 'termin'
	};

	function effectiveKey(field: FormSliceDefaultPrimaryFormFieldsItem): string {
		return (
			typeKeys[field.field_type ?? ''] ||
			(field.field_name ?? '').toLowerCase().replace(/[^a-z0-9]/g, '') ||
			''
		);
	}

	// Fehlerstatus für jedes Feld
	let fieldErrors: Record<string, string> = {};
	const formSubmittetTitle = slice.primary?.submitted_title;
	const formSubmittetText = slice.primary?.submitted_text;

	// Zustand für das modale Fenster
	let showModal = false;

	// Fehlerausgabe für Link-Blocker
	let linkError: string | null = null;

	// Loading-State für den Submit-Button
	let submitting = false;

	// Termin-Feld: nach Submit neu laden (gebuchter Termin verschwindet aus Liste)
	let termineRefreshKey = 0;

	function validateField(field: FormSliceDefaultPrimaryFormFieldsItem, value: unknown): string {
		if (!field || !effectiveKey(field)) return '';
		const val = String(value ?? '').trim();
		if (field.required && !val) {
			return field.invalid_feedback_text || t('Bitte Feld ausfüllen', lang);
		}
		// E-Mail-Validierung
		if (field.field_type === 'E-Mail' && val) {
			// sehr einfache Prüfung, wie in isEmail
			if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
				return t('Bitte eine gültige E-Mail-Adresse eingeben', lang);
			}
		}
		return '';
	}

	function onFieldBlur(event: Event, field: FormSliceDefaultPrimaryFormFieldsItem) {
		const value = (event.target as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement)
			.value;
		const error = validateField(field, value);
		fieldErrors = { ...fieldErrors, [effectiveKey(field)]: error };
	}

	// --- Link-Detection (Client) ---
	function containsLink(raw: unknown): boolean {
		if (raw == null) return false;
		const v = String(raw);

		// Normalisierung gegen Obfuskation
		const normalized = v
			.replace(/\(dot\)/gi, '.')
			.replace(/\s*:\s*\/\s*\//g, '://') // auseinandergezogene Protokolle
			.replace(/\s+/g, ' ') // Mehrfachspaces
			.trim();

		// Email erlauben (z. B. someone@example.com)
		if (isEmail(normalized)) return false;

		const tests = [
			/\bhttps?:\/\/\S+/i, // http/https
			/\bwww\.\S+/i, // www.
			/\b[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.[a-z]{2,}(?:\/\S*)?/i, // domain.tld[/...]
			/\[[^\]]+]\(\s*https?:\/\/[^)]+\)/i, // Markdown-Link
			/<a\s+[^>]*href\s*=\s*["']?\s*https?:\/\//i // HTML-Link
		];

		return tests.some((rx) => rx.test(normalized));
	}

	function isEmail(v: string): boolean {
		// einfache Email-Prüfung (bewusst tolerant)
		return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
	}

	function validateNoLinks(fd: FormData) {
		// Wenn du bestimmte Felder erlauben willst (z. B. "website"), hier whitelisten.
		// Beispiel: const whitelist = new Set(['website']);
		// und in der Schleife: if (whitelist.has(name)) continue;

		const offenders: string[] = [];
		for (const [name, value] of fd.entries()) {
			// Netlify/Hidden/Honeypot ignorieren
			if (name === 'form-name' || name === 'bot-field') continue;

			// File-Uploads ignorieren (hier blocken wir nur Textlinks)
			if (value instanceof File) continue;

			// reine Emails erlauben
			if (isEmail(String(value))) continue;

			// Link vorhanden?
			if (containsLink(value)) {
				offenders.push(name);
			}
		}
		return offenders;
	}

	// ── Appointment: step 2 = summary + AGB confirmation ─────────────────────────
	type ReviewSlot = {
		titel: string;
		datum: string;
		uhrzeit: string;
		endzeit?: string;
		sessionLaenge: number | null;
		/** Offer «Preis» (CHF) */
		preis?: number;
		/** Offer «Einwilligung zur Aufzeichnung abfragen» */
		recordingConsent?: boolean;
	};
	let reviewing = false;
	// «Rabatt-Code» (shared input); the booking server checks it again and sets the price
	let discountCode = '';
	let discountPercent = 0;
	$: reviewPrice = reviewSlot?.preis ?? null;
	$: discountedReviewPrice =
		reviewPrice !== null && discountPercent > 0
			? Math.round(reviewPrice * (1 - discountPercent / 100) * 100) / 100
			: reviewPrice;
	const fmtChf = (n: number) => `CHF ${n.toFixed(2)}`;
	let reviewFormData: FormData | null = null;
	let reviewTerminId = '';
	let reviewSlot: ReviewSlot | null = null;
	let reviewRows: { label: string; value: string }[] = [];
	let agbAccepted = false;
	/** Additional checkbox in the summary (settings › Terminbuchung), only when the field is filled */
	$: extraConfirmText = String(
		($page.data.settings?.data as Record<string, unknown> | undefined)?.booking_confirmation_text ??
			''
	).trim();
	let extraAccepted = false;
	// Consent to recording: voluntary, never required for the booking
	let recordingAccepted = false;
	$: confirmationsOk = agbAccepted && (!extraConfirmText || extraAccepted);
	$: agbHref = getLegalHref(lang, $page.data.mainLang, 'agb', 'terms-and-conditions');
	$: privacyHref = getLegalHref(
		lang,
		$page.data.mainLang,
		'datenschutzerklaerung',
		'privacy-policy'
	);

	async function openReview(formData: FormData, terminId: string) {
		// Appointment details from the list of free slots (cached on the server)
		reviewSlot = null;
		try {
			const r = await fetch('/api/termine');
			const list = r.ok ? await r.json() : [];
			reviewSlot = Array.isArray(list) ? (list.find((x: any) => x.id === terminId) ?? null) : null;
		} catch {
			// summary without appointment details
		}
		reviewRows = formFields
			.filter((f) => f && effectiveKey(f) && (f as any).field_type !== 'Termin')
			.map((f) => ({
				label: f.field_name ?? effectiveKey(f),
				value: String(formData.get(effectiveKey(f)) ?? '').trim()
			}))
			.filter((row) => row.value);
		reviewFormData = formData;
		reviewTerminId = terminId;
		agbAccepted = false;
		extraAccepted = false;
		recordingAccepted = false;
		discountCode = '';
		discountPercent = 0;
		reviewing = true;
		scrollToForm();
	}

	function closeReview() {
		reviewing = false;
		linkError = null;
		scrollToForm();
	}

	let formWrapper: HTMLElement;
	let reviewSection: HTMLElement;
	/** Step change: to the top of the summary, back to the top of the form */
	function scrollToForm() {
		setTimeout(
			() =>
				(reviewing ? reviewSection : formWrapper)?.scrollIntoView({
					behavior: 'smooth',
					block: 'start'
				}),
			0
		);
	}

	async function confirmBooking() {
		if (!reviewFormData || !confirmationsOk || submitting) return;
		submitting = true;
		try {
			await bookAppointment(reviewFormData, reviewTerminId);
		} finally {
			submitting = false;
		}
	}

	const fmtReviewDate = (slot: ReviewSlot) =>
		[
			formatDateWithWeekday(slot.datum, null, lang === 'de-ch' ? 'de-CH' : lang, 'long'),
			slot.uhrzeit ? `${slot.uhrzeit}${slot.endzeit ? `–${slot.endzeit}` : ''} ${$_('Uhr')}` : ''
		]
			.filter(Boolean)
			.join(', ');

	/** Books the slot (/api/buche-termin) and opens the confirmation page */
	async function bookAppointment(formData: FormData, terminId: string) {
		const emailField = formFields.find((f) => (f as any).field_type === 'E-Mail');
		const nameField2 = formFields.find((f) => /^name$/i.test(effectiveKey(f)));
		const zeitzoneField = formFields.find((f) => (f as any).field_type === 'Zeitzone');
		const customerTimezone = zeitzoneField
			? (formData.get('zeitzone') as string) || undefined
			: undefined;
		try {
			const extraFields: Record<string, string> = {};
			const extraLabels: Record<string, string> = {};
			for (const field of formFields) {
				const key = effectiveKey(field);
				if (!key || ['termin', 'email'].includes(key)) continue;
				if (/^name$/i.test(key)) continue;
				const value = formData.get(key);
				if (typeof value === 'string') {
					extraFields[key] = value;
					extraLabels[key] = field.field_name ?? key;
				}
			}
			const resp = await fetch('/api/buche-termin', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					terminId,
					agbAccepted: true,
					extraConfirmation: extraConfirmText || undefined,
					recordingConsent: reviewSlot?.recordingConsent ? recordingAccepted : undefined,
					discountCode: reviewSlot?.preis && discountCode ? discountCode : undefined,
					name: nameField2 ? String(formData.get(effectiveKey(nameField2)) ?? '') : undefined,
					email: emailField ? String(formData.get('email') ?? '') : undefined,
					customerTimezone,
					fields: extraFields,
					fieldLabels: extraLabels
				})
			});
			if (resp.status === 409) {
				const data = await resp.json();
				linkError = data.error ?? t('Dieser Termin ist leider nicht mehr verfügbar.', lang);
				return;
			}
			if (resp.status === 400 || resp.status === 429) {
				// e.g. discount code expired in the meantime, too many requests
				const data = await resp.json().catch(() => ({}));
				linkError = data.error
					? $_(data.error)
					: t('Buchung fehlgeschlagen. Bitte versuchen Sie es erneut.', lang);
				return;
			}
			if (!resp.ok) {
				linkError = t('Buchung fehlgeschlagen. Bitte versuchen Sie es erneut.', lang);
				return;
			}
			// Buchung erfolgreich → auf Success-Page weiterleiten
			const result = await resp.json();
			const params = new URLSearchParams({
				titel: result.titel ?? '',
				datum: result.datum ?? '',
				uhrzeit: result.uhrzeit ?? '',
				endzeit: result.endzeit ?? '',
				dauer: String(result.dauer ?? ''),
				name: result.name ?? '',
				email: result.email ?? '',
				storno: result.storno ?? '',
				ics: result.ics ?? '',
				ort: result.ort ?? '',
				karte: result.karte ?? '',
				meeting: result.meeting ?? '',
				returnTo: window.location.pathname + window.location.search
			});
			goto(`/termin-gebucht?${params.toString()}`);
			return;
		} catch {
			linkError = t('Buchung fehlgeschlagen. Bitte versuchen Sie es erneut.', lang);
			return;
		}
	}

	async function handleSubmit(event: Event) {
		event.preventDefault();

		if (submitting) return;
		submitting = true;

		try {
			const form = event.target as HTMLFormElement;
			const formData = new FormData(form);

			// Feld-Validierung (Pflicht & Typ)
			let errors: Record<string, string> = {};
			for (const field of formFields) {
				const value = formData.get(effectiveKey(field));
				const error = validateField(field, value);
				if (error) {
					errors[effectiveKey(field)] = error;
				}
			}
			fieldErrors = errors;
			if (Object.keys(errors).length > 0) {
				return;
			}

			// Clientseitige Link-Prüfung
			const offenders = validateNoLinks(formData);
			if (offenders.length > 0) {
				// Feldnamen schön darstellen (kommagetrennt)
				const list = offenders.map((n) => `„${n}”`).join(', ');
				linkError = `${t('Links sind im Kontaktformular nicht erlaubt. Bitte entfernen Sie Links aus:', lang)} ${list}.`;
				return;
			}
			linkError = null;

			// Appointment booking: first a summary with AGB confirmation (step 2), then book
			const terminField = formFields.find((f) => (f as any).field_type === 'Termin');
			if (terminField) {
				const terminId = formData.get('termin') as string;
				if (terminId) {
					await openReview(formData, terminId);
					return;
				}
			}

			// Checkout-Modus: Daten in sessionStorage speichern und zur Zusammenfassung navigieren
			if (checkoutUrl) {
				const data: Record<string, string> = {};
				const labels: Record<string, string> = {};
				for (const [key, value] of formData.entries()) {
					if (typeof value === 'string') data[key] = value;
				}
				for (const field of formFields) {
					const key = effectiveKey(field);
					if (key) labels[key] = field.field_name ?? key;
				}
				sessionStorage.setItem('checkoutData', JSON.stringify({ data, labels }));
				const serviceUid = data['dienstleistung'] ?? '';
				const target = serviceUid
					? `${checkoutUrl}?service=${encodeURIComponent(serviceUid)}`
					: checkoutUrl;
				goto(target);
				return;
			}

			// Netlify "subject"-Feld = Wert des Name-Feldes → wird als Titel/Betreff angezeigt
			const nameField = formFields.find((f) => /^name$/i.test(effectiveKey(f)));
			if (nameField) {
				const nameVal = formData.get(effectiveKey(nameField));
				if (nameVal) formData.set('subject', String(nameVal));
			}

			try {
				// Explizit alle Entries iterieren – vermeidet Probleme mit FormData as any Cast
				const params = new URLSearchParams();
				for (const [key, value] of formData.entries()) {
					if (typeof value === 'string') {
						if (key === 'dienstleistung' && value === '') continue;
						params.append(key, value);
					}
				}

				// Im Dev-Modus → lokaler Mock-Endpunkt
				// In Production → Netlify CDN fängt den POST ab (form-name im Body)
				const endpoint = import.meta.env.DEV ? '/api/form' : '/';
				const response = await fetch(endpoint, {
					method: 'POST',
					headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
					body: params.toString()
				});

				if (response.ok) {
					showModal = true;
					form.reset();
					fieldErrors = {};
					termineRefreshKey++;
				} else {
					console.error('Fehler beim Senden des Formulars:', response);
					alert(t('Senden fehlgeschlagen. Bitte versuchen Sie es erneut.', lang));
				}
			} catch (error) {
				console.error('Netzwerkfehler oder anderer Fehler:', error);
				alert(t('Ein Fehler ist aufgetreten. Bitte versuchen Sie es erneut.', lang));
			}
		} finally {
			submitting = false;
		}
	}

	// URL-Parameter → wird als verstecktes Feld mitgesendet (z.B. ?dienst=DienstleistungA)
	let urlParams: Record<string, string> = {};

	onMount(() => {
		const search = new URLSearchParams(window.location.search);
		search.forEach((value, key) => {
			urlParams = { ...urlParams, [key]: value };
		});
	});

	// Optional: Live-Validierung beim Tippen (löscht die Fehlermeldung, sobald keine Links mehr da sind)
	function onFormInput(e: Event) {
		if (linkError) {
			const form = e.currentTarget as HTMLFormElement;
			const fd = new FormData(form);
			const offenders = validateNoLinks(fd);
			linkError = offenders.length ? linkError : null;
		}
	}
</script>

<Bounded
	as="section"
	{yPaddingSize}
	{yPaddingSame}
	{marginTopSize}
	data-slice-type={slice.slice_type}
	data-slice-variation={slice.variation}
	animate={anim.animate}
	animationOptions={anim.options}
	class="bg-page-bg text-page {mobileVollbreite ? 'overflow-x-clip' : ''}"
>
	<!-- kauf variation: only provides config data via Settings, renders nothing -->
	{#if isKauf}
		<!-- intentionally empty -->
	{:else if isEinChecken || isAusChecken}
		<div class="bg-page-bg" style:background-color={checkPrimary.bg_color || undefined}>
			{#if checkSuccess}
				{#if checkPrimary.success_text?.length}
					<PrismicRichText field={checkPrimary.success_text} />
				{:else}
					<p class="[color:#065f46] font-semibold">
						{isEinChecken
							? t('Erfolgreich eingecheckt.', lang)
							: t('Erfolgreich ausgecheckt.', lang)}
					</p>
				{/if}
			{:else}
				{#if checkPrimary.heading}<h2>{checkPrimary.heading}</h2>{/if}
				{#if checkPrimary.intro_text?.length}<PrismicRichText
						field={checkPrimary.intro_text}
					/>{/if}

				{#if checkStep === 1}
					<!-- Schritt 1: Buchungsreferenz prüfen -->
					<form on:submit|preventDefault={handleStep1} class="flex flex-col gap-4 mt-4">
						<InputField
							field={{
								field_name: checkPrimary.buchungsref_label || t('Buchungsreferenz', lang),
								field_type: 'Textfeld',
								required: true
							}}
							bind:value={buchungsref}
							on:input={onBuchungsrefInput}
						/>
						{#if checkError}
							<p class="text-red-600 text-sm">{checkError}</p>
						{/if}
						<button
							type="submit"
							disabled={checkSubmitting}
							class="self-start px-5 py-2 rounded text-sm font-semibold transition-opacity disabled:opacity-40 bg-header-bg text-header"
						>
							{checkSubmitting ? '…' : t('Weiter', lang)}
						</button>
					</form>
				{:else}
					<!-- Schritt 2: Checkliste + Abschicken -->
					<form on:submit|preventDefault={handleStep2} class="flex flex-col gap-4 mt-4">
						{#if slice.items.length > 0}
							<ul class="flex flex-col gap-2">
								{#each slice.items as item, i}
									<li class="flex items-start gap-3">
										<Checkbox
											id="check-item-{i}"
											checked={checkedItems.has(i)}
											on:change={() => {
												if (checkedItems.has(i)) checkedItems.delete(i);
												else checkedItems.add(i);
												checkedItems = checkedItems;
											}}
										/>
										<label for="check-item-{i}" class="leading-snug cursor-pointer">
											{checklistItemText(item)}
										</label>
									</li>
								{/each}
							</ul>
						{/if}
						<InputField
							field={{
								field_name: t('Kommentar', lang),
								field_type: 'Textbereich',
								required: false
							}}
							bind:value={checkKommentar}
						/>
						{#if checkError}
							<p class="text-red-600 text-sm">{checkError}</p>
						{/if}
						<button
							type="submit"
							disabled={checkSubmitting}
							class="self-start px-5 py-2 rounded text-sm font-semibold transition-opacity disabled:opacity-40 bg-header-bg text-header"
						>
							{checkSubmitting ? '…' : checkPrimary.submit_label || t('Abschicken', lang)}
						</button>
					</form>
				{/if}
			{/if}
		</div>
	{:else if isStunden}
		<div
			class={mobileVollbreite
				? '-mx-[var(--page-gutter)] md:mx-0 px-[var(--page-gutter)] md:px-0'
				: ''}
		>
			<StundenErfassung primary={stundenPrimary} idPrefix="stunden-{index ?? 0}" />
		</div>
	{:else if isAssistenzAntrag}
		<div
			class={mobileVollbreite
				? '-mx-[var(--page-gutter)] md:mx-0 px-[var(--page-gutter)] md:px-0'
				: ''}
		>
			<AssistenzAntrag primary={stundenPrimary} idPrefix="assistenz-antrag-{index ?? 0}" />
		</div>
	{:else if isNewsletterSignup}
		<div
			class={mobileVollbreite
				? '-mx-[var(--page-gutter)] md:mx-0 px-[var(--page-gutter)] md:px-0'
				: ''}
		>
			<NewsletterSignup primary={newsletterPrimary} {lang} idPrefix="newsletter-{index ?? 0}" />
		</div>
	{:else}
		<!-- Standard: einspaltig -->
		<div
			class="grid grid-cols-1 items-center gap-8 {mobileVollbreite
				? '-mx-[var(--page-gutter)] md:mx-0 px-[var(--page-gutter)] md:px-0'
				: ''}"
		>
			<!-- Step 2 replaces the whole form (like a next page): title and intro hidden -->
			<div bind:this={formWrapper} class="scroll-mt-24" class:hidden={reviewing}>
				{#if slice.primary?.form_title}
					<Heading tag="h2" class="mt-0">{slice.primary?.form_title}</Heading>
				{/if}
				{#if slice.primary?.form_instructions}
					<PrismicRichText field={slice.primary?.form_instructions} />
				{/if}
			</div>
			<div>
				{#if reviewing}
					<!-- Step 2 of the appointment booking: summary + AGB confirmation -->
					<section
						bind:this={reviewSection}
						class="scroll-mt-24"
						aria-label={$_('Zusammenfassung')}
					>
						<Heading tag="h2" class="mt-0">{$_('Zusammenfassung')}</Heading>
						<dl
							class="panel-tinted m-0 grid grid-cols-1 gap-x-6 gap-y-2 rounded-md p-5 sm:grid-cols-[auto_1fr]"
						>
							{#if reviewSlot}
								<dt class="font-bold">{$_('Angebot')}</dt>
								<dd class="m-0">{reviewSlot.titel}</dd>
								<dt class="font-bold">{$_('Termin')}</dt>
								<dd class="m-0">{fmtReviewDate(reviewSlot)}</dd>
								{#if reviewSlot.sessionLaenge}
									<dt class="font-bold">{$_('Dauer')}</dt>
									<dd class="m-0">{reviewSlot.sessionLaenge} min</dd>
								{/if}
								{#if reviewPrice !== null && discountedReviewPrice !== null}
									<dt class="font-bold">{$_('Preis')}</dt>
									<dd class="m-0">
										{#if discountPercent > 0}
											<span class="text-muted line-through">{fmtChf(reviewPrice)}</span>
										{/if}
										{fmtChf(discountedReviewPrice)}
									</dd>
								{/if}
							{/if}
							{#each reviewRows as row}
								<dt class="font-bold">{row.label}</dt>
								<dd class="m-0 whitespace-pre-wrap break-words">{row.value}</dd>
							{/each}
						</dl>

						{#if reviewPrice !== null}
							<DiscountCodeInput bind:code={discountCode} bind:percent={discountPercent} />
						{/if}

						<label
							for="agb-accepted-{index ?? 0}"
							class="mt-6 flex cursor-pointer items-start gap-3"
						>
							<Checkbox id="agb-accepted-{index ?? 0}" bind:checked={agbAccepted} />
							<span>
								{$_('Ich habe die')}
								<a href={agbHref} target="_blank" rel="noopener" class="underline">{$_('AGB')}</a>
								{$_('und die')}
								<a href={privacyHref} target="_blank" rel="noopener" class="underline"
									>{$_('Datenschutz')}</a
								>
								{$_('gelesen und akzeptiere diese.')}
							</span>
						</label>

						{#if extraConfirmText}
							<label
								for="extra-accepted-{index ?? 0}"
								class="mt-3 flex cursor-pointer items-start gap-3"
							>
								<Checkbox id="extra-accepted-{index ?? 0}" bind:checked={extraAccepted} />
								<span>{extraConfirmText}</span>
							</label>
						{/if}

						{#if reviewSlot?.recordingConsent}
							<label
								for="recording-accepted-{index ?? 0}"
								class="mt-3 flex cursor-pointer items-start gap-3"
							>
								<Checkbox id="recording-accepted-{index ?? 0}" bind:checked={recordingAccepted} />
								<span>
									{$_('Ich bin einverstanden, dass das Gespräch aufgezeichnet wird.')}
									<span class="text-muted block text-sm">
										{$_(
											'Freiwillig: Ohne Einwilligung findet der Termin ohne Aufzeichnung statt. Die Einwilligung kann jederzeit widerrufen werden.'
										)}
									</span>
								</span>
							</label>
						{/if}

						{#if linkError}
							<p role="alert" class="mt-3 text-sm text-red-600">{linkError}</p>
						{/if}

						<div class="mt-8 flex flex-wrap justify-center gap-3 md:justify-end">
							<Button
								text={$_('Zurück')}
								variant="link"
								link={undefined}
								mb={false}
								on:click={closeReview}
							/>
							<Button
								text={submitting ? $_('Wird gesendet…') : $_('Kostenpflichtig buchen')}
								disabled={!confirmationsOk || submitting}
								link={undefined}
								mb={false}
								styleName={submitBtnStyle}
								on:click={confirmBooking}
							/>
						</div>
					</section>
				{/if}
				<form
					class="mt-16"
					class:hidden={reviewing}
					name={formName}
					method="POST"
					data-netlify="true"
					netlify-honeypot="bot-field"
					on:submit={handleSubmit}
					on:input={onFormInput}
					aria-describedby="form-error"
					novalidate
				>
					<input type="hidden" name="form-name" value={formName} />
					{#if urlParams.dienstleistung}
						<input type="hidden" name="dienstleistung" value={urlParams.dienstleistung} />
					{/if}
					<p class="hidden" aria-hidden="true"><input name="bot-field" /></p>
					{#each fieldGroups as group, groupIndex}
						<!-- Appointment form: 1st group = appointment, 2nd = personal details (separated) -->
						<fieldset
							class="m-0 min-w-0 border-0 p-0 {groupIndex > 0
								? 'mt-10 border-t divider-page pt-10'
								: ''}"
						>
							{#if groupIndex > 0}
								<legend class="sr-only">{$_('Ihre Angaben')}</legend>
							{/if}
							<div class={isDefaultZweiSpalten ? 'grid grid-cols-1 sm:grid-cols-2 gap-x-8' : ''}>
								{#each group as field}
									{#if field && effectiveKey(field)}
										<div class={isDefaultZweiSpalten && spansFullRow(field) ? 'sm:col-span-2' : ''}>
											<InputField
												{field}
												refreshKey={termineRefreshKey}
												on:blur={(e) => onFieldBlur(e, field)}
											/>
											{#if fieldErrors[effectiveKey(field)]}
												<p class="text-red-600 text-sm mt-1">{fieldErrors[effectiveKey(field)]}</p>
											{/if}
										</div>
									{/if}
								{/each}
							</div>
						</fieldset>
					{/each}
					{#if linkError}
						<p id="form-error" class="mt-3 text-sm text-red-600">
							{linkError}
						</p>
					{/if}
					<div class="mt-8 flex justify-center md:justify-end">
						<Button
							text={submitting
								? t('Wird gesendet…', lang)
								: terminFields.length
									? $_('Weiter')
									: slice.primary?.submitt_button_text || t('Absenden', lang)}
							disabled={!!linkError || submitting}
							link={undefined}
							styleName={submitBtnStyle}
							color={undefined}
							bgColor={undefined}
							hoverColor={undefined}
							hoverBgColor={undefined}
						/>
					</div>
				</form>
			</div>
		</div>
	{/if}

	{#if showModal}
		<Modal
			title={formSubmittetTitle || t('Vielen Dank!', lang)}
			message={formSubmittetText?.length
				? formSubmittetText
				: [
						{
							type: 'paragraph',
							text: t('Ihre Nachricht wurde erfolgreich gesendet.', lang),
							spans: []
						}
					]}
			onClose={() => (showModal = false)}
		/>
	{/if}
</Bounded>
