<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/stores';
	import { t } from '$lib/i18n/translations';
	import Bounded from '$lib/components/Bounded.svelte';
	import Heading from '$lib/components/Heading.svelte';
	import Button from '$lib/components/Button.svelte';
	import Checkbox from '$lib/components/Checkbox.svelte';
	import InputField from '$lib/components/InputField.svelte';
	import { formatPrice } from '$lib/pricing';
	import { clearCart } from '$lib/stores/cart';
	import type { ProductData } from './+page.server';
	import type { CheckoutLine } from '$lib/server/cartLines';

	export let data: {
		product: ProductData | null;
		/** Cart checkout: all positions (prices resolved on the server) */
		cartLines?: CheckoutLine[];
		cartSpec?: string;
		pageTitle: string;
		checkoutButtonText: string;
		baseCurrency: string;
		additionalCodes: string[];
		rates: Record<string, number>;
		paymentMethods: { rechnung: boolean; bar: boolean };
		barDescription: string | null;
		eventTexts: {
			summaryTitle: string | null;
			orderLabel: string | null;
			priceLabel: string | null;
			checkoutButtonText: string | null;
			rechnungLabel: string | null;
			rechnungDescription: string | null;
			barLabel: string | null;
			barDescription: string | null;
		} | null;
		isEventCheckout: boolean;
		eventUid: string;
		priceRange?: number | null;
		additionalCostChf?: number | null;
		additionalCostLabel?: string | null;
		eventManagerEmail?: string | null;
	};

	interface CheckoutData {
		data: Record<string, string>;
		labels: Record<string, string>;
	}

	let checkoutData: CheckoutData | null = null;
	let agbAccepted = false;
	// Wenn nur eine Zahlungsart aktiv ist, automatisch vorauswählen
	const availableMethods = (['rechnung', 'bar'] as const).filter((m) => data.paymentMethods[m]);
	let selectedPayment: 'rechnung' | 'bar' | null =
		availableMethods.length === 1 ? availableMethods[0] : null;
	let isLoading = false;
	let orderError: string | null = null;
	/** «Einzelne Leistungen nur mit Paket»: package pages to offer (null = no hint) */
	let missingPackages: Array<{ uid: string; title: string }> | null = null;
	$: langPrefix = $page.params.lang ? `/${$page.params.lang}` : '';

	/** Pre-check before ordering (both payment methods); /api/invoice checks again */
	async function packageMissing(): Promise<boolean> {
		if (!isCart || !data.cartSpec) return false;
		try {
			const resp = await fetch('/api/checkout/paket-pruefen', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ cart: data.cartSpec, email: checkoutData?.data['email'], lang })
			});
			const result = (await resp.json()) as {
				ok: boolean;
				packages?: Array<{ uid: string; title: string }>;
			};
			missingPackages = result.ok ? null : (result.packages ?? []);
			return !result.ok;
		} catch {
			return false;
		}
	}
	let selectedCurrency: string = data.baseCurrency;
	// User-defined price for range-priced events
	let customEventPrice: number = data.priceRange ?? data.product?.price ?? 0;
	const minEventPrice = data.product?.price ?? 0;
	function clampEventPrice() {
		if (customEventPrice < minEventPrice) customEventPrice = minEventPrice;
	}

	// Discount code
	let discountCodeInput = '';
	let appliedCode = '';
	let codeDiscountPct = 0;
	let codeLoading = false;
	let codeError: string | null = null;

	async function applyDiscountCode() {
		const code = discountCodeInput.trim();
		if (!code) return;
		codeLoading = true;
		codeError = null;
		try {
			const resp = await fetch('/api/validate-code', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ code })
			});
			if (resp.ok) {
				const result = await resp.json();
				appliedCode = code;
				codeDiscountPct = result.discount;
				codeError = null;
			} else if (resp.status === 410) {
				appliedCode = '';
				codeDiscountPct = 0;
				codeError = t('Abgelaufener Rabatt-Code.', lang, du, ich);
			} else {
				appliedCode = '';
				codeDiscountPct = 0;
				codeError = t('Ungültiger Rabatt-Code.', lang, du, ich);
			}
		} catch {
			codeError = t('Verbindungsfehler bei Code-Prüfung.', lang, du, ich);
		} finally {
			codeLoading = false;
		}
	}

	function removeCode() {
		appliedCode = '';
		codeDiscountPct = 0;
		discountCodeInput = '';
		codeError = null;
	}

	// Fields excluded from the summary display
	const hiddenKeys = new Set(['form-name', 'bot-field', 'subject']);

	onMount(() => {
		const raw = sessionStorage.getItem('checkoutData');
		if (!raw) {
			goto('/');
			return;
		}
		try {
			checkoutData = JSON.parse(raw);
		} catch {
			goto('/');
		}

		// Pre-select currency if the user chose one on the product page
		const stored = sessionStorage.getItem('preferredCurrency');
		if (stored && (stored === data.baseCurrency || data.additionalCodes.includes(stored))) {
			selectedCurrency = stored;
		}
	});

	$: isCart = !!data.cartLines;
	$: serviceKey = isCart ? 'warenkorb' : (checkoutData?.data['dienstleistung'] ?? '');
	$: productLabel = data.product?.label ?? serviceKey;
	$: baseDisplayPrice = data.priceRange ? customEventPrice : (data.product?.displayAmount ?? null);
	// Additional costs converted to selected currency
	$: additionalCostDisplay = (() => {
		if (!data.additionalCostChf) return null;
		if (selectedCurrency === data.baseCurrency) return data.additionalCostChf;
		const rate = data.rates[selectedCurrency];
		return rate ? Math.round(data.additionalCostChf * rate * 100) / 100 : data.additionalCostChf;
	})();

	// Positions: cart lines, or the single product followed by its add-ons
	$: lines = (data.cartLines ??
		(data.product
			? [
					{
						label: productLabel,
						price: baseDisplayPrice,
						billingType: data.product.billingType,
						kind: 'main'
					},
					...data.product.addons.map((addon) => ({
						label: addon.label,
						price: addon.displayAmount,
						billingType: addon.billingType,
						kind: 'addon'
					}))
				]
			: [])) as CheckoutLine[];
	$: displayLabel = isCart
		? lines
				.filter((l) => l.kind === 'main')
				.map((l) => l.label)
				.join(', ')
		: productLabel;

	// Convert a base-currency amount to the selected currency using pre-fetched rates
	function toSelectedCurrency(amount: number | null, currency: string): number | null {
		if (amount === null) return null;
		if (currency === data.baseCurrency) return amount;
		const rate = data.rates[currency];
		if (rate == null) return amount;
		return Math.round(amount * rate * 100) / 100;
	}

	$: lineDisplayPrices = lines.map((l) => toSelectedCurrency(l.price, selectedCurrency));
	// Discount code applies to main positions only (not to add-ons such as hosting)
	$: lineEffectivePrices = lineDisplayPrices.map((price, i) =>
		price !== null && codeDiscountPct > 0 && lines[i].kind === 'main'
			? Math.round(price * (1 - codeDiscountPct / 100) * 100) / 100
			: price
	);

	// Single-product layout uses the first position
	$: displayPrice = lineDisplayPrices[0] ?? null;
	$: effectiveDisplayPrice = lineEffectivePrices[0] ?? null;
	$: hasPrice = lineEffectivePrices.some((p) => p !== null);

	// Totals grouped by billing type
	$: groupedTotals = (() => {
		const totals: Record<string, number> = {};
		lines.forEach((line, i) => {
			const price = lineEffectivePrices[i];
			if (price === null) return;
			const type = line.billingType ?? 'Einmalig';
			totals[type] = (totals[type] ?? 0) + price;
		});
		return Object.entries(totals);
	})();

	$: isMultiLine = lines.length > 1;

	$: grandTotal = hasPrice
		? lineEffectivePrices.reduce<number>((s, p) => s + (p ?? 0), 0) + (additionalCostDisplay ?? 0)
		: null;

	$: noChrome = $page.url.searchParams.get('no_chrome') === 'true';
	$: noChromeParam = noChrome ? '&no_chrome=true' : '';
	$: eventCheckoutParam = data.isEventCheckout ? '&event_checkout=true' : '';
	$: returnUrlRaw = $page.url.searchParams.get('return_url');
	$: returnUrlParam = returnUrlRaw ? `&return_url=${encodeURIComponent(returnUrlRaw)}` : '';

	$: buttonText = isLoading
		? t('Bitte warten…', lang, du, ich)
		: data.checkoutButtonText || t('Kostenpflichtig bestellen', lang, du, ich);

	$: canOrder = agbAccepted && selectedPayment !== null && !isLoading;

	async function handleOrder() {
		if (!canOrder || !checkoutData) return;
		isLoading = true;
		orderError = null;
		if (await packageMissing()) {
			isLoading = false;
			return;
		}

		const serviceParam = encodeURIComponent(serviceKey);
		const labelParam = encodeURIComponent(displayLabel);

		// Shop orders (both payment methods) and event tickets «gegen Rechnung» → /api/invoice
		// (prices on the server, order intake /admin/bestellungen); event tickets «bar» below
		if (selectedPayment === 'rechnung' || (selectedPayment === 'bar' && !data.isEventCheckout)) {
			try {
				const resp = await fetch('/api/invoice', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({
						data: checkoutData.data,
						labels: checkoutData.labels,
						serviceKey,
						selectedCurrency,
						discountCode: appliedCode || undefined,
						paymentMethod: selectedPayment,
						...(isCart && { cart: data.cartSpec, lang }),
						...(data.isEventCheckout && {
							isEventCheckout: true,
							eventPrice: grandTotal,
							eventLabel: displayLabel,
							eventManagerEmail: data.eventManagerEmail ?? null
						})
					})
				});
				if (!resp.ok) {
					const err = await resp.json().catch(() => ({}));
					if ((err as { code?: string }).code === 'package_required') {
						missingPackages =
							(err as { packages?: Array<{ uid: string; title: string }> }).packages ?? [];
						isLoading = false;
						return;
					}
					orderError =
						(err as { error?: string }).error ?? t('Ein Fehler ist aufgetreten.', lang, du, ich);
					isLoading = false;
					return;
				}
				if (data.isEventCheckout && data.eventUid) {
					fetch('/api/event-ticket', {
						method: 'POST',
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify({ eventUid: data.eventUid })
					}).catch(() => {});
				}
				// No invoice number = «Rechnung erst bei erledigter Bestellung» → confirmation text without
				// «Rechnung versandt»
				const result = (await resp.json().catch(() => ({}))) as { invoiceNumber?: string };
				const laterParam = result.invoiceNumber ? '' : '&rechnung=spaeter';
				sessionStorage.removeItem('checkoutData');
				if (isCart) clearCart();
				sessionStorage.removeItem('preferredCurrency');
				goto(
					`/beauftragung/bestaetigung?method=${selectedPayment}&service=${serviceParam}&label=${labelParam}${laterParam}${noChromeParam}${eventCheckoutParam}${returnUrlParam}`
				);
			} catch {
				orderError = t('Verbindungsfehler. Bitte versuchen Sie es erneut.', lang, du, ich);
				isLoading = false;
			}
			return;
		}

		if (selectedPayment === 'bar') {
			// Rechnung + Kundendaten erstellen
			fetch('/api/create-invoice-bar', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					date: new Date().toISOString(),
					paymentMethod: 'bar',
					service: data.product?.label ?? serviceParam,
					amount: grandTotal,
					currency: selectedCurrency,
					discountCode: appliedCode || undefined,
					vorname: checkoutData.data['vorname'],
					nachname: checkoutData.data['nachname'],
					firma: checkoutData.data['firma'],
					email: checkoutData.data['email'],
					adresse: checkoutData.data['adresse'],
					plz: checkoutData.data['plz'],
					ort: checkoutData.data['ort'],
					land: checkoutData.data['land'],
					...(data.isEventCheckout && {
						isEventCheckout: true,
						eventUid: serviceKey,
						eventLabel: displayLabel,
						eventManagerEmail: data.eventManagerEmail ?? null,
						labels: checkoutData.labels
					})
				})
			}).catch(() => {});

			// Dev-Modus: Netlify-POST überspringen
			if (import.meta.env.DEV || data.isEventCheckout) {
				sessionStorage.removeItem('checkoutData');
				if (isCart) clearCart();
				sessionStorage.removeItem('preferredCurrency');
				goto(
					`/beauftragung/bestaetigung?method=bar&service=${serviceParam}&label=${labelParam}${noChromeParam}${eventCheckoutParam}${returnUrlParam}`
				);
				return;
			}
			try {
				const params = new URLSearchParams();
				params.set('form-name', 'beauftragung_bar');
				for (const [k, v] of Object.entries(checkoutData.data)) {
					params.set(k, v);
				}
				if (grandTotal !== null) {
					params.set('preis', formatPrice(grandTotal, selectedCurrency));
				}
				const resp = await fetch('/api/form', {
					method: 'POST',
					headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
					body: params.toString()
				});
				if (!resp.ok) {
					orderError = t(
						'Übermittlung fehlgeschlagen. Bitte versuchen Sie es erneut.',
						lang,
						du,
						ich
					);
					isLoading = false;
					return;
				}
				if (data.isEventCheckout && data.eventUid) {
					fetch('/api/event-ticket', {
						method: 'POST',
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify({ eventUid: data.eventUid })
					}).catch(() => {});
				}
				sessionStorage.removeItem('checkoutData');
				if (isCart) clearCart();
				sessionStorage.removeItem('preferredCurrency');
				goto(
					`/beauftragung/bestaetigung?method=bar&service=${serviceParam}&label=${labelParam}${noChromeParam}${eventCheckoutParam}${returnUrlParam}`
				);
			} catch {
				orderError = t('Verbindungsfehler. Bitte versuchen Sie es erneut.', lang, du, ich);
				isLoading = false;
			}
		}
	}

	$: lang = $page.data.lang || 'de-ch';
	// Settings «Anrede» / «Absender in Standardtexten» (layout data) → Du / Ich forms of t()
	$: du = !!$page.data.addressDu;
	$: ich = !!$page.data.senderIch;
