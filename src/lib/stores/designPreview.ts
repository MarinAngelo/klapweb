import { writable } from 'svelte/store';

/**
 * Unsaved colours from the Design Studio (KlapStudio) — live preview only, wins over Prismic.
 * Reset to {} when the panel restores the original state.
 */
export const designPreview = writable<{
	/** Header selected in the panel → shown fully opaque (also over a banner) */
	headerSelected?: boolean;
	headerBgColor?: string;
	headerColor?: string;
	headerLinkColor?: string;
	headerLinkHoverColor?: string;
	headerCurve?: boolean;
	headerCurveHeight?: number;
	headerCurveAmplitude?: number;
	headerCurveWaves?: number;
	headerCurveStart?: string;
	footerBgColor?: string;
	footerColor?: string;
	footerLinkColor?: string;
	footerLinkHoverColor?: string;
	footerCurve?: boolean;
	footerCurveHeight?: number;
	footerCurveAmplitude?: number;
	footerCurveWaves?: number;
	footerCurveStart?: string;
}>({});

/**
 * Unsaved field values of content elements from the Design Studio, per slice id
 * (field API-ID → value). SliceZone merges them into `slice.primary` and re-renders the slice,
 * so every field of every slice can be previewed without slice-specific code.
 */
export const sliceOverrides = writable<Record<string, Record<string, unknown>>>({});
