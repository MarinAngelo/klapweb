<script lang="ts">
	import type { ActionData, PageData } from './$types';
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '@sveltejs/kit';
	import AdminHeader from '$lib/components/admin/AdminHeader.svelte';
	import { _ } from '$lib/stores/i18n';

	export let data: PageData;
	export let form: ActionData;

	// Labels = i18n keys
	const STATUSES = [
		{ id: 'neu', label: 'Neu' },
		{ id: 'in_arbeit', label: 'In Arbeit' },
		{ id: 'erledigt', label: 'Erledigt' },
		{ id: 'storniert', label: 'Storniert' }
	] as const;

	/** Hint after the last status change (e.g. «Rechnung erstellt …») */
	let hint: string | null = null;

	const fmtDate = (iso: string) =>
		new Date(iso).toLocaleString('de-CH', {
			day: '2-digit',
			month: '2-digit',
			year: 'numeric',
			hour: '2-digit',
			minute: '2-digit'
		});
	const fmtAmount = (n: number) =>
		new Intl.NumberFormat('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
			n
		);

	// Completion mail of a first package order: draft to edit before «Erledigt»
	type Draft = {
		id: string;
		to: string;
		subject: string;
		text: string;
		cmsUrl: string;
		cmsUsername: string;
		cmsPassword: string;
		withInvoice: boolean;
		/** Order already «Erledigt» → send again */
		resend: boolean;
		/** First package order → CMS access fields */
		cms: boolean;
	};
	let draft: Draft | null = null;
	let draftError = '';
	let draftBusy = false;

	async function openDraft(order: (typeof data.orders)[0]) {
		draftError = '';
		const resp = await fetch(`/admin/bestellungen/entwurf?id=${encodeURIComponent(order.id)}`);
		if (!resp.ok) {
			alert($_('Entwurf konnte nicht erstellt werden'));
			return;
		}
		const d = (await resp.json()) as Omit<Draft, 'id' | 'cmsPassword'>;
		draft = { ...d, id: order.id, cmsPassword: '' };
	}

	const handleComplete: SubmitFunction = () => {
		draftBusy = true;
		draftError = '';
		return async ({ result, update }) => {
			draftBusy = false;
			if (result.type === 'success') {
				hint = (result.data as { hint?: string | null } | undefined)?.hint ?? null;
				draft = null;
				await update({ reset: false });
			} else {
				draftError = $_('Konnte nicht gespeichert werden');
			}
		};
	};

	function confirmStatus(event: Event, order: (typeof data.orders)[0]) {
		const select = event.currentTarget as HTMLSelectElement;
		const next = select.value;
		if (next === 'erledigt' && order.needsCompletion) {
			select.value = order.status;
			openDraft(order);
			return;
		}
		const message =
			next === 'erledigt' && !order.invoiceId
				? order.paymentMethod === 'bar'
					? $_('Bestellung erledigt: Quittung (offen) erstellen?')
					: $_('Bestellung erledigt: Rechnung erstellen und an den Kunden senden?')
				: next === 'storniert' && order.invoiceId
					? $_('Bestellung stornieren? Eine offene Rechnung wird ebenfalls storniert.')
					: null;
		if (message && !confirm(message)) {
			select.value = order.status;
			return;
		}
		select.form?.requestSubmit();
	}

	const handleStatus: SubmitFunction = () => {
		hint = null;
		return async ({ result, update }) => {
			if (result.type === 'failure' || result.type === 'error') {
				alert($_('Konnte nicht gespeichert werden'));
			} else if (result.type === 'success') {
				hint = (result.data as { hint?: string | null } | undefined)?.hint ?? null;
			}
			await update({ reset: false });
		};
	};
</script>

<svelte:head><title>{$_('Bestellungen')}</title></svelte:head>

