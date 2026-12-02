import { writable } from 'svelte/store';

/**
 * Unsaved colours from the Design Panel (KlapStudio) — live preview only, wins over Prismic.
 * Reset to {} when the panel restores the original state.
 */
export const designPreview = writable<{
	headerBgColor?: string;
	headerColor?: string;
	headerLinkColor?: string;
}>({});
