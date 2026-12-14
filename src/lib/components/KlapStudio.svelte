<script lang="ts">
	import { _ } from '$lib/stores/i18n';
	import { onMount, onDestroy } from 'svelte';
	import P5Canvas from '$lib/components/P5Canvas.svelte';
	import { textBgColorSketch } from '$lib/sketches/text-bg-color';
	import { theme } from '$lib/stores/theme';
	import { page } from '$app/stores';
	import { designPreview } from '$lib/stores/designPreview';
	import KlapStudioSave, { postDesign, type StudioSaveState } from './KlapStudioSave.svelte';
	import KlapStudioSliceFields from './KlapStudioSliceFields.svelte';
	import { presetFontNames, presetFontUrls } from '$lib/utils/presetFonts';
	import { renderableSlices } from '$lib/utils/renderableSlices';
	import { PAGE_GUTTERS, pageGutter } from '$lib/utils/pageGutter';
	import {
		ALL_HOVER_AREAS,
		hoverAreaOfField,
		hoverPreview,
		studioHoverAuto
	} from '$lib/utils/studioHover';

	export let open = false;

	function getCssVar(key: string): string {
		return getComputedStyle(document.documentElement).getPropertyValue(key).trim() || '#000000';
	}

	// ── Page-level colors ──────────────────────────────────────────────────────
	let bgColor = '#000000';
	let textColor = '#000000';
	let sectionBgActive = false;
	let sketchActive = false;
	let sketchMode: 'dark' | 'light' = 'light';

	const sketch = textBgColorSketch(
		(bg, text) => {
			if (activeItem) {
				// Content element selected: colours go to its colour fields (chosen in the element panel)
				sliceFields?.applyColors(bg, text);
			} else if (activeFrame) {
				// Header/footer selected: background + text colour of the frame
				frameBgColor = bg;
				frameTextColor = text;
				setPreview('BgColor', bg);
				setPreview('Color', text);
			} else {
				// Nothing selected: page colours
				document.documentElement.style.setProperty('--page-bg-color', bg);
				document.documentElement.style.setProperty('--page-color', text);
				bgColor = bg;
				textColor = text;
				theme.update((t) => ({ ...t, pageBgColor: bg, pageColor: text }));
				markPage('page_bg_color', bg);
				markPage('page_color', text);
				if (sectionBgActive) setSectionBgStyle(bg);
			}
		},
		() => sketchMode
	);

	onMount(() => {
		bgColor = $theme.pageBgColor || getCssVar('--page-bg-color');
		textColor = $theme.pageColor || getCssVar('--page-color');
	});

	$: if (open) {
		bgColor = $theme.pageBgColor || getCssVar('--page-bg-color');
		textColor = $theme.pageColor || getCssVar('--page-color');
		readPageColors();
		gutterOption =
			pageChanges.page_gutter ?? (($page.data.prismicTheme as any)?.data?.page_gutter || '');
		buildSliceList();
	}

	const savedBgColors = new Map<HTMLElement, string>();

	function setSectionBgStyle(color: string) {
		document.querySelectorAll<HTMLElement>('[data-collapsible]').forEach((el) => {
			if (!savedBgColors.has(el)) {
				savedBgColors.set(el, el.style.getPropertyValue('background-color'));
			}
			el.style.setProperty('background-color', color, 'important');
		});
	}

	function clearSectionBgStyle() {
		savedBgColors.forEach((original, el) => {
			el.style.removeProperty('background-color');
			if (original) el.style.setProperty('background-color', original);
		});
		savedBgColors.clear();
	}

	function setBg(e: Event) {
		bgColor = (e.target as HTMLInputElement).value;
		document.documentElement.style.setProperty('--page-bg-color', bgColor);
		theme.update((t) => ({ ...t, pageBgColor: bgColor }));
		markPage('page_bg_color', bgColor);
		if (sectionBgActive) setSectionBgStyle(bgColor);
	}

	function setText(e: Event) {
		textColor = (e.target as HTMLInputElement).value;
		document.documentElement.style.setProperty('--page-color', textColor);
		theme.update((t) => ({ ...t, pageColor: textColor }));
		markPage('page_color', textColor);
	}

	function toggleSectionBg() {
		sectionBgActive = !sectionBgActive;
		if (sectionBgActive) setSectionBgStyle(bgColor);
		else clearSectionBgStyle();
	}

	// ── Content elements (slices) ─────────────────────────────────────────────
	type SliceItem = {
		slice: { id: string; slice_type: string; variation: string; primary: Record<string, unknown> };
		label: string;
		/** n-th slice of this type on the page (→ DOM element) */
		occurrence: number;
	};
	let sliceItems: SliceItem[] = [];
	let activeSliceId: string | null = null;
	let sliceFields: KlapStudioSliceFields | undefined;
	$: activeItem = sliceItems.find((item) => item.slice.id === activeSliceId) ?? null;
	/** Page document the slices belong to (save target) */
	$: pageDocumentId = (($page.data.page as any)?.id as string | undefined) ?? null;
	// Header + footer share one editor (only one of them is selected at a time)
	type Frame = 'header' | 'footer';
	let headerElement: HTMLElement | null = null;
	let footerElement: HTMLElement | null = null;
	let activeFrame: Frame | null = null;
	let curveEnabled = false;
	let curveHeight = 32;
	let curveAmplitude = 16;
	let curveWaves = 1;
	let curveStart = '0';
	let frameSaveState: StudioSaveState = 'idle';
	/** Curve values when the frame was selected (save sends only changed ones) */
	let curveInitial: Record<string, boolean | number | string> = {};
	/** Prismic theme field of the curve: header bottom edge, footer top edge */
	const CURVE_FIELD: Record<Frame, string> = {
		header: 'header_bottom_curve',
		footer: 'footer_top_curve'
	};
	// Changed values per section (only these are written to Prismic)
	let pageChanges: Record<string, string> = {};
	let pageSaveState: StudioSaveState = 'idle';
	let pageFontHint = false;
	function markPage(field: string, value: string) {
		pageChanges = { ...pageChanges, [field]: value };
		pageSaveState = 'idle';
	}
	let frameBgColor = '#000000';
	let frameTextColor = '#000000';
	let frameLinkColor = '#000000';
	let frameLinkHoverColor = '#000000';

	// Further page colours of the theme (links + buttons, each with hover), previewed via CSS variables
	const PAGE_COLORS = [
		{ field: 'page_link_color', cssVar: '--page-link-color', label: 'Linkfarbe' },
		{
			field: 'page_link_hover_color',
			cssVar: '--page-link-hover-color',
			label: 'Linkfarbe wenn Maus darüber'
		},
		{
			field: 'page_button_color',
			cssVar: '--page-button-color',
			label: 'Schaltflächen-Schriftfarbe'
		},
		{
			field: 'page_button_bg_color',
			cssVar: '--page-button-bg-color',
			label: 'Schaltflächen-Hintergrundfarbe'
		},
		{
			field: 'page_button_hover_color',
			cssVar: '--page-button-hover-color',
			label: 'Schaltflächen-Schriftfarbe wenn Maus darüber'
		},
		{
			field: 'page_button_hover_bg_color',
			cssVar: '--page-button-hover-bg-color',
			label: 'Schaltflächen-Hintergrundfarbe wenn Maus darüber'
		}
	] as const;
	let pageColorValues: Record<string, string> = {};

	// Side margin of the content (theme «Seitenrand»), '' = standard
	let gutterOption = '';
	function setGutter(event: Event) {
		gutterOption = (event.target as HTMLSelectElement).value;
		document.documentElement.style.setProperty('--page-gutter', pageGutter(gutterOption));
		markPage('page_gutter', gutterOption);
	}

	/** CSS colour value → #rrggbb ('' = none/transparent/unknown) */
	function hexColor(value: string): string {
		const v = value.trim();
		if (/^#[0-9a-f]{6}$/i.test(v)) return v.toLowerCase();
		if (/^#[0-9a-f]{3}$/i.test(v))
			return ('#' + [...v.slice(1)].map((c) => c + c).join('')).toLowerCase();
		return rgbToHex(v) ?? '';
	}

	function readPageColors() {
		const style = getComputedStyle(document.documentElement);
		pageColorValues = Object.fromEntries(
			PAGE_COLORS.map(({ field, cssVar }) => [
				field,
				pageChanges[field] ?? hexColor(style.getPropertyValue(cssVar))
			])
		);
	}

	function setPageColor(field: string, cssVar: string, value: string) {
		pageColorValues = { ...pageColorValues, [field]: value };
		document.documentElement.style.setProperty(cssVar, value);
		markPage(field, value);
	}
	// Font cycle (standard font of the page)
	let currentFontIndex = -1;

	function cycleFont(dir: number) {
		currentFontIndex = (currentFontIndex + dir + presetFontNames.length) % presetFontNames.length;
		const name = presetFontNames[currentFontIndex];
		const url = presetFontUrls[name];
		if (url && !document.querySelector(`link[href="${url}"]`)) {
			const link = document.createElement('link');
			link.rel = 'stylesheet';
			link.href = url;
			document.head.appendChild(link);
		}
		markPage('preset_font', name);
		document.documentElement.style.setProperty('--page-font', `'${name}', sans-serif`);
		// Erzwinge Schriftwechsel auch im Header (überschreibt CMS-Font temporär)
		// Header-Container überschreiben (Navigation etc.)
		const headerEl = document.querySelector('.smart-header');
		if (headerEl) {
			headerEl.setAttribute(
				'style',
				(headerEl.getAttribute('style') || '') +
					`; font-family: var(--page-font), sans-serif !important;`
			);
		}
		// Logo-Titel und Untertitel explizit überschreiben (span mit font-family aus CMS)
		document.querySelectorAll('.logo span').forEach((el) => {
			el.setAttribute(
				'style',
				(el.getAttribute('style') || '').replace(/font-family:[^;]+;?/g, '') +
					'font-family: var(--page-font), sans-serif !important;'
			);
		});
	}

	function formatSliceType(type: string): string {
		return type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
	}

	function buildSliceList() {
		headerElement = document.querySelector<HTMLElement>('[data-design-element="header"]');
		footerElement = document.querySelector<HTMLElement>('[data-design-element="footer"]');
		const slices = renderableSlices(($page.data.page as any)?.data?.slices) as SliceItem['slice'][];
		const counts: Record<string, number> = {};
		const totals: Record<string, number> = {};
		for (const slice of slices) totals[slice.slice_type] = (totals[slice.slice_type] ?? 0) + 1;
		sliceItems = slices
			.filter((slice) => slice.id)
			.map((slice) => {
				const type = slice.slice_type;
				counts[type] = (counts[type] ?? 0) + 1;
				const variation = slice.variation !== 'default' ? ` · ${slice.variation}` : '';
				const suffix = totals[type] > 1 ? ` #${counts[type]}` : '';
				return {
					slice,
					label: formatSliceType(type) + variation + suffix,
					occurrence: counts[type] - 1
				};
			});
		// Previously selected slice no longer on the page → deselect
		if (activeSliceId && !sliceItems.some((item) => item.slice.id === activeSliceId)) {
			activeSliceId = null;
		}
		if (activeFrame && !(activeFrame === 'header' ? headerElement : footerElement)) {
			activeFrame = null;
		}
	}

	/** DOM element of a slice: n-th top-level element of its type in <main> */
	function sliceElement(item: SliceItem): HTMLElement | null {
		const main = document.querySelector('main');
		if (!main) return null;
		return (
			Array.from(
				main.querySelectorAll<HTMLElement>(`[data-slice-type="${item.slice.slice_type}"]`)
			).filter((node) => !node.parentElement?.closest('[data-slice-type]'))[item.occurrence] ?? null
		);
	}

	function rgbToHex(rgb: string): string | null {
		if (!rgb || rgb === 'transparent') return null;
		const m = rgb.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
		if (!m) return null;
		return '#' + [m[1], m[2], m[3]].map((n) => parseInt(n).toString(16).padStart(2, '0')).join('');
	}

	function selectSlice(item: SliceItem) {
		if (activeFrame) restoreFrame();
		activeFrame = null;
		activeSliceId = item.slice.id;
		sliceElement(item)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
	}

	// Preview via the designPreview store (Header/Footer render it) — the curve works even when it
	// is still switched off in Prismic (then there is no curve element to change directly).
	// Store keys follow the frame: headerBgColor/footerBgColor, headerCurve/footerCurve …
	function setPreview(key: string, value: unknown) {
		frameSaveState = 'idle';
		designPreview.update((p) => ({ ...p, [`${activeFrame}${key}`]: value }));
	}

	function updateCurve() {
		curveAmplitude = Math.min(curveHeight, Math.max(0, curveAmplitude));
		curveWaves = Math.min(8, Math.max(1, curveWaves));
		setPreview('Curve', curveEnabled);
		setPreview('CurveHeight', curveHeight);
		setPreview('CurveAmplitude', curveAmplitude);
		setPreview('CurveWaves', curveWaves);
		setPreview('CurveStart', curveStart);
	}

	function selectFrame(frame: Frame) {
		const element = frame === 'header' ? headerElement : footerElement;
		if (!element) return;
		activeSliceId = null;
		activeFrame = frame;
		frameSaveState = 'idle';
		// Header selected → fully opaque (also over a banner)
		designPreview.set(frame === 'header' ? { headerSelected: true } : {});
		// Current values: Prismic theme, else theme store (CSS variables can be empty)
		const themeData = ($page.data.prismicTheme as any)?.data ?? {};
		const toHex = (value: string | undefined) =>
			(value && (value.startsWith('#') ? value.slice(0, 7) : rgbToHex(value))) || '#000000';
		if (frame === 'header') {
			frameBgColor = toHex(themeData.header_bg_color || $theme.headerBgColor);
			frameTextColor = toHex($theme.headerColor);
			frameLinkColor = toHex(themeData.header_link_color || $theme.headerLinkColor);
			frameLinkHoverColor = toHex(themeData.header_link_hover_color || $theme.headerLinkHoverColor);
			curveEnabled = themeData.header_bottom_curve === true;
			curveHeight = Number(themeData.header_bottom_curve_height) || 32;
			curveAmplitude = Number(themeData.header_bottom_curve_amplitude ?? 16);
			curveWaves = Number(themeData.header_bottom_curve_waves) || 1;
			curveStart = themeData.header_bottom_curve_start || '0';
		} else {
			// Theme store holds the resolved footer values (incl. fallbacks of themeUpdater)
			frameBgColor = toHex($theme.footerBgColor || getCssVar('--footer-bg-color'));
			frameTextColor = toHex($theme.footerColor || getCssVar('--footer-color'));
			frameLinkColor = toHex($theme.footerLinkColor || getCssVar('--footer-link-color'));
			frameLinkHoverColor = toHex(
				$theme.footerLinkHoverColor || getCssVar('--footer-link-hover-color')
			);
			curveEnabled = $theme.footerTopCurve === true;
			curveHeight = Number($theme.footerTopCurveHeight) || 32;
			curveAmplitude = Number($theme.footerTopCurveAmplitude ?? 16);
			curveWaves = Number($theme.footerTopCurveWaves) || 1;
			curveStart = $theme.footerTopCurveStart || '0';
			element.scrollIntoView({ behavior: 'smooth', block: 'end' });
		}
		curveInitial = currentCurve();
	}

	/** Curve values as Prismic fields of the selected frame */
	function currentCurve(): Record<string, boolean | number | string> {
		const curve = activeFrame ? CURVE_FIELD[activeFrame] : '';
		return {
			[curve]: curveEnabled,
			[`${curve}_height`]: curveHeight,
			[`${curve}_amplitude`]: curveAmplitude,
			[`${curve}_waves`]: curveWaves,
			[`${curve}_start`]: curveStart
		};
	}

	function restoreFrame() {
		designPreview.set({});
	}

	function deselectFrame() {
		restoreFrame();
		activeFrame = null;
	}

	function setFrameBgColor(event: Event) {
		frameBgColor = (event.target as HTMLInputElement).value;
		setPreview('BgColor', frameBgColor);
	}

	function setFrameTextColor(event: Event) {
		frameTextColor = (event.target as HTMLInputElement).value;
		setPreview('Color', frameTextColor);
	}

	function setFrameLinkColor(event: Event) {
		frameLinkColor = (event.target as HTMLInputElement).value;
		setPreview('LinkColor', frameLinkColor);
	}

	function setFrameLinkHoverColor(event: Event) {
		frameLinkHoverColor = (event.target as HTMLInputElement).value;
		setPreview('LinkHoverColor', frameLinkHoverColor);
	}

	function setCurveEnabled(event: Event) {
		curveEnabled = (event.target as HTMLInputElement).checked;
		updateCurve();
	}

	function setCurveHeight(event: Event) {
		curveHeight = Number((event.target as HTMLInputElement).value);
		updateCurve();
	}

	function setCurveAmplitude(event: Event) {
		curveAmplitude = Number((event.target as HTMLInputElement).value);
		updateCurve();
	}

	function setCurveWaves(event: Event) {
		curveWaves = Number((event.target as HTMLInputElement).value);
		updateCurve();
	}

	function setCurveStart(event: Event) {
		curveStart = (event.target as HTMLSelectElement).value;
		updateCurve();
	}

	/** Header or footer → active theme */
	async function saveFrameTheme() {
		if (!activeFrame) return;
		const frame = activeFrame;
		const preview = $designPreview as Record<string, unknown>;
		// Only what changed since selecting (like the page section) — no theme write without a change
		const values: Record<string, unknown> = Object.fromEntries(
			Object.entries(currentCurve()).filter(([field, value]) => curveInitial[field] !== value)
		);
		// Colours only when changed in the panel (a fallback value must never land in Prismic)
		const bg = preview[`${frame}BgColor`];
		if (bg) {
			values[`${frame}_bg_color`] = bg;
			// Curve has the footer colour (as in the preview), even if Prismic had its own curve colour
			if (frame === 'footer') values.footer_top_curve_color = bg;
		}
		if (preview[`${frame}Color`]) values[`${frame}_color`] = preview[`${frame}Color`];
		if (preview[`${frame}LinkColor`]) values[`${frame}_link_color`] = preview[`${frame}LinkColor`];
		if (preview[`${frame}LinkHoverColor`]) {
			values[`${frame}_link_hover_color`] = preview[`${frame}LinkHoverColor`];
		}
		if (!Object.keys(values).length) {
			frameSaveState = 'nothing';
			return;
		}
		frameSaveState = 'saving';
		// Authorised by the admin session cookie (log in under /admin first)
		frameSaveState = (await postDesign('/api/design-theme', values)).state;
	}

	/** Page colours + standard font → active theme */
	async function savePageTheme() {
		if (!Object.keys(pageChanges).length) {
			pageSaveState = 'nothing';
			return;
		}
		pageSaveState = 'saving';
		const { state, data } = await postDesign('/api/design-theme', pageChanges);
		pageSaveState = state;
		pageFontHint = state === 'saved' && data.fontDocumentWins === true;
	}

	function deselectSlice() {
		activeSliceId = null;
	}

	function clearSliceStyles() {
		if (activeFrame) restoreFrame();
		activeFrame = null;
		activeSliceId = null;
	}

	// ── Hover preview (mouse can't be on the link and in the panel at once) ───────
	let hoverPinned = false;
	$: hoverAreas = open ? (hoverPinned ? ALL_HOVER_AREAS.join(' ') : $studioHoverAuto) : '';
	$: if (typeof document !== 'undefined') {
		if (hoverAreas) document.documentElement.dataset.studioHover = hoverAreas;
		else delete document.documentElement.dataset.studioHover;
	}

	// ── Copy helper ────────────────────────────────────────────────────────────
	let copiedField: string | null = null;
	function copy(value: string, field: string) {
		navigator.clipboard.writeText(value);
		copiedField = field;
		setTimeout(() => (copiedField = null), 1200);
	}

	// ── Cleanup ────────────────────────────────────────────────────────────────
	$: if (!open) {
		clearSectionBgStyle();
		clearSliceStyles();
	}
	onDestroy(() => {
		// onDestroy also runs during SSR (no document there)
		if (typeof document !== 'undefined') delete document.documentElement.dataset.studioHover;
		clearSectionBgStyle();
		clearSliceStyles();
	});
</script>

{#if open}
	<aside class="panel">
		<div class="header">
			<span class="title">{$_('Design Studio')}</span>
			<div class="header-actions">
				<button
					class="toggle"
					class:on={sketchActive}
					on:click={() => (sketchActive = !sketchActive)}
					title={$_('Farbsketch ein/aus')}>⬡</button
				>
				<button
					class="toggle"
					class:on={hoverPinned}
					on:click={() => (hoverPinned = !hoverPinned)}
					title={$_('Hover-Zustand anzeigen (Farben wenn Maus darüber)')}>◐</button
				>
				<button
					class="close"
					on:click={() => (open = false)}
					title={$_('Schliessen (Ctrl+Shift+K)')}>✕</button
				>
			</div>
		</div>

		{#if sketchActive}
			<div class="sketch-block">
				<div class="row-header">
					<button
						class="mode-btn"
						class:on={sketchMode === 'dark'}
						on:click={() => (sketchMode = 'dark')}>◼ {$_('Dunkel')}</button
					>
					<button
						class="mode-btn"
						class:on={sketchMode === 'light'}
						on:click={() => (sketchMode = 'light')}>◻ {$_('Hell')}</button
					>
				</div>
				<div class="sketch-wrap">
					<P5Canvas {sketch} width="100%" height="100%" />
				</div>
				<p class="sketch-target">
					{$_('Wirkt auf')}:
					<strong
						>{activeItem
							? activeItem.label
							: activeFrame === 'header'
								? $_('Kopfzeile')
								: activeFrame === 'footer'
									? $_('Fusszeile')
									: $_('Seite')}</strong
					>
				</p>
				<p class="hint-sketch">
					{$_('Maus X = Hintergrund · Maus Y = Schrift')} · {$_('Doppelklick = sperren')}
				</p>
			</div>
		{/if}

		<!-- Page-level colors -->

		<div class="divider"></div>
		<div class="section-label">{$_('Standard-Schriftart')}</div>
		<label class="row">
			<span>{$_('Schriftwechsel')}</span>
			<div class="flex items-center [gap:0.5rem]">
				<button
					class="font-cycle-btn [min-width:8rem]"
					style:font-family={currentFontIndex >= 0
						? `'${presetFontNames[currentFontIndex]}', sans-serif`
						: 'inherit'}
					on:click={() => cycleFont(1)}
					title={$_('Nächste Schriftart wählen')}
				>
					{currentFontIndex >= 0 ? presetFontNames[currentFontIndex] : '—'}
				</button>
				<button
					class="copy-btn"
					on:click={() =>
						copy(currentFontIndex >= 0 ? presetFontNames[currentFontIndex] : '', 'fontname')}
					title={$_('Fontnamen kopieren')}
				>
					{copiedField === 'fontname' ? '✓' : '⧉'}
				</button>
			</div>
		</label>
		<label class="row">
			<span>{$_('Hintergrundfarbe (Page)')}</span>
			<div class="color-wrap">
				<input type="color" value={bgColor} on:input={setBg} />
				<code>{bgColor}</code>
				<button class="copy-btn" on:click={() => copy(bgColor, 'bg')} title={$_('Kopieren')}>
					{copiedField === 'bg' ? '✓' : '⧉'}
				</button>
			</div>
		</label>

		<label class="row">
			<span>{$_('Schriftfarbe')}</span>
			<div class="color-wrap">
				<input type="color" value={textColor} on:input={setText} />
				<code>{textColor}</code>
				<button class="copy-btn" on:click={() => copy(textColor, 'text')} title={$_('Kopieren')}>
					{copiedField === 'text' ? '✓' : '⧉'}
				</button>
			</div>
		</label>

		<label class="row">
			<span>{$_('Seitenrand')}</span>
			<select class="studio-select" value={gutterOption} on:change={setGutter}>
				<option value="">– {$_('Standard')}</option>
				{#each Object.keys(PAGE_GUTTERS) as option}
					<option value={option}>{$_(option)}</option>
				{/each}
			</select>
		</label>

		{#each PAGE_COLORS as color (color.field)}
			<label class="row" use:hoverPreview={hoverAreaOfField(color.field)}>
				<span>{$_(color.label)}</span>
				<div class="color-wrap">
					<input
						type="color"
						value={pageColorValues[color.field] || '#000000'}
						on:input={(e) => setPageColor(color.field, color.cssVar, e.currentTarget.value)}
					/>
					<code>{pageColorValues[color.field] || $_('Standard')}</code>
				</div>
			</label>
		{/each}

		<div class="row">
			<div class="row-header">
				<span>{$_('Hintergrundfarbe (Slices+)')}</span>
				<button class="toggle" class:on={sectionBgActive} on:click={toggleSectionBg}>
					{sectionBgActive ? $_('AN') : $_('AUS')}
				</button>
			</div>
		</div>

		<KlapStudioSave state={pageSaveState} on:click={savePageTheme} />
		{#if pageFontHint}
			<p class="hint-sketch">
				{$_('Gespeichert, aber im Theme ist ein Schrift-Dokument gewählt – es hat Vorrang.')}
			</p>
		{/if}

		<!-- Divider -->
		<div class="divider"></div>

		<div class="section-label">{$_('Kopf- und Fusszeile')}</div>
		<div class="slice-list">
			{#if headerElement}
				<button
					class="slice-btn"
					class:active={activeFrame === 'header'}
					on:click={() => (activeFrame === 'header' ? deselectFrame() : selectFrame('header'))}
				>
					{$_('Kopfzeile')}
				</button>
			{:else}
				<span class="hint-sketch">{$_('Keine Kopfzeile gefunden')}</span>
			{/if}
			{#if footerElement}
				<button
					class="slice-btn"
					class:active={activeFrame === 'footer'}
					on:click={() => (activeFrame === 'footer' ? deselectFrame() : selectFrame('footer'))}
				>
					{$_('Fusszeile')}
				</button>
			{:else}
				<span class="hint-sketch">{$_('Keine Fusszeile gefunden')}</span>
			{/if}
		</div>

		{#if activeFrame}
			<label class="row">
				<span>{$_('Hintergrundfarbe')}</span>
				<div class="color-wrap">
					<input type="color" value={frameBgColor} on:input={setFrameBgColor} />
					<code>{frameBgColor}</code>
				</div>
			</label>
			<label class="row">
				<span>{$_('Schriftfarbe')}</span>
				<div class="color-wrap">
					<input type="color" value={frameTextColor} on:input={setFrameTextColor} />
					<code>{frameTextColor}</code>
				</div>
			</label>
			<label class="row">
				<span>{$_('Linkfarbe')}</span>
				<div class="color-wrap">
					<input type="color" value={frameLinkColor} on:input={setFrameLinkColor} />
					<code>{frameLinkColor}</code>
				</div>
			</label>
			<label class="row" use:hoverPreview={activeFrame}>
				<span>{$_('Linkfarbe wenn Maus darüber')}</span>
				<div class="color-wrap">
					<input type="color" value={frameLinkHoverColor} on:input={setFrameLinkHoverColor} />
					<code>{frameLinkHoverColor}</code>
				</div>
			</label>
			<label class="row">
				<span
					>{activeFrame === 'header' ? $_('Untere Kante kurvig') : $_('Obere Kante kurvig')}</span
				>
				<input type="checkbox" checked={curveEnabled} on:change={setCurveEnabled} />
			</label>
			{#if curveEnabled}
				<label class="row">
					<span>{$_('Kurvenhöhe')} ({curveHeight}px)</span>
					<input
						type="range"
						min="8"
						max="160"
						step="1"
						value={curveHeight}
						on:input={setCurveHeight}
					/>
				</label>
				<label class="row">
					<span>{$_('Kurvenamplitude')} ({curveAmplitude}px)</span>
					<input
						type="range"
						min="0"
						max={curveHeight}
						step="1"
						value={curveAmplitude}
						on:input={setCurveAmplitude}
					/>
				</label>
				<label class="row">
					<span>{$_('Anzahl Kurven')} ({curveWaves})</span>
					<input
						type="range"
						min="1"
						max="8"
						step="1"
						value={curveWaves}
						on:input={setCurveWaves}
					/>
				</label>
				<label class="row">
					<span>{$_('Kurvenstart links')}</span>
					<select class="studio-select" value={curveStart} on:change={setCurveStart}>
						<option value="0">0</option>
						<option value="Maximale Höhe">{$_('Maximale Höhe')}</option>
					</select>
				</label>
			{/if}
			<KlapStudioSave state={frameSaveState} on:click={saveFrameTheme} />
		{/if}

		<!-- Content elements: all design fields from the slice model -->
		<div class="divider"></div>
		<div class="section-label">{$_('Inhalts-Elemente')}</div>

		<div class="slice-list">
			{#each sliceItems as item (item.slice.id)}
				<button
					class="slice-btn"
					class:active={activeSliceId === item.slice.id}
					on:click={() => (activeSliceId === item.slice.id ? deselectSlice() : selectSlice(item))}
				>
					{item.label}
				</button>
			{/each}
			{#if sliceItems.length === 0}
				<span class="hint-sketch">{$_('Keine Inhalts-Elemente gefunden')}</span>
			{/if}
		</div>

		{#if activeItem}
			{#key activeItem.slice.id}
				<KlapStudioSliceFields
					bind:this={sliceFields}
					slice={activeItem.slice}
					documentId={pageDocumentId}
					sketch={sketchActive}
				/>
			{/key}
		{/if}
	</aside>
{/if}

<style>
	.panel {
		position: fixed;
		bottom: 1.5rem;
		right: 1.5rem;
		/* Top of everything (header 9999, dev crosshair 1000001) */
		z-index: 2147483647;
		width: 260px;
		background: rgba(20, 20, 25, 0.95);
		color: #fff;
		border-radius: 0.625rem;
		border: 1px solid rgba(255, 255, 255, 0.1);
		backdrop-filter: blur(12px);
		box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4);
		font-family: ui-monospace, monospace;
		padding: 0.875rem 1rem;
		display: flex;
		flex-direction: column;
		gap: 0.875rem;
		max-height: 90vh;
		overflow-y: auto;
	}

	.header {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.header-actions {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	/* Stays visible while scrolling to the selected element's fields */
	.sketch-block {
		position: sticky;
		top: -0.875rem;
		z-index: 1;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		margin: 0 -1rem;
		padding: 0.25rem 1rem 0.5rem;
		background: rgb(20, 20, 25);
		border-bottom: 1px solid rgba(255, 255, 255, 0.1);
	}

	.sketch-target {
		margin: 0;
		font-size: 0.65rem;
		text-align: center;
		color: rgba(255, 255, 255, 0.6);
	}
	.sketch-target strong {
		color: #f0c040;
		font-weight: 600;
	}

	.sketch-wrap {
		width: 100%;
		height: 220px;
		flex-shrink: 0;
		border-radius: 0.375rem;
		overflow: hidden;
	}

	.hint-sketch {
		font-size: 0.6rem;
		opacity: 0.35;
		text-align: center;
		margin: 0;
	}

	.title {
		font-size: 0.65rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.15em;
		opacity: 0.45;
	}

	.close {
		background: none;
		border: none;
		color: rgba(255, 255, 255, 0.35);
		cursor: pointer;
		font-size: 0.875rem;
		padding: 0;
		line-height: 1;
	}

	.close:hover {
		color: #fff;
	}

	.row {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		font-size: 0.75rem;
		opacity: 0.9;
		cursor: default;
	}

	.color-wrap {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	input[type='color'] {
		width: 2.5rem;
		height: 2rem;
		border: none;
		border-radius: 0.3rem;
		cursor: pointer;
		padding: 0.1rem;
		background: rgba(255, 255, 255, 0.08);
	}

	code {
		font-size: 0.75rem;
		opacity: 0.6;
		flex: 1;
	}

	.copy-btn {
		background: none;
		border: none;
		color: rgba(255, 255, 255, 0.3);
		cursor: pointer;
		font-size: 0.8rem;
		padding: 0;
		line-height: 1;
		transition: color 0.15s;
	}

	.copy-btn:hover {
		color: #fff;
	}

	.row-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.toggle {
		font-family: inherit;
		font-size: 0.6rem;
		font-weight: 700;
		padding: 0.15rem 0.4rem;
		border-radius: 0.25rem;
		border: 1px solid rgba(255, 255, 255, 0.2);
		background: rgba(255, 255, 255, 0.05);
		color: rgba(255, 255, 255, 0.4);
		cursor: pointer;
		transition: all 0.15s;
	}

	.toggle.on {
		background: rgba(255, 255, 255, 0.15);
		color: #fff;
		border-color: rgba(255, 255, 255, 0.5);
	}

	.mode-btn {
		flex: 1;
		font-family: inherit;
		font-size: 0.6rem;
		font-weight: 700;
		padding: 0.2rem 0;
		border-radius: 0.25rem;
		border: 1px solid rgba(255, 255, 255, 0.2);
		background: rgba(255, 255, 255, 0.05);
		color: rgba(255, 255, 255, 0.35);
		cursor: pointer;
		transition: all 0.15s;
	}

	.mode-btn.on {
		background: rgba(255, 255, 255, 0.15);
		color: #fff;
		border-color: rgba(255, 255, 255, 0.5);
	}

	.divider {
		border-top: 1px solid rgba(255, 255, 255, 0.08);
		margin: -0.25rem 0;
	}

	.section-label {
		font-size: 0.65rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.15em;
		opacity: 0.45;
	}

	.slice-list {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}

	.slice-btn {
		font-family: inherit;
		font-size: 0.7rem;
		text-align: left;
		padding: 0.3rem 0.5rem;
		border-radius: 0.3rem;
		border: 1px solid rgba(255, 255, 255, 0.12);
		background: rgba(255, 255, 255, 0.04);
		color: rgba(255, 255, 255, 0.5);
		cursor: pointer;
		transition: all 0.15s;
	}

	.slice-btn:hover {
		background: rgba(255, 255, 255, 0.1);
		color: rgba(255, 255, 255, 0.85);
	}

	.slice-btn.active {
		background: rgba(255, 255, 255, 0.12);
		color: #fff;
		border-color: rgba(255, 255, 255, 0.4);
	}

	input[type='range'] {
		width: 100%;
		accent-color: rgba(255, 255, 255, 0.6);
		cursor: pointer;
	}

	.studio-select {
		width: 100%;
		font-family: inherit;
		font-size: 0.75rem;
		padding: 0.25rem 0.4rem;
		border-radius: 0.3rem;
		border: 1px solid rgba(255, 255, 255, 0.15);
		background: rgba(255, 255, 255, 0.07);
		color: #fff;
		cursor: pointer;
	}

	.studio-select option {
		background: #1a1a20;
		color: #fff;
	}

	.font-cycle-btn {
		background: #2a2a32;
		border: 1px solid #444;
		color: #e0e0e0;
		border-radius: 4px;
		padding: 2px 8px;
		cursor: pointer;
		font-size: 14px;
		line-height: 1.6;
		flex-shrink: 0;
	}
	.font-cycle-btn:hover {
		background: #3a3a44;
	}
</style>
