<script lang="ts">
	/**
	 * Design Studio › all design fields of one content element (slice), generated from its model:
	 * colours, switches, selects, numbers. Changes are previewed via sliceOverrides (SliceZone
	 * renders the slice with them) and saved field by field to the page document.
	 */
	import { onDestroy } from 'svelte';
	import { _ } from '$lib/stores/i18n';
	import { sliceOverrides } from '$lib/stores/designPreview';
	import { designFields, type DesignField } from '$lib/utils/sliceModels';
	import { hoverAreaOfField, hoverPreview } from '$lib/utils/studioHover';
	import KlapStudioSave, { postDesign, type StudioSaveState } from './KlapStudioSave.svelte';

	export let slice: {
		id: string;
		slice_type: string;
		variation: string;
		primary: Record<string, unknown>;
	};
	/** Page document of the slice (null = not saveable, e.g. slice of another document) */
	export let documentId: string | null;
	/** Colour sketch open → show which colour fields it drives */
	export let sketch = false;

	/** Slider ranges for known number fields (others: free number input) */
	const RANGES: Record<string, [number, number, number]> = {
		text_zoom_desktop: [50, 300, 5],
		text_zoom_mobile: [50, 300, 5],
		blob_scale: [50, 150, 1],
		blob_position_x: [0, 100, 1],
		blob_position_y: [0, 100, 1],
		blob_rotation: [-180, 180, 1],
		gradient_opacity_1: [0, 1, 0.01],
		gradient_opacity_2: [0, 1, 0.01],
		gradient_stop_1: [0, 100, 1],
		gradient_stop_2: [0, 100, 1],
		wave_height: [8, 160, 1],
		wave_count: [1, 8, 1],
		image_width: [20, 80, 1]
	};

	let fields: DesignField[] = [];
	let loading = true;
	let filter = '';
	/** Changed values (field → value), null = field emptied */
	let changes: Record<string, unknown> = {};
	let saveState: StudioSaveState = 'idle';

	$: load(slice.slice_type, slice.variation);
	async function load(type: string, variation: string) {
		loading = true;
		fields = await designFields(type, variation);
		const colorKeys = fields.filter((f) => f.type === 'Color').map((f) => f.key);
		sketchBg = guess(colorKeys, BG_GUESSES, (k) => /bg|hintergrund/.test(k));
		sketchText = guess(
			colorKeys.filter((k) => k !== sketchBg),
			TEXT_GUESSES,
			(k) => !/bg|hintergrund|hover|border|line|overlay/.test(k)
		);
		loading = false;
	}

	// Colour sketch targets: which colour field gets the background / the text colour
	const BG_GUESSES = [
		'bg_color',
		'hintergrundfarbe',
		'body_bg_color',
		'card_bg_color',
		'karten_bg'
	];
	const TEXT_GUESSES = ['text_color', 'color', 'body_color'];
	let sketchBg = '';
	let sketchText = '';
	function guess(keys: string[], preferred: string[], fallback: (key: string) => boolean): string {
		return preferred.find((k) => keys.includes(k)) ?? keys.find(fallback) ?? '';
	}
	$: colorFields = fields.filter((f) => f.type === 'Color');

	$: shownFields = filter.trim()
		? fields.filter((f) =>
				`${f.label} ${f.key}`.toLowerCase().includes(filter.trim().toLowerCase())
			)
		: fields;

	const original = (key: string) => slice.primary?.[key] ?? null;
	const current = (key: string, all: Record<string, unknown>) =>
		key in all ? all[key] : original(key);

	// Re-rendering on every colour-picker/sketch step would be too much: at most every 100 ms
	// (throttle, so the preview follows the mouse instead of waiting for a pause)
	let timer: ReturnType<typeof setTimeout> | undefined;
	function applyPreview() {
		if (timer) return;
		timer = setTimeout(() => {
			timer = undefined;
			sliceOverrides.update((all) => {
				const next = { ...all };
				if (Object.keys(changes).length) next[slice.id] = { ...changes };
				else delete next[slice.id];
				return next;
			});
		}, 100);
	}

	function set(key: string, value: unknown) {
		const next = { ...changes };
		if (value === original(key)) delete next[key];
		else next[key] = value;
		changes = next;
		saveState = 'idle';
		applyPreview();
	}

	/** Colours from the colour sketch: into the chosen background / text colour field */
	export function applyColors(bg: string, text: string) {
		if (sketchBg) set(sketchBg, bg);
		if (sketchText) set(sketchText, text);
	}

	function numberValue(event: Event): number | null {
		const raw = (event.target as HTMLInputElement).value.trim();
		if (raw === '') return null;
		const n = Number(raw);
		return Number.isFinite(n) ? n : null;
	}

	async function save() {
		if (!documentId) return;
		if (!Object.keys(changes).length) {
			saveState = 'nothing';
			return;
		}
		saveState = 'saving';
		saveState = (
			await postDesign('/api/design-slice', {
				documentId,
				sliceId: slice.id,
				fields: changes
			})
		).state;
	}

	function resetAll() {
		changes = {};
		saveState = 'idle';
		applyPreview();
	}

	onDestroy(() => {
		clearTimeout(timer);
		sliceOverrides.update((all) => {
			const next = { ...all };
			delete next[slice.id];
			return next;
		});
	});
