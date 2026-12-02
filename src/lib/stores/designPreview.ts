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
	headerCurve?: boolean;
	headerCurveHeight?: number;
	headerCurveAmplitude?: number;
	headerCurveWaves?: number;
	headerCurveStart?: string;
	footerBgColor?: string;
	footerColor?: string;
	footerLinkColor?: string;
	footerCurve?: boolean;
	footerCurveHeight?: number;
	footerCurveAmplitude?: number;
	footerCurveWaves?: number;
	footerCurveStart?: string;
}>({});
