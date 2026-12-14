<script lang="ts">
	/**
	 * Signature for the employment contract (Assistenz › Arbeitsvertrag), entirely in the browser:
	 * - «Foto»: choose a photo/scan → rotate, drag a crop rectangle, remove the paper background
	 *   (light pixels transparent, adjustable) → preview on paper
	 * - «Zeichnen»: sign with mouse or finger
	 * Result: trimmed PNG with transparent background → `?/unterschrift` (field `datei`).
	 */
	import { browser } from '$app/environment';
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '@sveltejs/kit';
	import { _ } from '$lib/stores/i18n';

	/** Signature already stored → button text «Ersetzen» */
	export let replace = false;

	const MAX_SOURCE = 2000; // longest side of the working image (px)
	const MAX_OUTPUT_W = 1200;
	const VIEW_W = 640; // max display width of the editing canvas

	let mode: 'foto' | 'zeichnen' = 'foto';
	let error = '';
	let saving = false;

	// ── Photo ──────────────────────────────────────────────────────────
	let image: HTMLImageElement | null = null;
	let rotation = 0; // 0 | 90 | 180 | 270
	/** Rotated working image */
	let source: HTMLCanvasElement | null = null;
	/** Crop in source pixels */
	let crop = { x: 0, y: 0, w: 0, h: 0 };
	let removeBackground = true;
	/** Sensitivity: higher = more of the light background becomes transparent */
	let strength = 50;
	let viewCanvas: HTMLCanvasElement;
	let fileInput: HTMLInputElement;
	let previewCanvas: HTMLCanvasElement;
	let scale = 1; // source px → display px

	function onFile(event: Event) {
		error = '';
		const file = (event.currentTarget as HTMLInputElement).files?.[0];
		if (!file) return;
		const url = URL.createObjectURL(file);
		const img = new Image();
		img.onload = () => {
			image = img;
			rotation = 0;
			buildSource();
			URL.revokeObjectURL(url);
		};
		img.onerror = () => {
			error = 'Das Bild kann nicht geöffnet werden. Bitte als JPG oder PNG speichern.';
			URL.revokeObjectURL(url);
		};
		img.src = url;
	}

	function buildSource() {
		if (!image) return;
		const f = Math.min(1, MAX_SOURCE / Math.max(image.naturalWidth, image.naturalHeight));
		const w = Math.round(image.naturalWidth * f);
		const h = Math.round(image.naturalHeight * f);
		const turned = rotation % 180 !== 0;
		const c = document.createElement('canvas');
		c.width = turned ? h : w;
		c.height = turned ? w : h;
		const ctx = c.getContext('2d')!;
		ctx.translate(c.width / 2, c.height / 2);
		ctx.rotate((rotation * Math.PI) / 180);
		ctx.drawImage(image, -w / 2, -h / 2, w, h);
		source = c;
		crop = { x: 0, y: 0, w: c.width, h: c.height };
		requestAnimationFrame(() => {
			drawView();
			drawPreview();
		});
	}

	function rotate(delta: number) {
		rotation = (rotation + delta + 360) % 360;
		buildSource();
	}

	function drawView() {
		if (!source || !viewCanvas) return;
		scale = Math.min(1, VIEW_W / source.width, 480 / source.height);
		viewCanvas.width = Math.round(source.width * scale);
		viewCanvas.height = Math.round(source.height * scale);
		const ctx = viewCanvas.getContext('2d')!;
		ctx.drawImage(source, 0, 0, viewCanvas.width, viewCanvas.height);
		// Dim everything outside the crop, frame the crop
		const r = { x: crop.x * scale, y: crop.y * scale, w: crop.w * scale, h: crop.h * scale };
		ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
		ctx.fillRect(0, 0, viewCanvas.width, r.y);
		ctx.fillRect(0, r.y + r.h, viewCanvas.width, viewCanvas.height - r.y - r.h);
		ctx.fillRect(0, r.y, r.x, r.h);
		ctx.fillRect(r.x + r.w, r.y, viewCanvas.width - r.x - r.w, r.h);
		ctx.strokeStyle = '#2563eb';
		ctx.lineWidth = 2;
		ctx.setLineDash([6, 4]);
		ctx.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
	}

	// Drag a new crop rectangle
	let dragStart: { x: number; y: number } | null = null;
	function pointerPos(event: PointerEvent) {
		const rect = viewCanvas.getBoundingClientRect();
		const k = viewCanvas.width / rect.width; // CSS size may differ (mobile)
		const x = Math.max(0, Math.min(viewCanvas.width, (event.clientX - rect.left) * k));
		const y = Math.max(0, Math.min(viewCanvas.height, (event.clientY - rect.top) * k));
		return { x: x / scale, y: y / scale };
	}
	function cropDown(event: PointerEvent) {
		viewCanvas.setPointerCapture(event.pointerId);
		dragStart = pointerPos(event);
	}
	function cropMove(event: PointerEvent) {
		if (!dragStart) return;
		const p = pointerPos(event);
		crop = {
			x: Math.min(dragStart.x, p.x),
			y: Math.min(dragStart.y, p.y),
			w: Math.abs(p.x - dragStart.x),
			h: Math.abs(p.y - dragStart.y)
		};
		drawView();
	}
	function cropUp() {
		if (!dragStart || !source) return;
		dragStart = null;
		// A click without dragging → whole image again
		if (crop.w < 10 || crop.h < 10) crop = { x: 0, y: 0, w: source.width, h: source.height };
		drawView();
		drawPreview();
	}
	function resetCrop() {
		if (!source) return;
		crop = { x: 0, y: 0, w: source.width, h: source.height };
		drawView();
		drawPreview();
	}

	/** Cropped photo with the paper made transparent */
	function processedPhoto(): HTMLCanvasElement | null {
		if (!source || crop.w < 1 || crop.h < 1) return null;
		const c = document.createElement('canvas');
		c.width = Math.round(crop.w);
		c.height = Math.round(crop.h);
		const ctx = c.getContext('2d', { willReadFrequently: true })!;
		ctx.drawImage(source, crop.x, crop.y, crop.w, crop.h, 0, 0, c.width, c.height);
		if (!removeBackground) return c;

		const img = ctx.getImageData(0, 0, c.width, c.height);
		const d = img.data;
		const lum = new Uint8Array(d.length / 4);
		const histogram = new Uint32Array(256);
		for (let i = 0; i < lum.length; i++) {
			const l = Math.round(0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]);
			lum[i] = l;
			histogram[l]++;
		}
		// Paper = typical brightness of most pixels (median); ink is clearly darker
		let count = 0;
		let paper = 255;
		for (let l = 0; l < 256; l++) {
			count += histogram[l];
			if (count >= lum.length / 2) {
				paper = l;
				break;
			}
		}
		const threshold = paper - 10 - (100 - strength) * 0.8; // lighter than this → transparent
		const solid = threshold - 40; // darker than this → fully opaque
		for (let i = 0; i < lum.length; i++) {
			const l = lum[i];
			const alpha = l >= threshold ? 0 : l <= solid ? 1 : (threshold - l) / (threshold - solid);
			// Ink becomes a clear dark tone, keeping a hint of its colour (blue pen stays blue-ish)
			d[i * 4] = Math.round(d[i * 4] * 0.35);
			d[i * 4 + 1] = Math.round(d[i * 4 + 1] * 0.35);
			d[i * 4 + 2] = Math.round(d[i * 4 + 2] * 0.45);
			d[i * 4 + 3] = Math.round(alpha * 255);
		}
		ctx.putImageData(img, 0, 0);
		return c;
	}

	// ── Drawing ────────────────────────────────────────────────────────
	let drawCanvas: HTMLCanvasElement;
	let drawn = false;
	let lastPoint: { x: number; y: number } | null = null;

	function setupDraw() {
		if (!drawCanvas) return;
		drawCanvas.width = 900;
		drawCanvas.height = 300;
		drawn = false;
		drawPreview();
	}
	function drawPos(event: PointerEvent) {
		const rect = drawCanvas.getBoundingClientRect();
		return {
			x: ((event.clientX - rect.left) * drawCanvas.width) / rect.width,
			y: ((event.clientY - rect.top) * drawCanvas.height) / rect.height
		};
	}
	function drawDown(event: PointerEvent) {
		drawCanvas.setPointerCapture(event.pointerId);
		lastPoint = drawPos(event);
	}
	function drawMove(event: PointerEvent) {
		if (!lastPoint) return;
		const p = drawPos(event);
		const ctx = drawCanvas.getContext('2d')!;
		ctx.strokeStyle = '#1a2340';
		ctx.lineWidth = 5;
		ctx.lineCap = 'round';
		ctx.lineJoin = 'round';
		ctx.beginPath();
		ctx.moveTo(lastPoint.x, lastPoint.y);
		ctx.lineTo(p.x, p.y);
		ctx.stroke();
		lastPoint = p;
		drawn = true;
	}
	function drawUp() {
		lastPoint = null;
		drawPreview();
	}

	// ── Result ─────────────────────────────────────────────────────────

	/** Removes transparent margins and limits the width */
	function trimmed(c: HTMLCanvasElement): HTMLCanvasElement | null {
		const ctx = c.getContext('2d', { willReadFrequently: true })!;
		const d = ctx.getImageData(0, 0, c.width, c.height).data;
		let minX = c.width,
			minY = c.height,
			maxX = -1,
			maxY = -1;
		for (let y = 0; y < c.height; y++) {
			for (let x = 0; x < c.width; x++) {
				if (d[(y * c.width + x) * 4 + 3] > 24) {
					if (x < minX) minX = x;
					if (x > maxX) maxX = x;
					if (y < minY) minY = y;
					if (y > maxY) maxY = y;
				}
			}
		}
		if (maxX < 0) return null;
		const pad = 6;
		minX = Math.max(0, minX - pad);
		minY = Math.max(0, minY - pad);
		maxX = Math.min(c.width - 1, maxX + pad);
		maxY = Math.min(c.height - 1, maxY + pad);
		const w = maxX - minX + 1;
		const h = maxY - minY + 1;
		const f = Math.min(1, MAX_OUTPUT_W / w);
		const out = document.createElement('canvas');
		out.width = Math.round(w * f);
		out.height = Math.round(h * f);
		out.getContext('2d')!.drawImage(c, minX, minY, w, h, 0, 0, out.width, out.height);
		return out;
	}

	function result(): HTMLCanvasElement | null {
		if (mode === 'zeichnen') return drawn ? trimmed(drawCanvas) : null;
		const photo = processedPhoto();
		return photo && (removeBackground ? trimmed(photo) : photo);
	}

	/** Preview on «paper», as small as in the contract */
	function drawPreview() {
		if (!previewCanvas) return;
		const ctx = previewCanvas.getContext('2d')!;
		ctx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
		const r = result();
		if (r) {
			const f = Math.min((previewCanvas.width - 20) / r.width, 70 / r.height);
			ctx.drawImage(r, 10, 80 - r.height * f, r.width * f, r.height * f);
		}
		ctx.strokeStyle = '#1f2530';
		ctx.lineWidth = 1;
		ctx.beginPath();
		ctx.moveTo(10, 82.5);
		ctx.lineTo(previewCanvas.width - 10, 82.5);
		ctx.stroke();
	}

	$: if (source) (removeBackground, strength, drawPreview());
	$: if (browser && mode)
		requestAnimationFrame(() => (mode === 'zeichnen' ? setupDraw() : drawPreview()));

	$: canSave = mode === 'zeichnen' ? drawn : !!source;

	const submit: SubmitFunction = async ({ formData, cancel }) => {
		error = '';
		const canvas = result();
		if (!canvas) {
			error = 'Keine Unterschrift erkannt. Ausschnitt oder Regler anpassen.';
			cancel();
			return;
		}
		const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
		if (!blob) {
			cancel();
			return;
		}
		formData.set('datei', new File([blob], 'unterschrift.png', { type: 'image/png' }));
		saving = true;
		return async ({ update, result: res }) => {
			saving = false;
			if (res.type === 'failure') error = String(res.data?.error ?? 'Speichern fehlgeschlagen.');
			else if (res.type === 'error') error = 'Speichern fehlgeschlagen.';
			if (res.type === 'success') {
				if (fileInput) fileInput.value = '';
				image = null;
				source = null;
				if (mode === 'zeichnen') setupDraw();
			}
			await update();
		};
	};