</script>

{#if loading}
	<p class="hint">{$_('Lädt …')}</p>
{:else if !fields.length}
	<p class="hint">{$_('Dieses Inhalts-Element hat keine Gestaltungsfelder.')}</p>
{:else}
	{#if sketch}
		<div class="sketch-targets">
			{#if colorFields.length}
				<label>
					<span>{$_('Farbsketch X → Hintergrund')}</span>
					<select class="studio-select" bind:value={sketchBg}>
						<option value="">– {$_('nicht ändern')}</option>
						{#each colorFields as field (field.key)}
							<option value={field.key}>{field.label}</option>
						{/each}
					</select>
				</label>
				<label>
					<span>{$_('Farbsketch Y → Schrift')}</span>
					<select class="studio-select" bind:value={sketchText}>
						<option value="">– {$_('nicht ändern')}</option>
						{#each colorFields as field (field.key)}
							<option value={field.key}>{field.label}</option>
						{/each}
					</select>
				</label>
			{:else}
				<p class="hint">{$_('Dieses Inhalts-Element hat keine Farbfelder für den Farbsketch.')}</p>
			{/if}
		</div>
	{/if}

	{#if fields.length > 8}
		<input
			class="studio-filter"
			type="search"
			bind:value={filter}
			placeholder={$_('Feld suchen …')}
			aria-label={$_('Feld suchen …')}
		/>
	{/if}

	{#each shownFields as field (field.key)}
		{@const value = current(field.key, changes)}
		<div
			class="field"
			class:changed={field.key in changes}
			use:hoverPreview={hoverAreaOfField(field.key)}
		>
			<div class="field-head">
				<span class="field-label" title={field.key}>{field.label}</span>
				{#if field.key in changes}
					<button
						class="reset"
						on:click={() => set(field.key, original(field.key))}
						title={$_('Zurücksetzen')}>↺</button
					>
				{/if}
			</div>

			{#if field.type === 'Color'}
				<div class="color-wrap">
					<input
						type="color"
						value={typeof value === 'string' && value ? value : '#000000'}
						class:empty={!value}
						on:input={(e) => set(field.key, e.currentTarget.value)}
					/>
					<code>{value || $_('Standard')}</code>
					{#if value}
						<button class="reset" on:click={() => set(field.key, null)} title={$_('Leeren')}
							>∅</button
						>
					{/if}
				</div>
			{:else if field.type === 'Boolean'}
				<label class="switch">
					<input
						type="checkbox"
						checked={value === null ? field.defaultValue === true : value === true}
						on:change={(e) => set(field.key, e.currentTarget.checked)}
					/>
					<span>{(value ?? field.defaultValue) === true ? $_('Ja') : $_('Nein')}</span>
				</label>
			{:else if field.type === 'Select'}
				<select
					class="studio-select"
					value={value ?? ''}
					on:change={(e) => set(field.key, e.currentTarget.value || null)}
				>
					<option value=""
						>– {field.defaultValue ? String(field.defaultValue) : $_('Standard')}</option
					>
					{#each field.options ?? [] as option}
						<option value={option}>{option}</option>
					{/each}
				</select>
			{:else if RANGES[field.key]}
				<div class="range-wrap">
					<input
						type="range"
						min={RANGES[field.key][0]}
						max={RANGES[field.key][1]}
						step={RANGES[field.key][2]}
						value={value ?? field.placeholder ?? RANGES[field.key][0]}
						on:input={(e) => set(field.key, numberValue(e))}
					/>
					<code>{value ?? '–'}</code>
				</div>
			{:else}
				<input
					class="studio-number"
					type="number"
					value={value ?? ''}
					placeholder={field.placeholder ?? ''}
					on:change={(e) => set(field.key, numberValue(e))}
				/>
			{/if}
		</div>
	{/each}

	{#if Object.keys(changes).length}
		<button class="reset-all" on:click={resetAll}
			>↺ {$_('Alle Änderungen verwerfen')} ({Object.keys(changes).length})</button
		>
	{/if}
	{#if documentId}
		<KlapStudioSave state={saveState} on:click={save} />
	{:else}
		<p class="hint">
			{$_('Dieses Inhalts-Element gehört nicht zum Seiten-Dokument – nicht speicherbar.')}
		</p>
	{/if}
{/if}

<style>
	.hint {
		margin: 0;
		font-size: 0.65rem;
		color: rgba(255, 255, 255, 0.5);
	}
	.studio-filter,
	.studio-number,
	.studio-select {
		width: 100%;
		font-family: inherit;
		font-size: 0.7rem;
		padding: 0.3rem 0.4rem;
		border-radius: 0.3rem;
		border: 1px solid rgba(255, 255, 255, 0.2);
		background: rgba(255, 255, 255, 0.06);
		color: #fff;
	}
	.studio-select option {
		color: #000;
	}
	.sketch-targets {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		padding: 0.5rem;
		border: 1px solid rgba(240, 192, 64, 0.4);
		border-radius: 0.375rem;
	}
	.sketch-targets label {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		font-size: 0.65rem;
		color: rgba(255, 255, 255, 0.7);
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		padding-left: 0.5rem;
		border-left: 2px solid transparent;
	}
	.field.changed {
		border-left-color: #f0c040;
	}
	.field-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}
	.field-label {
		font-size: 0.68rem;
		color: rgba(255, 255, 255, 0.7);
	}
	.color-wrap,
	.range-wrap,
	.switch {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		font-size: 0.68rem;
	}
	.range-wrap input {
		flex: 1;
	}
	.color-wrap input[type='color'] {
		width: 2rem;
		height: 1.5rem;
		padding: 0;
		border: none;
		background: none;
		cursor: pointer;
	}
	.color-wrap input.empty {
		opacity: 0.35;
	}
	code {
		font-size: 0.65rem;
		color: rgba(255, 255, 255, 0.6);
	}
	.reset,
	.reset-all {
		font-family: inherit;
		font-size: 0.7rem;
		background: none;
		border: 1px solid rgba(255, 255, 255, 0.2);
		border-radius: 0.25rem;
		color: rgba(255, 255, 255, 0.75);
		cursor: pointer;
		padding: 0 0.35rem;
	}
	.reset-all {
		padding: 0.3rem 0.5rem;
	}
	.reset:hover,
	.reset-all:hover {
		color: #fff;
		border-color: rgba(255, 255, 255, 0.5);
	}
</style>
