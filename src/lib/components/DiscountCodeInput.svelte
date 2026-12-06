<script lang="ts">
	/**
	 * Discount code input («Rabatt-Code») — shared by the checkout summary and the appointment
	 * booking (Formular, summary step). Checks via /api/validate-code; the booking/invoice server
	 * recalculates the price itself. Hidden when no codes exist (settings › Rechnungen).
	 */
	import { onMount } from 'svelte';
	import { _ } from '$lib/stores/i18n';

	/** Applied code ('' = none) and its percentage */
	export let code = '';
	export let percent = 0;

	let input = '';
	let loading = false;
	let error: string | null = null;
	let active = false;

	onMount(async () => {
		try {
			const r = await fetch('/api/validate-code');
			active = r.ok && (await r.json()).active === true;
		} catch {
			active = false;
		}
	});

	async function apply() {
		const value = input.trim();
		if (!value) return;
		loading = true;
		error = null;
		try {
			const resp = await fetch('/api/validate-code', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ code: value })
			});
			if (resp.ok) {
				const result = await resp.json();
				code = result.code ?? value;
				percent = result.discount;
			} else {
				code = '';
				percent = 0;
				error = resp.status === 410 ? 'Abgelaufener Rabatt-Code.' : 'Ungültiger Rabatt-Code.';
			}
		} catch {
			error = 'Verbindungsfehler bei Code-Prüfung.';
		} finally {
			loading = false;
		}
	}

	function remove() {
		code = '';
		percent = 0;
		input = '';
		error = null;
	}
</script>

{#if active || code}
	<div class="mt-4">
		{#if code}
			<div class="flex items-center gap-3">
				<span class="text-sm text-page">
					{$_('Code angewendet:')} «{code}» -{percent}%
				</span>
				<button type="button" class="text-xs underline text-muted" on:click={remove}>
					{$_('Entfernen')}
				</button>
			</div>
		{:else}
			<div class="flex items-end gap-2">
				<input
					type="text"
					bind:value={input}
					placeholder={$_('Rabatt-Code')}
					aria-label={$_('Rabatt-Code')}
					class="p-2 border-b focus:border-b-2 focus:outline-none focus:ring-0 text-sm bg-page-bg text-page border-page w-40"
					on:keydown={(e) => {
						if (e.key === 'Enter') {
							e.preventDefault();
							apply();
						}
					}}
				/>
				<button
					type="button"
					class="scope-border-strong text-sm px-3 py-1 border"
					disabled={loading || !input.trim()}
					on:click={apply}
				>
					{loading ? '…' : $_('Anwenden')}
				</button>
			</div>
			{#if error}
				<p class="text-xs mt-1 text-red-600" role="alert">{$_(error)}</p>
			{/if}
		{/if}
	</div>
{/if}