</script>

<div class="admin-tabs" role="tablist">
	<button
		type="button"
		role="tab"
		aria-selected={mode === 'foto'}
		class="admin-tab"
		class:is-active={mode === 'foto'}
		on:click={() => (mode = 'foto')}>{$_('Foto oder Scan')}</button
	>
	<button
		type="button"
		role="tab"
		aria-selected={mode === 'zeichnen'}
		class="admin-tab"
		class:is-active={mode === 'zeichnen'}
		on:click={() => (mode = 'zeichnen')}>{$_('Mit Maus oder Finger')}</button
	>
</div>

{#if mode === 'foto'}
	<input
		bind:this={fileInput}
		type="file"
		accept="image/*"
		on:change={onFile}
		class="admin-input"
		aria-label={$_('Foto oder Scan')}
	/>
	<p class="admin-hint">
		{$_(
			'Auf weissem Papier unterschreiben und fotografieren. Danach drehen, Ausschnitt mit der Maus aufziehen und den Hintergrund entfernen.'
		)}
	</p>
	{#if source}
		<div class="mt-3 flex flex-wrap items-center gap-2">
			<button type="button" class="admin-btn admin-btn-sm" on:click={() => rotate(-90)}
				>↺ {$_('Nach links drehen')}</button
			>
			<button type="button" class="admin-btn admin-btn-sm" on:click={() => rotate(90)}
				>↻ {$_('Nach rechts drehen')}</button
			>
			<button type="button" class="admin-btn admin-btn-sm" on:click={resetCrop}
				>{$_('Ganzes Bild')}</button
			>
		</div>
		<p class="admin-hint">
			{$_('Ausschnitt: mit der Maus oder dem Finger ein Rechteck um die Unterschrift ziehen.')}
		</p>
		<canvas
			bind:this={viewCanvas}
			class="signature-canvas mt-2"
			on:pointerdown={cropDown}
			on:pointermove={cropMove}
			on:pointerup={cropUp}
			on:pointercancel={cropUp}
		></canvas>
		<div class="mt-3 flex flex-wrap items-center gap-4">
			<label class="flex items-center gap-2">
				<input type="checkbox" bind:checked={removeBackground} />
				{$_('Hintergrund entfernen')}
			</label>
			{#if removeBackground}
				<label class="flex items-center gap-2">
					{$_('Stärke')}
					<input type="range" min="0" max="100" bind:value={strength} />
				</label>
			{/if}
		</div>
	{/if}
{:else}
	<p class="admin-hint">{$_('Im Feld unterschreiben. Auf dem Handy geht es am besten quer.')}</p>
	<canvas
		bind:this={drawCanvas}
		class="signature-canvas signature-pad"
		on:pointerdown={drawDown}
		on:pointermove={drawMove}
		on:pointerup={drawUp}
		on:pointercancel={drawUp}
	></canvas>
	<div class="mt-2">
		<button type="button" class="admin-btn admin-btn-sm" on:click={setupDraw}
			>{$_('Neu beginnen')}</button
		>
	</div>
{/if}

{#if canSave}
	<p class="admin-label mt-4">{$_('Vorschau im Vertrag')}</p>
{/if}
<canvas
	bind:this={previewCanvas}
	width="300"
	height="95"
	class="signature-preview"
	hidden={!canSave}
></canvas>

{#if error}
	<p class="admin-notice admin-notice-error mt-3">{$_(error)}</p>
{/if}

<form
	method="POST"
	action="?/unterschrift"
	enctype="multipart/form-data"
	use:enhance={submit}
	class="mt-4"
>
	<button type="submit" class="admin-btn admin-btn-dark" disabled={!canSave || saving}
		>{replace ? $_('Unterschrift ersetzen') : $_('Unterschrift speichern')}</button
	>
</form>

<style>
	/* Editing surfaces on light paper, also in dark mode */
	.signature-canvas {
		display: block;
		max-width: 100%;
		touch-action: none; /* dragging must not scroll the page */
		cursor: crosshair;
		background: var(--admin-paper);
		border: 1px solid var(--admin-border-strong);
	}
	.signature-pad {
		width: 100%;
		max-width: 600px;
		aspect-ratio: 3 / 1;
	}
	.signature-preview[hidden] {
		display: none;
	}
	.signature-preview {
		display: block;
		background: var(--admin-paper);
		border: 1px solid var(--admin-border);
	}
</style>
