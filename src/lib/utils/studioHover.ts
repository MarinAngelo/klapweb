/**
 * Design Studio › hover preview. The mouse cannot be over a link and in the panel at the same
 * time, so the studio shows the hover state itself: `<html data-studio-hover="…">` switches the
 * hover colours on for whole areas (rules in app.css › «Design Studio: Hover-Vorschau»).
 *
 * Areas: links (page links), buttons (all buttons incl. slice buttons), header, footer.
 */
import { writable } from 'svelte/store';

export type HoverArea = 'links' | 'buttons' | 'header' | 'footer';
export const ALL_HOVER_AREAS: HoverArea[] = ['links', 'buttons', 'header', 'footer'];

/** Area of the hover colour field the mouse/focus is on in the panel ('' = none) */
export const studioHoverAuto = writable<HoverArea | ''>('');

/** Hover area of a design field (slice/theme field API-ID), null = no hover field */
export function hoverAreaOfField(key: string): HoverArea | null {
	if (!key.includes('hover')) return null;
	return key.includes('button') ? 'buttons' : 'links';
}

/**
 * Action for a panel row with a hover colour: shows the hover state while the mouse is over the
 * row or its colour picker is open (focus). No area → nothing.
 */
export function hoverPreview(node: HTMLElement, area: HoverArea | null) {
	let hovered = false;
	let focused = false;
	const update = () => {
		if (area) studioHoverAuto.set(hovered || focused ? area : '');
	};
	const on = (event: string, handler: () => void) => node.addEventListener(event, handler);
	on('mouseenter', () => ((hovered = true), update()));
	on('mouseleave', () => ((hovered = false), update()));
	on('focusin', () => ((focused = true), update()));
	on('focusout', () => ((focused = false), update()));
	return {
		update(next: HoverArea | null) {
			area = next;
		},
		destroy() {
			if (area && (hovered || focused)) studioHoverAuto.set('');
		}
	};
}
