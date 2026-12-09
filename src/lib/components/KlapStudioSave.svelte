<script lang="ts" context="module">
	export type StudioSaveState = 'idle' | 'saving' | 'saved' | 'auth' | 'error' | 'nothing';

	/** POST to a design endpoint (admin session cookie) → button state + response data */
	export async function postDesign(
		url: string,
		body: unknown
	): Promise<{ state: StudioSaveState; data: Record<string, unknown> }> {
		try {
			const response = await fetch(url, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(body)
			});
			const data = await response.json().catch(() => ({}));
			if (response.status === 401) return { state: 'auth', data };
			return { state: response.ok ? 'saved' : 'error', data };
		} catch {
			return { state: 'error', data: {} };
		}
	}
</script>

<script lang="ts">
	// «In Prismic speichern» of the Design Studio (KlapStudio) — same button in every section
	import { _ } from '$lib/stores/i18n';

	export let state: StudioSaveState = 'idle';
	export let disabled = false;
</script>

<button class="save-theme-btn" on:click disabled={disabled || state === 'saving'}>
	{state === 'saving'
		? $_('Speichert …')
		: state === 'saved'
			? $_('In Prismic gespeichert')
			: state === 'auth'
				? $_('Bitte zuerst unter /admin anmelden')
				: state === 'error'
					? $_('Speichern fehlgeschlagen')
					: state === 'nothing'
						? $_('Keine Änderungen')
						: $_('In Prismic speichern')}
</button>

<style>
	/* Same look as the panel buttons (KlapStudio .slice-btn) */
	.save-theme-btn {
		width: 100%;
		margin-top: 0.25rem;
		font-family: inherit;
		font-size: 0.7rem;
		padding: 0.4rem 0.5rem;
		border-radius: 0.3rem;
		border: 1px solid rgba(255, 255, 255, 0.3);
		background: rgba(255, 255, 255, 0.08);
		color: rgba(255, 255, 255, 0.85);
		cursor: pointer;
		transition: all 0.15s;
	}
	.save-theme-btn:hover:not(:disabled) {
		background: rgba(255, 255, 255, 0.16);
		color: #fff;
	}
	.save-theme-btn:disabled {
		opacity: 0.5;
		cursor: default;
	}
</style>
