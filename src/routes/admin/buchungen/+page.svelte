<script lang="ts">
	import type { ActionData, PageData } from './$types';
	import AdminHeader from '$lib/components/admin/AdminHeader.svelte';
	import AdminBulkActions from '$lib/components/admin/AdminBulkActions.svelte';
	import AdminSelectBox from '$lib/components/admin/AdminSelectBox.svelte';
	import { formatDateWithWeekday } from '$lib/utils/formatDate';
	import { _ } from '$lib/stores/i18n';
	import { formatProblem } from '$lib/terminDiagnose.js';
	import { onMount, tick } from 'svelte';
	export let data: PageData;
	export let form: ActionData;

	type FreeSlot = PageData['freeSlots'][number];

	// Free slots: the page brings the first block, further blocks load while scrolling
	// (IntersectionObserver on the end of the table) or for the day chosen in the date filter
	let freeSlots: FreeSlot[] = [];
	let freeUntil = '';
	let freeHasMore = false;
	let freeLoading = false;
	let freeError = false;
	// New page data (e.g. after an action) → start again with its first block
	$: resetFreeSlots(data);
	function resetFreeSlots(d: PageData) {
		freeSlots = d.freeSlots;
		freeUntil = d.freeUntil;
		freeHasMore = d.freeHasMore;
	}

	const addDays = (date: string, days: number) => {
		const d = new Date(date + 'T12:00:00Z');
		d.setUTCDate(d.getUTCDate() + days);
		return d.toISOString().slice(0, 10);
	};

	/** Loads the next block (or up to `until`) */
	async function loadFreeSlots(until?: string) {
		if (freeLoading || !freeHasMore) return;
		freeLoading = true;
		freeError = false;
		try {
			const params = new URLSearchParams({ von: freeUntil });
			if (until) params.set('bis', until);
			const response = await fetch(`/admin/buchungen/freie-termine?${params}`);
			if (!response.ok) throw new Error(String(response.status));
			const result: { slots: FreeSlot[]; until: string; hasMore: boolean } = await response.json();
			const known = new Set(freeSlots.map((s) => s.id));
			freeSlots = [...freeSlots, ...result.slots.filter((s) => !known.has(s.id))];
			freeUntil = result.until;
			freeHasMore = result.hasMore;
		} catch {
			freeError = true;
		} finally {
			freeLoading = false;
		}
		// End of the table still visible (short block) → next one
		await tick();
		if (!until && !filterDate && freeHasMore && !freeError && sentinelVisible()) loadFreeSlots();
	}

	let sentinel: HTMLElement | undefined;
	let observer: IntersectionObserver | undefined;
	const sentinelVisible = () =>
		!!sentinel && sentinel.getBoundingClientRect().top < window.innerHeight + 600;
	$: if (observer && sentinel) observer.observe(sentinel);

	// Actions reload the page (native form submit): keep loaded blocks + scroll position
	const VIEW_KEY = 'klap_admin_buchungen_view';
	function rememberView() {
		try {
			sessionStorage.setItem(
				VIEW_KEY,
				JSON.stringify({ until: freeUntil, scrollY: window.scrollY, at: Date.now() })
			);
		} catch {
			/* storage blocked: start at the top */
		}
	}
	async function restoreView() {
		let view: { until?: string; scrollY?: number; at?: number } | null = null;
		try {
			view = JSON.parse(sessionStorage.getItem(VIEW_KEY) ?? 'null');
			sessionStorage.removeItem(VIEW_KEY);
		} catch {
			return;
		}
		if (!view?.at || Date.now() - view.at > 60_000) return;
		if (view.until && view.until > freeUntil) await loadFreeSlots(view.until);
		await tick();
		window.scrollTo(0, view.scrollY ?? 0);
	}

	// Sections as accordions; which ones are open stays in the browser (also across actions,
	// which reload the page)
	const OPEN_KEY = 'klap_admin_buchungen_open';
	let openBlocked = false;
	let openPast = false;
	let openFree = false;
	let openRestored = false;
	function restoreOpenSections() {
		try {
			const open: string[] = JSON.parse(localStorage.getItem(OPEN_KEY) ?? '[]');
			openBlocked = open.includes('gesperrt');
			openPast = open.includes('vergangen');
			openFree = open.includes('frei');
		} catch {
			/* storage blocked: all closed */
		}
		openRestored = true;
	}
	$: if (openRestored) saveOpenSections(openBlocked, openPast, openFree);
	function saveOpenSections(blocked: boolean, past: boolean, free: boolean) {
		const open = [blocked && 'gesperrt', past && 'vergangen', free && 'frei'].filter(Boolean);
		try {
			localStorage.setItem(OPEN_KEY, JSON.stringify(open));
		} catch {
			/* storage blocked */
		}
	}
	// Result of «Termin hinzufügen» is shown inside «Freie Termine»
	$: if (form?.added || form?.addError) openFree = true;

	onMount(() => {
		restoreOpenSections();
		observer = new IntersectionObserver(
			(entries) => {
				// Day filter: its slots are loaded already (onDateFilterChange)
				if (!filterDate && entries.some((e) => e.isIntersecting)) loadFreeSlots();
			},
			{ rootMargin: '600px' }
		);
		tick().then(restoreView);
		return () => observer?.disconnect();
	});

	const monthLabel = (datum: string) =>
		new Date(datum + 'T12:00:00Z').toLocaleDateString('de-CH', {
			month: 'long',
			year: 'numeric',
			timeZone: 'UTC'
		});

	// «Für Kunde buchen»: slot the operator books for a customer (modal)
	let bookingSlot: FreeSlot | null = null;
	let bookingEmail = '';
	// Error from the action → reopen the modal with the message
	$: if (form?.bookId && !bookingSlot) {
		bookingSlot = freeSlots.find((s) => s.id === form?.bookId) ?? null;
	}

	function openBooking(slot: FreeSlot) {
		bookingSlot = slot;
		bookingEmail = '';
	}

	function closeBooking() {
		bookingSlot = null;
		form = null;
	}

	/** Translated text with {placeholders} */
	const tr = (key: string, params: Record<string, string | number> = {}) =>
		formatProblem($_(key), params);

	function confirmDelete(e: SubmitEvent, titel: string) {
		if (!confirm(tr('Buchung «{titel}» wirklich löschen (Termin wird wieder frei)?', { titel })))
			return;
		actionLoading = true;
		(e.currentTarget as HTMLFormElement).submit();
	}

	// «Absagen»: confirmation + optional message to the customer (prompt; Abbrechen = nothing)
	function confirmAbsage(e: SubmitEvent, titel: string, hasEmail: boolean) {
		const formEl = e.currentTarget as HTMLFormElement;
		if (
			!confirm(
				hasEmail
					? tr(
							'Termin «{titel}» absagen? Die Kundin / der Kunde erhält eine E-Mail, der Termin wird nicht wieder buchbar.',
							{ titel }
						)
					: tr(
							'Termin «{titel}» absagen? Es ist keine E-Mail hinterlegt — bitte die Kundin / den Kunden selbst informieren. Der Termin wird nicht wieder buchbar.',
							{ titel }
						)
			)
		)
			return;
		if (hasEmail) {
			const message = prompt(
				$_('Optionale Nachricht an die Kundin / den Kunden (z. B. Grund):'),
				''
			);
			if (message === null) return;
			(formEl.elements.namedItem('message') as HTMLInputElement).value = message;
		}
		actionLoading = true;
		formEl.submit();
	}

	function confirmCancel(e: SubmitEvent, titel: string) {
		if (!confirm(tr('Termin «{titel}» sperren (wird nicht mehr buchbar)?', { titel }))) return;
		actionLoading = true;
		(e.currentTarget as HTMLFormElement).submit();
	}

	const fmtDate = (datum: string, uhrzeit: string, endzeit?: string) => {
		const date = formatDateWithWeekday(datum, uhrzeit || null);
		return endzeit ? `${date}–${endzeit} ${$_('Uhr')}` : date;
	};

	const fmtTimeRange = (uhrzeit: string, endzeit?: string) =>
		uhrzeit && endzeit ? `${uhrzeit}–${endzeit} Uhr` : uhrzeit ? `${uhrzeit} Uhr` : '–';

	const getOrtName = (b: unknown) => (b as { ortName?: string }).ortName || '–';

	let selectedFreeSlots: string[] = [];
	let lastFreeSlotIndex: number | null = null;
	let mobileSelectionMode = false;
	let mobileRangeStartIndex: number | null = null;
	let actionLoading = false;

	// Bulk actions: booked appointments (terminId) and blocked appointments (slot id)
	let selectedBookings: string[] = [];
	$: bookingIds = data.bookings.map((b) => b.terminId);
	$: selectedBookings = selectedBookings.filter((id) => bookingIds.includes(id));
	$: bookingBulkActions = [
		{
			value: 'absagen',
			label: $_('Absagen'),
			confirm: $_(
				'{n} Termine absagen? Kundinnen und Kunden mit E-Mail erhalten eine Absage (ohne persönliche Nachricht), offene Rechnungen werden storniert. Die Termine bleiben gesperrt.'
			)
		},
		{
			value: 'delete',
			label: $_('Löschen'),
			confirm: $_(
				'{n} Buchungen still löschen (ohne E-Mail, ohne Rechnungsänderung)? Die Termine werden wieder frei buchbar.'
			)
		}
	];
	let selectedCancelled: string[] = [];
	$: cancelledIds = data.cancelledSlots.map((s) => s.id);
	$: selectedCancelled = selectedCancelled.filter((id) => cancelledIds.includes(id));
	$: cancelledBulkActions = [
		{
			value: 'uncancel',
			label: $_('Freigeben'),
			confirm: $_('{n} gesperrte Termine wieder freigeben (werden wieder buchbar)?')
		}
	];

	function isFreeSlotSelected(index: number): boolean {
		const id = visibleSlots[index]?.id;
		return !!id && selectedFreeSlots.includes(id);
	}

	function setFreeSlotRange(startIndex: number, endIndex: number, checked: boolean) {
		const start = Math.min(startIndex, endIndex);
		const end = Math.max(startIndex, endIndex);
		const next = new Set(selectedFreeSlots);
		for (let i = start; i <= end; i++) {
			const id = visibleSlots[i]?.id;
			if (!id) continue;
			if (checked) next.add(id);
			else next.delete(id);
		}
		selectedFreeSlots = [...next];
	}

	function onFreeSlotChange(index: number) {
		if (mobileSelectionMode) {
			if (mobileRangeStartIndex === null) {
				mobileRangeStartIndex = index;
				lastFreeSlotIndex = index;
				return;
			}
			const checked = isFreeSlotSelected(mobileRangeStartIndex);
			setFreeSlotRange(mobileRangeStartIndex, index, checked);
			lastFreeSlotIndex = index;
			mobileRangeStartIndex = null;
			mobileSelectionMode = false;
			return;
		}
		lastFreeSlotIndex = index;
	}

	function onFreeSlotClick(e: MouseEvent, index: number) {
		if (!e.shiftKey || mobileSelectionMode || lastFreeSlotIndex === null) return;
		e.preventDefault();
		e.stopPropagation();
		const checked = isFreeSlotSelected(lastFreeSlotIndex);
		setFreeSlotRange(lastFreeSlotIndex, index, checked);
		lastFreeSlotIndex = index;
		// preventDefault makes the browser restore the clicked box after the event,
		// overriding the bound state → set it again once the click is done
		const box = e.currentTarget as HTMLInputElement;
		setTimeout(() => (box.checked = checked));
	}

	function onFreeSlotKeydown(e: KeyboardEvent, index: number) {
		if (e.key !== ' ' || !e.shiftKey || mobileSelectionMode || lastFreeSlotIndex === null) return;
		e.preventDefault();
		const checked = isFreeSlotSelected(lastFreeSlotIndex);
		setFreeSlotRange(lastFreeSlotIndex, index, checked);
		lastFreeSlotIndex = index;
	}

	function toggleMobileSelectionMode() {
		mobileSelectionMode = !mobileSelectionMode;
		mobileRangeStartIndex = null;
	}

	function toggleAllFreeSlots(checked: boolean) {
		selectedFreeSlots = checked ? visibleSlots.map((s) => s.id) : [];
		lastFreeSlotIndex = null;
		mobileRangeStartIndex = null;
	}

	function confirmBulkCancel(e: SubmitEvent) {
		if (!selectedFreeSlots.length) {
			e.preventDefault();
			return;
		}
		if (
			!confirm(
				tr('{n} Termine sperren (werden nicht mehr buchbar)?', { n: selectedFreeSlots.length })
			)
		) {
			e.preventDefault();
		}
	}

	$: allFreeSelected = visibleSlots.length > 0 && selectedFreeSlots.length === visibleSlots.length;

	// Column filters for the free slots (Datum, Titel) — client-side on the loaded rows
	let filterDate = '';
	let filterOffer = '';
	$: offerTitles = [
		...new Set([...data.bookableOffers.map((o) => o.titel), ...freeSlots.map((s) => s.titel)])
	].sort((a, b) => a.localeCompare(b, 'de'));
	$: visibleSlots = freeSlots.filter((s) => {
		if (filterDate && s.datum !== filterDate) return false;
		if (filterOffer && s.titel !== filterOffer) return false;
		return true;
	});
	$: isFiltered = !!(filterDate || filterOffer);

	// Day not loaded yet → load up to and including it (e.g. to block a whole day in March)
	function onDateFilterChange() {
		onFilterChange();
		if (filterDate && filterDate >= freeUntil) loadFreeSlots(addDays(filterDate, 1));
	}

	// Selection refers to the visible rows → reset when the filter changes
	function onFilterChange() {
		selectedFreeSlots = [];
		lastFreeSlotIndex = null;
		mobileRangeStartIndex = null;
	}

	function resetFilters() {
		filterDate = '';
		filterOffer = '';
		onFilterChange();
	}
	$: someFreeSelected = selectedFreeSlots.length > 0;

	// «Termin hinzufügen»: single free appointment without Prismic
	let showAddSlot = false;
	$: if (form?.addError) showAddSlot = true;
	const todayIso = new Date().toISOString().slice(0, 10);

	// «Vergangene Buchungen»: loaded when the section is opened, newest first, in blocks
	type PastBooking = {
		terminId: string;
		datum: string;
		uhrzeit: string;
		endzeit?: string;
		titel: string;
		ortName: string;
		video: boolean;
		name?: string;
		email?: string;
		telefon?: string;
		source?: 'online' | 'admin';
		invoiceNumber?: string;
		invoicePending?: boolean;
		price?: number;
	};
	let pastBookings: PastBooking[] = [];
	let pastHasMore = true;
	let pastLoading = false;
	let pastError = false;
	async function loadPastBookings() {
		if (pastLoading || !pastHasMore) return;
		pastLoading = true;
		pastError = false;
		try {
			const response = await fetch(`/admin/buchungen/vergangene?ab=${pastBookings.length}`);
			if (!response.ok) throw new Error(String(response.status));
			const result: { bookings: PastBooking[]; hasMore: boolean } = await response.json();
			const known = new Set(pastBookings.map((b) => b.terminId));
			pastBookings = [...pastBookings, ...result.bookings.filter((b) => !known.has(b.terminId))];
			pastHasMore = result.hasMore;
		} catch {
			pastError = true;
		} finally {
			pastLoading = false;
		}
	}
	function onPastToggle(event: Event) {
		if ((event.currentTarget as HTMLDetailsElement).open && pastBookings.length === 0) {
			loadPastBookings();
		}
	}

	// Hints «Mehr Termine pro Tag möglich» (src/lib/terminOptimierung.js)
	type SettingsHint = PageData['settingsHints'][number];
	const editorHref = (id: string) =>
		`https://${data.repositoryName}.prismic.io/builder/pages/${id}`;
	const clock = (value: number) =>
		`${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
	function hintSummary(hint: SettingsHint): string {
		const s = hint.settings;
		let text = formatProblem(
			$_(
				'{dauer} + {puffer} Min., Intervall {intervall} Min., {von}–{bis}: höchstens {n} Termine pro Tag.'
			),
			{
				dauer: s.duration,
				puffer: s.buffer,
				intervall: s.interval,
				von: clock(s.start),
				bis: clock(s.end),
				n: hint.capacity
			}
		);
		if (s.pauseStart !== null && s.pauseEnd !== null && s.pauseEnd > s.pauseStart) {
			text += ` ${formatProblem($_('Pause {von}–{bis}.'), { von: clock(s.pauseStart), bis: clock(s.pauseEnd) })}`;
		}
		if (hint.idle > 0) {
			text += ` ${formatProblem($_('Nach jedem Termin bleiben {minuten} Min. ungenutzt.'), { minuten: hint.idle })}`;
		}
		return text;
	}

	function gapSummary(hint: PageData['gapHints'][number]): string {
		const offers = hint.offers
			.map((o) =>
				formatProblem($_('{titel} ({minuten} Min.)'), { titel: o.titel, minuten: o.occupy })
			)
			.join(', ');
		let text = formatProblem(
			$_('Mit Puffer: {angebote}. Gemeinsame Einheit {einheit} Min., Intervall {intervall} Min.'),
			{ angebote: offers, einheit: hint.unit, intervall: hint.settings.interval }
		);
		if (hint.settings.interval < hint.unit) {
			text += ` ${$_('Ist das Intervall kleiner als die Einheit, entstehen zwischen Buchungen Lücken, die niemand buchen kann.')}`;
		}
		return text;
	}

	function confirmRemove(e: SubmitEvent, titel: string) {
		if (!confirm($_('Freien Termin «{titel}» entfernen?').replace('{titel}', titel))) return;
		actionLoading = true;
		(e.currentTarget as HTMLFormElement).submit();
	}
</script>

<svelte:head><title>{$_('Buchungen')}</title></svelte:head>

<!-- Capture: runs before the confirm handlers, which reload the page via form.submit() -->
<div class="admin-container" on:submit|capture={rememberView}>
	<AdminHeader title={$_('Terminverwaltung')}>
		<a href="/admin/buchungen/e-mails" class="admin-btn">{$_('E-Mail-Vorschau')}</a>
	</AdminHeader>

	{#if form?.abgesagt}
		<p class="admin-notice admin-notice-ok">
			{tr(
				form.abgesagt.mailSent
					? form.abgesagt.name
						? 'Termin «{titel}» von {name} abgesagt, E-Mail gesendet. Der Termin bleibt gesperrt.'
						: 'Termin «{titel}» abgesagt, E-Mail gesendet. Der Termin bleibt gesperrt.'
					: form.abgesagt.name
						? 'Termin «{titel}» von {name} abgesagt. Der Termin bleibt gesperrt.'
						: 'Termin «{titel}» abgesagt. Der Termin bleibt gesperrt.',
				{ titel: form.abgesagt.titel, name: form.abgesagt.name ?? '' }
			)}
		</p>
		{#each form.abgesagt.notes as note}
			<p class="admin-notice admin-notice-warn">{note}</p>
		{/each}
	{/if}
	{#if form?.bulkAbgesagt}
		<p class="admin-notice admin-notice-ok">
			{tr('Termine abgesagt: {n}, davon mit E-Mail: {m}. Die Termine bleiben gesperrt.', {
				n: form.bulkAbgesagt.count,
				m: form.bulkAbgesagt.mailsSent
			})}
		</p>
		{#each form.bulkAbgesagt.notes as note}
			<p class="admin-notice admin-notice-warn">{note}</p>
		{/each}
	{/if}
	{#if form?.bulkDeleted}
		<p class="admin-notice admin-notice-ok">
			{tr('Buchungen gelöscht: {n}', { n: form.bulkDeleted })}
		</p>
	{/if}
	{#if form?.bulkUncancelled}
		<p class="admin-notice admin-notice-ok">
			{tr('Termine freigegeben: {n}', { n: form.bulkUncancelled })}
		</p>
	{/if}
	{#if form?.bulkError}
		<p class="admin-notice admin-notice-error">{$_(form.bulkError)}</p>
	{/if}
	{#if form?.absageError}
		<p class="admin-notice admin-notice-error">{$_(form.absageError)}</p>
	{/if}
	{#if form?.booked}
		<p class="admin-notice admin-notice-ok">
			{tr('Termin für {name} gebucht.', { name: form.booked })}
		</p>
	{/if}

	{#if data.blobError}
		<p class="admin-notice admin-notice-error admin-mono">{$_('Fehler')}: {data.blobError}</p>
	{/if}

	{#if data.settingsHints.length || data.gapHints.length}
		<!-- Unfavourable settings in Prismic: more appointments per day possible -->
		<details class="admin-notice admin-notice-warn">
			<summary class="cursor-pointer font-semibold">
				{formatProblem($_('Mehr Termine pro Tag möglich ({n})'), {
					n: data.settingsHints.length + data.gapHints.length
				})}
			</summary>
			<p class="m-0 mt-2">
				{$_(
					'Mit diesen Einstellungen bleibt Zeit ungenutzt. Kleine Änderungen in Prismic ergeben mehr buchbare Termine pro Tag:'
				)}
			</p>
			<ul class="m-0 mt-3 flex list-none flex-col gap-4 p-0">
				{#each data.settingsHints as hint}
					<li>
						<p class="m-0 font-semibold">
							<a href={editorHref(hint.offer.id)} target="_blank" rel="noopener"
								>{hint.offer.titel} ↗</a
							>
							·
							{#each hint.workdays as workday, i}{#if i},
								{/if}<a href={editorHref(workday.id)} target="_blank" rel="noopener"
									>{workday.label} ↗</a
								>{/each}
						</p>
						<p class="m-0">{hintSummary(hint)}</p>
						<ul class="m-0 pl-5">
							{#each hint.suggestions as suggestion}
								<li>
									{formatProblem($_(suggestion.key), suggestion.params)}
									({suggestion.target === 'angebot' ? $_('Angebot') : $_('Arbeitstag')}) → {formatProblem(
										$_('{n} Termine pro Tag (+{mehr})'),
										{
											n: suggestion.capacity,
											mehr: suggestion.gain
										}
									)}
								</li>
							{/each}
						</ul>
					</li>
				{/each}
				{#each data.gapHints as hint}
					<li>
						<p class="m-0 font-semibold">
							{#each hint.offers as offer, i}{#if i},
								{/if}<a href={editorHref(offer.id)} target="_blank" rel="noopener"
									>{offer.titel} ↗</a
								>{/each}
							·
							{#each hint.workdays as workday, i}{#if i},
								{/if}<a href={editorHref(workday.id)} target="_blank" rel="noopener"
									>{workday.label} ↗</a
								>{/each}
						</p>
						<p class="m-0">{gapSummary(hint)}</p>
						<ul class="m-0 pl-5">
							{#each hint.suggestions as suggestion}
								<li>
									{formatProblem($_(suggestion.key), suggestion.params)}
									({suggestion.target === 'angebot' ? $_('Angebot') : $_('Arbeitstag')})
								</li>
							{/each}
						</ul>
					</li>
				{/each}
			</ul>
		</details>
	{/if}

	<!-- Gebuchte Termine -->
	<section class="admin-card">
		<h2 class="admin-card-title">
			{$_('Gebuchte Termine')} <span class="admin-count">({data.bookings.length})</span>
		</h2>
		<p class="admin-hint mb-4">
			{$_(
				'Anstehende und laufende Termine, der nächste zuoberst. Vergangene stehen unter «Vergangene Buchungen».'
			)}
		</p>
		{#if data.bookings.length === 0}
			<p class="admin-empty">{$_('Keine anstehenden Buchungen.')}</p>
		{:else}
			<AdminBulkActions
				selectedIds={selectedBookings}
				actions={bookingBulkActions}
				formAction="?/bulk"
				on:done={() => (selectedBookings = [])}
			/>
			<div class="admin-table-wrap">
				<table class="admin-table">
					<thead>
						<tr>
							<th class="w-8">
								<AdminSelectBox bind:selected={selectedBookings} ids={bookingIds} />
							</th>
							{#each ['Termin', 'Titel', 'Ort', 'Name', 'E-Mail', 'Gebucht am', 'Quelle', ''] as col}
								<th>{col ? $_(col) : ''}</th>
							{/each}
						</tr>
					</thead>
					<tbody>
						{#each data.bookings as b}
							<tr>
								<td>
									<AdminSelectBox bind:selected={selectedBookings} value={b.terminId} />
								</td>
								<td class="nowrap">{fmtDate(b.datum, b.uhrzeit, b.endzeit)}</td>
								<td>{b.titel || b.terminId}</td>
								<td class="admin-muted">
									{#if b.meetingUrl}
										<a
											href={b.meetingUrl}
											target="_blank"
											rel="noopener noreferrer"
											class="admin-link nowrap"
											title={$_('kMeet-Raum dieser Buchung in einem neuen Tab öffnen')}
											>{$_('Video-Termin öffnen')}</a
										>
									{:else}
										{getOrtName(b)}
									{/if}
									{#if b.recordingConsent !== undefined}
										<br /><span
											class="admin-badge {b.recordingConsent
												? 'admin-badge-green'
												: 'admin-badge-red'} text-xs"
											title={b.recordingConsent
												? b.recordingConsentAt
													? tr(
															'Einwilligung zur Aufzeichnung erteilt am {datum} (jederzeit widerrufbar)',
															{ datum: new Date(b.recordingConsentAt).toLocaleString('de-CH') }
														)
													: $_('Einwilligung zur Aufzeichnung erteilt (jederzeit widerrufbar)')
												: $_('Keine Einwilligung zur Aufzeichnung – bitte nicht aufzeichnen')}
											>{$_(b.recordingConsent ? 'Aufzeichnung: ja' : 'Aufzeichnung: nein')}</span
										>
									{/if}
								</td>
								<td>
									{b.name ?? '–'}
									{#if b.telefon}<br /><span class="admin-muted text-xs">{b.telefon}</span>{/if}
								</td>
								<td>{b.email ?? '–'}</td>
								<td class="nowrap admin-muted">
									{new Date(b.bookedAt).toLocaleString('de-CH', {
										day: '2-digit',
										month: '2-digit',
										year: 'numeric',
										hour: '2-digit',
										minute: '2-digit'
									})}
								</td>
								<td class="nowrap">
									{#if b.source === 'admin'}
										<span class="admin-badge admin-badge-purple">{$_('Betreiber')}</span>
									{:else}
										<span class="admin-muted text-xs">{$_('Online')}</span>
									{/if}
								</td>
								<td class="nowrap">
									<form
										method="POST"
										action="?/absagen"
										class="inline"
										on:submit|preventDefault={(e) =>
											confirmAbsage(e, b.titel || b.terminId, !!b.email)}
									>
										<input type="hidden" name="id" value={b.terminId} />
										<input type="hidden" name="message" value="" />
										<button
											type="submit"
											class="admin-link-danger mr-3 text-xs"
											title={$_(
												'Absagen: Die Kundin / der Kunde erhält eine E-Mail, eine offene Rechnung wird storniert. Der Termin bleibt gesperrt (nicht wieder buchbar).'
											)}>{$_('Absagen')}</button
										>
									</form>
									<form
										method="POST"
										class="inline"
										action="?/delete"
										on:submit|preventDefault={(e) => confirmDelete(e, b.titel || b.terminId)}
									>
										<input type="hidden" name="id" value={b.terminId} />
										<button
											type="submit"
											class="admin-link-danger text-xs"
											title={$_(
												'Löschen: Entfernt die Buchung still, ohne E-Mail und ohne Rechnungsänderung. Der Termin wird wieder frei buchbar. Für Test- oder Fehlbuchungen.'
											)}>{$_('Löschen')}</button
										>
									</form>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</section>

	<!-- Freie Termine: more rows load while scrolling to the end of the table -->
	<section class="admin-card">
		<details bind:open={openFree}>
			<summary class="cursor-pointer">
				<h2 class="admin-card-title inline">
					{$_('Freie Termine')}
					<span class="admin-count"
						>({data.freeTotal}{isFiltered
							? ` · ${$_('{n} angezeigt').replace('{n}', String(visibleSlots.length))}`
							: freeSlots.length < data.freeTotal
								? ` · ${$_('{n} geladen').replace('{n}', String(freeSlots.length))}`
								: ''})</span
					>
				</h2>
			</summary>
			<div class="mb-4 mt-3">
				<button
					type="button"
					class="admin-btn admin-btn-sm"
					class:admin-btn-toggle-on={showAddSlot}
					on:click={() => (showAddSlot = !showAddSlot)}>+ {$_('Termin hinzufügen')}</button
				>
				{#if form?.added}
					<span class="admin-muted ml-2 text-xs">{$_('Termin hinzugefügt.')}</span>
				{/if}
			</div>
			{#if form?.addError}
				<p class="admin-notice admin-notice-error">{$_(form.addError)}</p>
			{/if}
			{#if showAddSlot}
				<form
					method="POST"
					action="?/addSlot"
					class="admin-notice mb-4"
					on:submit={() => (actionLoading = true)}
				>
					<p class="admin-hint mb-3">
						{$_(
							'Einzelner freier Termin ohne Arbeitstag in Prismic. Pro gewähltem Angebot entsteht ein buchbarer Termin zur Startzeit; die Dauer kommt aus dem Angebot.'
						)}
					</p>
					<div class="flex flex-wrap items-end gap-3">
						<div>
							<label class="admin-label" for="add-datum">{$_('Datum')} *</label>
							<input
								id="add-datum"
								name="datum"
								type="date"
								min={todayIso}
								required
								class="admin-input admin-input-sm"
							/>
						</div>
						<div>
							<label class="admin-label" for="add-startzeit">{$_('Startzeit')} *</label>
							<input
								id="add-startzeit"
								name="startzeit"
								type="time"
								step="300"
								required
								class="admin-input admin-input-sm"
							/>
						</div>
					</div>
					<fieldset class="mt-3">
						<legend class="admin-label">{$_('Angebote')} *</legend>
						{#if data.bookableOffers.length === 0}
							<p class="admin-hint">
								{$_('Kein aktives Angebot mit Dauer – zuerst in Prismic ein «Angebot» erfassen.')}
							</p>
						{:else}
							<div class="flex flex-wrap gap-x-4 gap-y-1">
								{#each data.bookableOffers as offer, i}
									<label class="flex items-center gap-2 text-sm">
										<input
											type="checkbox"
											name="angebot"
											value={offer.uid}
											class="admin-checkbox"
											checked={data.bookableOffers.length === 1 && i === 0}
										/>
										{offer.titel} <span class="admin-muted">({offer.dauer} min)</span>
									</label>
								{/each}
							</div>
						{/if}
					</fieldset>
					<div class="mt-4 flex gap-3">
						<button type="submit" class="admin-btn admin-btn-primary admin-btn-sm"
							>{$_('Hinzufügen')}</button
						>
						<button
							type="button"
							class="admin-btn admin-btn-sm"
							on:click={() => (showAddSlot = false)}>{$_('Abbrechen')}</button
						>
					</div>
				</form>
			{/if}
			{#if data.freeTotal === 0}
				<p class="admin-empty">{$_('Keine freien Termine.')}</p>
				{#if data.freeSlotHints.length}
					<!-- Why: missing or contradictory entries in Prismic (src/lib/terminDiagnose.js) -->
					<div class="admin-notice admin-notice-warn mt-3">
						<p class="m-0 mb-2 font-semibold">{$_('Mögliche Ursachen in Prismic')}:</p>
						<ul class="m-0 pl-5">
							{#each data.freeSlotHints as hint}
								{#each hint.problems as problem}
									<li>
										{#if hint.label}<span class="font-semibold">{hint.label}</span>:
										{/if}{formatProblem($_(problem.key), problem.params)}
									</li>
								{/each}
							{/each}
						</ul>
					</div>
				{/if}
			{:else}
				<form method="POST" action="?/cancelSelected" on:submit={confirmBulkCancel}>
					<div class="mb-3 flex flex-wrap items-center gap-3">
						<button
							type="submit"
							disabled={!someFreeSelected}
							class="admin-btn admin-btn-warn admin-btn-sm"
						>
							{$_('Ausgewählte sperren')} ({selectedFreeSlots.length})
						</button>
						<button
							type="button"
							on:click={toggleMobileSelectionMode}
							class="admin-btn admin-btn-sm"
							class:admin-btn-toggle-on={mobileSelectionMode}
						>
							{$_(mobileSelectionMode ? 'Auswahlmodus beenden' : 'Bereich auswählen')}
						</button>
						<span class="admin-muted text-xs">
							{#if mobileSelectionMode && mobileRangeStartIndex === null}
								{$_('Startpunkt antippen')}
							{:else if mobileSelectionMode}
								{$_('Endpunkt antippen')}
							{:else}
								{someFreeSelected
									? `${selectedFreeSlots.length} ${$_('ausgewählt')}`
									: $_('Keine Auswahl')}
							{/if}
						</span>
					</div>
					{#if freeSlots.some((s) => s.online !== undefined)}
						<p class="admin-muted mb-2 text-xs">
							{$_(
								'Arbeitstage mit «Lücken füllen»: Die Website bietet nur die Zeiten mit «online» an, die blassen kannst du hier für Kunden buchen. Zeiten ohne Markierung (Arbeitstage ohne «Lücken füllen») werden alle online angeboten.'
							)}
						</p>
					{/if}
					<div class="admin-table-wrap">
						<table class="admin-table">
							<thead>
								<tr>
									<th>
										<input
											type="checkbox"
											class="admin-checkbox"
											aria-label={$_('Alle freien Termine auswählen')}
											checked={allFreeSelected}
											on:change={(e) => toggleAllFreeSlots(e.currentTarget.checked)}
										/>
									</th>
									{#each ['', 'Datum', 'Von–Bis', 'Titel', 'Dauer', 'Zeitzone'] as col}
										<th>{col ? $_(col) : ''}</th>
									{/each}
								</tr>
								<!-- Column filters -->
								<tr>
									<th></th>
									<th>
										{#if isFiltered}
											<button type="button" class="admin-link text-xs" on:click={resetFilters}
												>{$_('Filter zurücksetzen')}</button
											>
										{/if}
									</th>
									<th>
										<input
											type="date"
											class="admin-input admin-input-sm"
											min={todayIso}
											aria-label={$_('Nach Datum filtern')}
											bind:value={filterDate}
											on:change={onDateFilterChange}
										/>
									</th>
									<th></th>
									<th>
										<select
											class="admin-input admin-input-sm"
											aria-label={$_('Nach Titel filtern')}
											bind:value={filterOffer}
											on:change={onFilterChange}
										>
											<option value="">{$_('Alle')}</option>
											{#each offerTitles as title}
												<option value={title}>{title}</option>
											{/each}
										</select>
									</th>
									<th></th>
									<th></th>
								</tr>
							</thead>
							<tbody>
								{#if visibleSlots.length === 0}
									<tr>
										<td colspan="7" class="admin-empty">{$_('Keine Termine für diesen Filter.')}</td
										>
									</tr>
								{/if}
								{#each visibleSlots as s, i (s.id)}
									{#if i === 0 || visibleSlots[i - 1].datum.slice(0, 7) !== s.datum.slice(0, 7)}
										<tr class="admin-group-row">
											<th colspan="7" scope="colgroup">{monthLabel(s.datum)}</th>
										</tr>
									{/if}
									<tr
										data-slot-date={s.datum}
										class:admin-row-selected={mobileSelectionMode && mobileRangeStartIndex === i}
									>
										<td class="nowrap">
											<input
												type="checkbox"
												class="admin-checkbox"
												name="slotId"
												value={s.id}
												aria-label={tr('Termin {titel} auswählen', { titel: s.titel })}
												bind:group={selectedFreeSlots}
												on:click={(e) => onFreeSlotClick(e, i)}
												on:keydown={(e) => onFreeSlotKeydown(e, i)}
												on:change={() => onFreeSlotChange(i)}
											/>
										</td>
										<td class="nowrap">
											<button
												type="button"
												class="admin-link text-xs"
												on:click={() => openBooking(s)}>{$_('Für Kunde buchen')}</button
											>
											·
											<form
												method="POST"
												action="?/cancel"
												class="inline"
												on:submit|preventDefault={(e) => confirmCancel(e, s.titel)}
											>
												<input type="hidden" name="id" value={s.id} />
												<button type="submit" class="admin-link-warn text-xs"
													>{$_('Sperren')}</button
												>
											</form>
											{#if s.adminSlotId}
												·
												<form
													method="POST"
													action="?/deleteSlot"
													class="inline"
													on:submit|preventDefault={(e) => confirmRemove(e, s.titel)}
												>
													<input type="hidden" name="adminSlotId" value={s.adminSlotId} />
													<button type="submit" class="admin-link-danger text-xs"
														>{$_('Entfernen')}</button
													>
												</form>
											{/if}
										</td>
										<td class="nowrap">{formatDateWithWeekday(s.datum, null)}</td>
										<td class="nowrap" class:admin-muted={s.online === false}>
											{fmtTimeRange(s.uhrzeit, s.endzeit)}
											{#if s.online}
												<span
													class="admin-badge admin-badge-green ml-1 text-xs"
													title={$_('Wird auf der Website angeboten (Lücken füllen)')}
													>{$_('online')}</span
												>
											{/if}
										</td>
										<td>{s.titel}</td>
										<td class="nowrap">{s.sessionLaenge ? s.sessionLaenge + ' min' : '–'}</td>
										<td class="admin-muted">{s.zeitzone}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
					<div bind:this={sentinel} class="mt-3 text-center">
						{#if freeLoading}
							<p class="admin-muted text-xs" role="status">{$_('Termine werden geladen…')}</p>
						{:else if freeHasMore}
							{#if freeError}
								<p class="admin-notice admin-notice-error">
									{$_('Termine konnten nicht geladen werden.')}
								</p>
							{/if}
							<button type="button" class="admin-btn admin-btn-sm" on:click={() => loadFreeSlots()}
								>{$_('Weitere Termine laden')}</button
							>
						{:else}
							<p class="admin-empty">{$_('Keine weiteren Termine.')}</p>
						{/if}
					</div>
				</form>
			{/if}
		</details>
	</section>

	<!-- Gesperrte Termine -->
	{#if data.cancelledSlots.length > 0}
		<section class="admin-card">
			<details bind:open={openBlocked}>
				<summary class="cursor-pointer">
					<h2 class="admin-card-title admin-muted inline">
						{$_('Gesperrte Termine')}
						<span class="admin-count">({data.cancelledSlots.length})</span>
					</h2>
				</summary>
				<div class="mt-3">
					<AdminBulkActions
						selectedIds={selectedCancelled}
						actions={cancelledBulkActions}
						formAction="?/bulk"
						on:done={() => (selectedCancelled = [])}
					/>
				</div>
				<div class="admin-table-wrap">
					<table class="admin-table admin-table-muted">
						<thead>
							<tr>
								<th class="w-8">
									<AdminSelectBox bind:selected={selectedCancelled} ids={cancelledIds} />
								</th>
								{#each ['Datum', 'Von–Bis', 'Titel', 'Dauer', ''] as col}
									<th>{col ? $_(col) : ''}</th>
								{/each}
							</tr>
						</thead>
						<tbody>
							{#each data.cancelledSlots as s}
								<tr>
									<td>
										<AdminSelectBox bind:selected={selectedCancelled} value={s.id} />
									</td>
									<td class="nowrap line-through">{formatDateWithWeekday(s.datum, null)}</td>
									<td class="nowrap line-through">{fmtTimeRange(s.uhrzeit, s.endzeit)}</td>
									<td class="line-through">{s.titel}</td>
									<td class="nowrap">{s.sessionLaenge ? s.sessionLaenge + ' min' : '–'}</td>
									<td>
										<form method="POST" action="?/uncancel">
											<input type="hidden" name="id" value={s.id} />
											<button type="submit" class="admin-link-success text-xs"
												>{$_('Freigeben')}</button
											>
										</form>
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</details>
		</section>
	{/if}

	<!-- Vergangene Buchungen: closed, loads its first block when opened -->
	{#if data.pastBookingCount > 0}
		<section class="admin-card">
			<details bind:open={openPast} on:toggle={onPastToggle}>
				<summary class="cursor-pointer">
					<h2 class="admin-card-title admin-muted inline">
						{$_('Vergangene Buchungen')}
						<span class="admin-count">({data.pastBookingCount})</span>
					</h2>
				</summary>
				<p class="admin-hint mb-4 mt-3">
					{$_(
						'Termine, die vorbei sind, der letzte zuoberst. Abgesagte und stornierte Buchungen sind nicht enthalten.'
					)}
				</p>
				{#if pastBookings.length}
					<div class="admin-table-wrap">
						<table class="admin-table">
							<thead>
								<tr>
									{#each ['Termin', 'Titel', 'Ort', 'Name', 'E-Mail', 'Quelle', 'Rechnung'] as col}
										<th>{$_(col)}</th>
									{/each}
								</tr>
							</thead>
							<tbody>
								{#each pastBookings as b (b.terminId)}
									<tr>
										<td class="nowrap">{fmtDate(b.datum, b.uhrzeit, b.endzeit)}</td>
										<td>{b.titel || b.terminId}</td>
										<td class="admin-muted">{b.video ? $_('Video-Termin') : b.ortName || '–'}</td>
										<td>
											{b.name ?? '–'}
											{#if b.telefon}<br /><span class="admin-muted text-xs">{b.telefon}</span>{/if}
										</td>
										<td>{b.email ?? '–'}</td>
										<td class="nowrap">
											{#if b.source === 'admin'}
												<span class="admin-badge admin-badge-purple">{$_('Betreiber')}</span>
											{:else}
												<span class="admin-muted text-xs">{$_('Online')}</span>
											{/if}
										</td>
										<td class="nowrap">
											{#if b.invoiceNumber}
												<span class="admin-mono text-xs">{b.invoiceNumber}</span>
											{:else if b.invoicePending}
												<span class="admin-badge admin-badge-yellow text-xs"
													>{$_('Wird nach dem Termin gesendet')}</span
												>
											{:else}
												<span class="admin-muted">–</span>
											{/if}
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{/if}
				<div class="mt-3 text-center">
					{#if pastLoading}
						<p class="admin-muted text-xs" role="status">{$_('Buchungen werden geladen…')}</p>
					{:else if pastError}
						<p class="admin-notice admin-notice-error">
							{$_('Buchungen konnten nicht geladen werden.')}
						</p>
						<button type="button" class="admin-btn admin-btn-sm" on:click={loadPastBookings}
							>{$_('Erneut versuchen')}</button
						>
					{:else if pastHasMore && pastBookings.length}
						<button type="button" class="admin-btn admin-btn-sm" on:click={loadPastBookings}
							>{formatProblem($_('Weitere Buchungen laden ({n} von {total})'), {
								n: pastBookings.length,
								total: data.pastBookingCount
							})}</button
						>
					{/if}
				</div>
			</details>
		</section>
	{/if}

	{#if bookingSlot}
		<!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
		<div class="admin-modal-backdrop" on:click|self={closeBooking}>
			<form
				method="POST"
				action="?/bookForCustomer"
				class="admin-modal max-w-md"
				on:submit={() => (actionLoading = true)}
			>
				<h2 class="mb-1">{$_('Für Kunde buchen')}</h2>
				<p class="admin-hint mb-4">
					{bookingSlot.titel} · {fmtDate(
						bookingSlot.datum,
						bookingSlot.uhrzeit,
						bookingSlot.endzeit
					)}
				</p>
				{#if form?.bookError}
					<p class="admin-notice admin-notice-error">{$_(form.bookError)}</p>
				{/if}
				<input type="hidden" name="id" value={bookingSlot.id} />
				<div class="space-y-3">
					<div>
						<label class="admin-label" for="book-name">{$_('Name')} *</label>
						<input id="book-name" name="name" class="admin-input admin-input-sm" required />
					</div>
					<div>
						<label class="admin-label" for="book-email">{$_('E-Mail')}</label>
						<input
							id="book-email"
							name="email"
							type="email"
							class="admin-input admin-input-sm"
							bind:value={bookingEmail}
						/>
						<p class="admin-hint">
							{$_('Für Bestätigung und Erinnerung; leer = keine E-Mails')}
						</p>
					</div>
					<div>
						<label class="admin-label" for="book-telefon">{$_('Telefon')}</label>
						<input id="book-telefon" name="telefon" type="tel" class="admin-input admin-input-sm" />
					</div>
					<label class="flex items-center gap-2 text-sm">
						<input
							type="checkbox"
							name="sendConfirmation"
							class="admin-checkbox"
							disabled={!bookingEmail.trim()}
						/>
						{$_('Bestätigung per E-Mail senden')}
					</label>
				</div>
				<div class="mt-6 flex justify-end gap-3">
					<button type="button" class="admin-btn admin-btn-sm" on:click={closeBooking}
						>{$_('Abbrechen')}</button
					>
					<button type="submit" class="admin-btn admin-btn-primary admin-btn-sm"
						>{$_('Buchen')}</button
					>
				</div>
			</form>
		</div>
	{/if}

	{#if actionLoading}
		<div class="admin-loading-overlay">
			<div class="admin-loading-spinner"></div>
		</div>
	{/if}
</div>