<div class="admin-container">
	<AdminHeader title={$_('Bestellungen')} count={data.total} />

	<p class="admin-intro">
		{$_(
			'Eingegangene Bestellungen aus dem Online-Shop (gegen Rechnung und bar). Den Bestellstatus setzt du hier, den Zahlungsstatus in den Rechnungen.'
		)}
	</p>

	{#if data.loadError}
		<p class="admin-notice admin-notice-error admin-mono">{$_('Fehler')}: {data.loadError}</p>
	{/if}
	{#if form?.error}
		<p class="admin-notice admin-notice-error">{$_(form.error)}</p>
	{/if}
	{#if hint}
		<p class="admin-notice admin-notice-ok">✓ {$_(hint)}</p>
	{/if}

	<!-- Filter by order status -->
	<nav class="mb-4 flex flex-wrap gap-2" aria-label={$_('Bestellstatus')}>
		<a href="?" class="admin-btn" class:admin-btn-primary={!data.status}>
			{$_('Alle')} ({data.total})
		</a>
		{#each STATUSES as s}
			<a href="?status={s.id}" class="admin-btn" class:admin-btn-primary={data.status === s.id}>
				{$_(s.label)} ({data.counts[s.id] ?? 0})
			</a>
		{/each}
	</nav>

	<section class="admin-card">
		{#if data.orders.length === 0}
			<p class="admin-empty">{$_('Noch keine Einträge.')}</p>
		{:else}
			<div class="admin-table-wrap">
				<table class="admin-table">
					<thead>
						<tr>
							<th>{$_('Datum')}</th>
							<th>{$_('Kunde')}</th>
							<th>{$_('Bestellung')}</th>
							<th>{$_('Projektname')}</th>
							<th class="text-right">{$_('Total')}</th>
							<th>{$_('Zahlung')}</th>
							<th>{$_('Bestellstatus')}</th>
						</tr>
					</thead>
					<tbody>
						{#each data.orders as order (order.id)}
							<tr>
								<td class="nowrap admin-muted">{fmtDate(order.date)}</td>
								<td>
									<div>{order.name || '–'}</div>
									{#if order.firma}<div class="admin-muted text-xs">{order.firma}</div>{/if}
									{#if order.email}
										<a href="mailto:{order.email}" class="admin-muted text-xs">{order.email}</a>
									{/if}
									{#if order.address}<div class="admin-muted text-xs">{order.address}</div>{/if}
									{#if order.tel}<div class="admin-muted text-xs">{order.tel}</div>{/if}
								</td>
								<td>
									<ul class="m-0 list-none p-0">
										{#each order.items as item}
											<li>{item.quantity > 1 ? `${item.quantity} × ` : ''}{item.description}</li>
										{/each}
									</ul>
									<div class="admin-muted text-xs">{order.orderNumber}</div>
								</td>
								<td>
									{#if order.invoiceId}
										{order.project || '–'}
									{:else}
										<form method="POST" action="?/setProject" use:enhance={handleStatus}>
											<input type="hidden" name="id" value={order.id} />
											<input
												name="project"
												value={order.project}
												placeholder={$_('z. B. Domainname')}
												aria-label={$_('Projektname')}
												class="admin-input admin-input-sm"
												on:change={(e) => e.currentTarget.form?.requestSubmit()}
											/>
										</form>
									{/if}
								</td>
								<td class="nowrap text-right tabular-nums">
									{order.currency}
									{fmtAmount(order.total)}
								</td>
								<td class="nowrap">
									<div>{order.paymentMethod === 'bar' ? $_('Bar') : $_('Rechnung')}</div>
									{#if order.invoiceId}
										<a
											href="/admin/rechnungen/pdf/{order.invoiceId}"
											target="_blank"
											rel="noopener"
											class="text-xs">{order.invoiceNumber}</a
										>
										{#if order.paymentStatus}
											<span
												class="admin-badge"
												class:admin-badge-green={order.paymentStatus === 'bezahlt'}
												class:admin-badge-yellow={order.paymentStatus === 'offen' ||
													order.paymentStatus === 'gemahnt'}
												class:admin-badge-red={order.paymentStatus === 'storniert'}
												>{$_(order.paymentStatus)}</span
											>
										{/if}
									{:else}
										<span class="admin-muted text-xs">{$_('Rechnung bei «Erledigt»')}</span>
									{/if}
								</td>
								<td>
									<form method="POST" action="?/setStatus" use:enhance={handleStatus}>
										<input type="hidden" name="id" value={order.id} />
										<select
											name="status"
											value={order.status}
											on:change={(e) => confirmStatus(e, order)}
											aria-label={$_('Bestellstatus')}
											class="admin-input admin-input-sm"
											disabled={order.allowed.length < 2}
										>
											{#each STATUSES as s}
												{#if order.allowed.includes(s.id)}
													<option value={s.id}>{$_(s.label)}</option>
												{/if}
											{/each}
										</select>
									</form>
									{#if order.status === 'erledigt' && order.email}
										<button
											type="button"
											class="admin-link mt-1 text-xs"
											on:click={() => openDraft(order)}
										>
											{$_('Mail erneut senden')}
										</button>
									{/if}
									{#if order.mailsSent.length}
										<div class="admin-muted text-xs">
											{$_('Gesendet')}: {fmtDate(order.mailsSent[order.mailsSent.length - 1])}{order
												.mailsSent.length > 1
												? ` (${order.mailsSent.length}×)`
												: ''}
										</div>
									{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</section>
</div>

{#if draft}
	<!-- Completion mail (first package order): edit, add CMS access, then «Erledigt» -->
	<!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
	<div class="admin admin-modal-backdrop min-h-0" on:click={() => (draft = null)}>
		<div class="admin-modal" role="dialog" aria-modal="true" on:click|stopPropagation>
			<h2 class="mb-1">{draft.resend ? $_('E-Mail erneut senden') : $_('Abschluss-Mail')}</h2>
			<p class="admin-hint mb-4">
				{$_('An')}: {draft.to} ·
				{draft.withInvoice
					? draft.resend
						? $_('Die bestehende Rechnung wird angehängt.')
						: $_('Die Rechnung wird erstellt und angehängt.')
					: $_('Ohne Rechnung im Anhang.')}
			</p>
			<form
				method="POST"
				action={draft.resend ? '?/resend' : '?/complete'}
				use:enhance={handleComplete}
				class="grid gap-3"
			>
				<input type="hidden" name="id" value={draft.id} />
				{#if draft.cms}
					<div class="grid gap-3 sm:grid-cols-3">
						<label class="admin-label"
							>{$_('CMS-URL')}
							<input name="cmsUrl" bind:value={draft.cmsUrl} class="admin-input" />
						</label>
						<label class="admin-label"
							>{$_('Benutzername')}
							<input name="cmsUsername" bind:value={draft.cmsUsername} class="admin-input" />
						</label>
						<label class="admin-label"
							>{$_('Passwort')}
							<input
								name="cmsPassword"
								bind:value={draft.cmsPassword}
								autocomplete="off"
								class="admin-input"
							/>
						</label>
					</div>
					<p class="admin-hint m-0">
						{$_(
							'CMS-URL und Benutzername werden beim Kunden gespeichert, das Passwort nicht. Im Text werden {{CMS-URL}}, {{CMS-Benutzername}}, {{CMS-Passwort}} und {{Rechnungsnummer}} beim Senden ersetzt.'
						)}
					</p>
				{/if}
				<label class="admin-label"
					>{$_('Betreff')}
					<input name="subject" bind:value={draft.subject} required class="admin-input" />
				</label>
				<label class="admin-label"
					>{$_('Text')}
					<textarea name="text" bind:value={draft.text} required rows="14" class="admin-input"
					></textarea>
				</label>
				{#if draftError}<p class="admin-notice admin-notice-error">{draftError}</p>{/if}
				<div class="flex flex-wrap gap-2">
					<button type="submit" disabled={draftBusy} class="admin-btn admin-btn-primary">
						{draftBusy
							? $_('Wird gesendet …')
							: draft.resend
								? $_('Erneut senden')
								: draft.withInvoice
									? $_('Rechnung erstellen und senden')
									: $_('Erledigt und senden')}
					</button>
					<button type="button" class="admin-btn" on:click={() => (draft = null)}>
						{$_('Abbrechen')}
					</button>
				</div>
			</form>
		</div>
	</div>
{/if}