</script>

<svelte:head>
	<title>{data.pageTitle || t('Bestellübersicht', lang, du, ich)}</title>
</svelte:head>

<Bounded as="section" class="bg-page-bg text-page">
	{#if !checkoutData}
		<p>{t('Laden…', lang, du, ich)}</p>
	{:else}
		<Heading tag="h1">{data.pageTitle || t('Bestellübersicht', lang, du, ich)}</Heading>

		<!-- Dienstleistung + Preis -->
		<div class="border-page mb-10 p-6 border">
			<p class="text-sm uppercase tracking-wide text-muted mb-1">
				{data.eventTexts?.orderLabel ?? t('Ihre Bestellung', lang, du, ich)}
			</p>

			{#if isMultiLine}
				<!-- Row layout: positions (cart items or main product) with their add-ons -->
				{#each lines as line, i}
					{#if line.kind === 'main'}
						<div
							class="scope-border-strong flex items-baseline justify-between gap-4 {i === 0
								? 'mt-2'
								: 'mt-4 pt-3 border-t'}"
						>
							<p class="text-lg font-semibold">
								{line.label || (checkoutData.data['dienstleistung'] ?? '—')}
							</p>
							{#if lineEffectivePrices[i] !== null}
								<p class="text-lg font-semibold tabular-nums shrink-0">
									{#if codeDiscountPct > 0}<span class="line-through opacity-40 text-base mr-1"
											>{formatPrice(lineDisplayPrices[i] ?? 0, selectedCurrency)}</span
										>{/if}{formatPrice(lineEffectivePrices[i] ?? 0, selectedCurrency)}
								</p>
							{/if}
						</div>
						<p class="text-sm text-muted mt-0.5">
							{t(line.billingType ?? 'Einmalig', lang, du, ich)}
						</p>
					{:else}
						<div
							class="scope-border-strong flex items-baseline justify-between gap-4 mt-3 pt-3 border-t"
						>
							<p class="text-base text-muted">+ {line.label}</p>
							{#if lineDisplayPrices[i] !== null}
								<p class="text-base tabular-nums shrink-0 text-muted">
									{formatPrice(lineDisplayPrices[i] ?? 0, selectedCurrency)}
								</p>
							{:else}
								<p class="text-sm text-muted">{t('auf Anfrage', lang, du, ich)}</p>
							{/if}
						</div>
						<p class="text-sm text-muted mt-0.5">
							{t(line.billingType ?? 'Einmalig', lang, du, ich)}
						</p>
					{/if}
				{/each}

				<!-- Grouped totals + grand total -->
				{#if hasPrice}
					<div class="border-page mt-4 pt-3 border-t">
						{#each groupedTotals as [type, total]}
							<div class="flex justify-between text-sm mt-1">
								<span class="text-muted">{t('Total', lang, du, ich)} {t(type, lang, du, ich)}:</span
								>
								<span class="font-semibold tabular-nums"
									>{formatPrice(total, selectedCurrency)}</span
								>
							</div>
						{/each}
						{#if grandTotal !== null && groupedTotals.length > 1}
							<div class="scope-border-strong flex justify-between mt-2 pt-2 border-t">
								<span class="font-bold">{t('Total', lang, du, ich)}</span>
								<span class="font-bold tabular-nums"
									>{formatPrice(grandTotal, selectedCurrency)}</span
								>
							</div>
						{/if}
					</div>
				{/if}
			{:else}
				<!-- Simple single-product layout -->
				<p class="text-lg font-semibold mt-2">
					{displayLabel || (checkoutData.data['dienstleistung'] ?? '—')}
				</p>
				{#if data.priceRange && data.product?.price != null}
					<div class="border-page mt-3 pt-3 border-t">
						<label class="block text-sm text-muted mb-1" for="custom-event-price"
							>{t('Preis', lang, du, ich)} ({data.baseCurrency}
							{data.product.price} – {data.priceRange})</label
						>
						<input
							id="custom-event-price"
							type="number"
							min={data.product.price}
							max={data.priceRange}
							step="1"
							bind:value={customEventPrice}
							on:change={clampEventPrice}
							class="p-2 border-b focus:border-b-2 focus:outline-none focus:ring-0 w-32 bg-page-bg text-page border-page"
						/>
					</div>
				{/if}
				{#if effectiveDisplayPrice !== null}
					<div class="border-page flex justify-between mt-3 pt-3 border-t">
						<span class="text-muted"
							>{data.eventTexts?.priceLabel ?? t('Preis', lang, du, ich)}</span
						>
						<span class="font-semibold tabular-nums">
							{#if codeDiscountPct > 0}<span class="line-through opacity-40 text-base mr-1"
									>{formatPrice(displayPrice, selectedCurrency)}</span
								>{/if}{formatPrice(
								effectiveDisplayPrice,
								selectedCurrency
							)}{#if data.product?.billingType === 'Jährlich'}&thinsp;/ {t(
									'Jahr',
									lang,
									du,
									ich
								)}{:else if data.product?.billingType === 'Monatlich'}&thinsp;/ {t(
									'Monat',
									lang,
									du,
									ich
								)}{/if}{#if data.paymentMethods.rechnung || data.paymentMethods.bar},&nbsp;<span
									class="font-normal text-muted"
									>{[
										data.paymentMethods.rechnung
											? (data.eventTexts?.rechnungLabel ?? t('Gegen Rechnung', lang, du, ich))
											: null,
										data.paymentMethods.bar
											? (data.eventTexts?.barLabel ?? t('Gegen Bar', lang, du, ich))
											: null
									]
										.filter(Boolean)
										.join(', ')}</span
								>{/if}
						</span>
					</div>
				{/if}
				{#if data.product?.billingType}
					<p class="text-sm text-muted mt-0.5">
						{t('Abrechnungsart:', lang, du, ich)}
						<span class="font-medium">{t(data.product.billingType, lang, du, ich)}</span>
					</p>
				{/if}
			{/if}

			{#if hasPrice}
				{#if additionalCostDisplay}
					<div class="scope-border-strong flex justify-between mt-2 pt-2 border-t">
						<span class="text-muted"
							>{data.additionalCostLabel ?? t('Zusatzkosten', lang, du, ich)}</span
						>
						<span class="tabular-nums">{formatPrice(additionalCostDisplay, selectedCurrency)}</span>
					</div>
					<div class="border-page flex justify-between mt-2 pt-2 border-t font-semibold">
						<span>{t('Total', lang, du, ich)}</span>
						<span class="tabular-nums">{formatPrice(grandTotal, selectedCurrency)}</span>
					</div>
				{/if}
				<p class="text-sm text-muted mt-2">{t('exkl. MwSt.', lang, du, ich)}</p>

				<!-- Currency selector -->
				{#if data.additionalCodes.length > 0}
					<div class="mt-3 flex items-center gap-2">
						<label for="currency-select" class="text-sm text-muted"
							>{t('Währung:', lang, du, ich)}</label
						>
						<InputField
							inputId="currency-select"
							field={{
								field_name: '',
								field_type: 'Auswahlliste',
								required: false,
								options: [
									data.baseCurrency,
									...data.additionalCodes.filter((c) => data.rates[c] != null)
								].join(',')
							}}
							bind:value={selectedCurrency}
							showLabel={false}
						/>
					</div>
				{/if}

				<!-- Rabatt-Code -->
				<div class="mt-4">
					{#if appliedCode}
						<div class="flex items-center gap-3">
							<span class="text-sm text-page">
								{t('Code angewendet:', lang, du, ich)} «{appliedCode}» -{codeDiscountPct}%
							</span>
							<button
								type="button"
								class="text-xs underline text-muted hover:opacity-100"
								on:click={removeCode}
							>
								{t('Entfernen', lang, du, ich)}
							</button>
						</div>
					{:else}
						<div class="flex items-end gap-2">
							<input
								type="text"
								bind:value={discountCodeInput}
								placeholder={t('Rabatt-Code', lang, du, ich)}
								class="p-2 border-b focus:border-b-2 focus:outline-none focus:ring-0 text-sm bg-page-bg text-page border-page w-40"
								on:keydown={(e) => e.key === 'Enter' && applyDiscountCode()}
							/>
							<button
								type="button"
								class="scope-border-strong text-sm px-3 py-1 border"
								disabled={codeLoading || !discountCodeInput.trim()}
								on:click={applyDiscountCode}
							>
								{codeLoading ? '…' : t('Anwenden', lang, du, ich)}
							</button>
						</div>
						{#if codeError}
							<p class="text-xs mt-1 text-red-600">{codeError}</p>
						{/if}
					{/if}
				</div>
			{:else if !isMultiLine}
				<p class="text-sm text-muted mt-1">
					{t('Preis wird bei Rückfrage mitgeteilt.', lang, du, ich)}
				</p>
			{/if}
		</div>

		<!-- Ihre Angaben -->
		<div class="mb-10">
			<Heading tag="h2">{t('Ihre Angaben', lang, du, ich)}</Heading>
			<dl class="text-muted divide-y divide-page">
				{#each Object.entries(checkoutData.data) as [key, value]}
					{#if value && !hiddenKeys.has(key) && key !== 'dienstleistung'}
						<div class="py-3 grid grid-cols-2 gap-4">
							<dt class="font-semibold">{checkoutData.labels[key] ?? key}</dt>
							<dd>{value}</dd>
						</div>
					{/if}
				{/each}
			</dl>
		</div>

		<!-- Zahlungsart wählen -->
		<div class="mb-10">
			<Heading tag="h2">{t('Zahlungsart', lang, du, ich)}</Heading>
			<div class="flex flex-col gap-4 mt-4">
				<!-- Gegen Rechnung -->
				{#if data.paymentMethods.rechnung}
					<label
						class="flex items-start gap-4 p-4 border cursor-pointer {selectedPayment === 'rechnung'
							? 'border-page'
							: 'scope-border-strong'}"
					>
						<input
							type="radio"
							name="payment"
							value="rechnung"
							bind:group={selectedPayment}
							class="mt-1 shrink-0 accent-page"
						/>
						<div>
							<p class="font-semibold">
								{data.eventTexts?.rechnungLabel ?? t('Gegen Rechnung', lang, du, ich)}
							</p>
							<p class="text-sm text-muted mt-0.5">
								{data.eventTexts?.rechnungDescription ??
									t(
										'Sie erhalten eine PDF-Rechnung per E-Mail. Zahlungsfrist 30 Tage.',
										lang,
										du,
										ich
									)}
							</p>
						</div>
					</label>
				{/if}

				<!-- Gegen Bar -->
				{#if data.paymentMethods.bar}
					<label
						class="flex items-start gap-4 p-4 border cursor-pointer {selectedPayment === 'bar'
							? 'border-page'
							: 'scope-border-strong'}"
					>
						<input
							type="radio"
							name="payment"
							value="bar"
							bind:group={selectedPayment}
							class="mt-1 shrink-0 accent-page"
						/>
						<div>
							<p class="font-semibold">
								{data.eventTexts?.barLabel ?? t('Gegen Bar', lang, du, ich)}
							</p>
							<p class="text-sm text-muted mt-0.5">
								{data.eventTexts?.barDescription ??
									data.barDescription ??
									t('Wir melden uns zur Terminvereinbarung.', lang, du, ich)}
							</p>
						</div>
					</label>
				{/if}
			</div>
		</div>

		<!-- AGB -->
		<div class="mb-8">
			<label for="agb-accepted" class="flex items-start gap-3 cursor-pointer">
				<Checkbox id="agb-accepted" bind:checked={agbAccepted} />
				<span>
					{t('Ich habe die', lang, du, ich)}
					<a href="/agb" class="underline">{t('AGB', lang, du, ich)}</a>
					{t('und die', lang, du, ich)}
					<a href="/datenschutzerklaerung" class="underline">{t('Datenschutz', lang, du, ich)}</a>
					{t('gelesen und akzeptiere diese.', lang, du, ich)}
				</span>
			</label>
		</div>

		<!-- «Einzelne Leistungen nur mit Paket» -->
		{#if missingPackages}
			<div role="alert" class="panel-tinted mb-4 rounded-lg border-l-4 p-4 text-sm">
				<p class="m-0 font-bold">
					{t('Für einzelne Leistungen braucht es ein Paket.', lang, du, ich)}
				</p>
				<p class="m-0 mt-1">
					{t(
						'Zur angegebenen E-Mail-Adresse finden wir kein Paket. Fügen Sie ein Paket zum Warenkorb hinzu oder bestellen Sie mit der E-Mail-Adresse, mit der Sie Ihr Paket gekauft haben.',
						lang,
						!!$page.data.addressDu,
						!!$page.data.senderIch
					)}
				</p>
				{#if missingPackages.length}
					<ul class="m-0 mt-2 pl-5">
						{#each missingPackages as pkg}
							<li><a href="{langPrefix}/{pkg.uid}">{pkg.title}</a></li>
						{/each}
					</ul>
				{/if}
			</div>
		{/if}

		<!-- Fehlermeldung -->
		{#if orderError}
			<p class="mb-4 text-red-600 text-sm">{orderError}</p>
		{/if}

		<!-- Buttons -->
		<div class="flex flex-col sm:flex-row gap-4 items-start">
			<Button
				text={isLoading ? t('Bitte warten…', lang, du, ich) : buttonText}
				link={undefined}
				disabled={!canOrder}
				color={undefined}
				bgColor={undefined}
				hoverColor={undefined}
				hoverBgColor={undefined}
				on:click={handleOrder}
			/>
		</div>
	{/if}
</Bounded>
