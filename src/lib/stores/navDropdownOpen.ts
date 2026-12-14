import { derived, writable } from 'svelte/store';

/** Number of open navigation dropdowns (Dropdown.svelte, not selectMode) */
export const openNavDropdowns = writable(0);
/** At least one navigation dropdown is open → Header blurs the page (theme «nav_dropdown_blur») */
export const navDropdownOpen = derived(openNavDropdowns, (n) => n > 0);
