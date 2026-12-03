<script lang="ts">
	import { PrismicText } from '@prismicio/svelte';
	import PrismicLink from '$lib/components/PrismicLink.svelte';
	import DropdownButton from './DropdownButton.svelte';
	import SvgIcons from './SvgIcons.svelte';
	import { createEventDispatcher, onMount, onDestroy } from 'svelte';
	import { headerHeight } from '$lib/stores/headerHeight';
	import { openNavDropdowns } from '$lib/stores/navDropdownOpen';

	export let item;
	export let subItems;
	/** All navigation links: a sub item with «Ausklappbare Schaltfläche» opens its own sub items (3rd level) */
	export let allLinks: any[] = [];
	export let headerBgColor: string = '';
	export let headerLinkColor;
	export let headerLinkHoverColor;
	export let currentPath;
	export let headerLinkFontSize;
	export let options: { value: string; label: string }[] = [];
	export let value = '';
	export let label = '';
	export let selectMode = false;
	export let inputId: string | undefined = undefined;
	let selectOpen = false;
	/** Label of the open 3rd-level submenu */
	let openSub = '';

	const labelOf = (navItem: any): string => navItem?.label?.[0]?.text ?? '';

	const overflowsRight = (node: HTMLElement) =>
		window.innerWidth >= 1024 &&
		node.getBoundingClientRect().right > document.documentElement.clientWidth - 8;

	/** Desktop dropdown (2nd level): aligned to the right of its entry if it would overflow */
	function fitMenu(node: HTMLElement) {
		if (overflowsRight(node)) node.classList.add('menu-align-right');
	}

	/** Desktop flyout (3rd level): opens to the left if it would overflow the right screen edge */
	function fitFlyout(node: HTMLElement) {
		if (overflowsRight(node)) node.classList.add('flyout-left');
	}
	function childrenOf(navItem: any): any[] {
		const label = labelOf(navItem);
		if (!navItem?.dropdown_link || !label) return [];
		return allLinks.filter((link) => link !== navItem && link.sub_link === label);
	}

	$: selectedOption = options.find((option) => option.value === value);

	const dispatch = createEventDispatcher();
	let isOpen = false;
	let dropdownBg = '';
	let dropdownTop = 0;

	function resolveHeaderBg(el: HTMLElement): string {
		const header = el.closest('header');
		if (header) {
			const c = getComputedStyle(header).backgroundColor;
			if (c && c !== 'rgba(0, 0, 0, 0)') return c;
		}
		return headerBgColor;
	}

	let containerEl: HTMLElement;

	function openDropdown() {
		if (!isOpen && typeof window !== 'undefined') {
			window.dispatchEvent(new CustomEvent('close-dropdown'));
			dropdownBg = resolveHeaderBg(containerEl);
			// Berechne den Abstand zum unteren Rand des Headers
			const rect = containerEl.getBoundingClientRect();
			dropdownTop = $headerHeight - rect.bottom;
		}
		isOpen = true;
	}

	function toggleDropdown() {
		if (!isOpen) openDropdown();
		else closeDropdown();
	}

	function closeDropdown() {
		isOpen = false;
		openSub = '';
	}

	// Hover opens only with a real mouse: on touch devices a tap fires an emulated mouseenter
	// right before the click, so the click (toggle) closed the menu again → needed two taps
	const isMouse = (e: PointerEvent) => e.pointerType === 'mouse';

	function handleGlobalClose() {
		isOpen = false;
	}

	onMount(() => {
		if (typeof window !== 'undefined') {
			window.addEventListener('close-dropdown', handleGlobalClose);
		}
	});
	// Count open navigation menus (Header blurs the page while one is open)
	let counted = false;
	function setCounted(open: boolean) {
		if (open === counted) return;
		counted = open;
		openNavDropdowns.update((n) => Math.max(0, n + (open ? 1 : -1)));
	}
	$: setCounted(isOpen && !selectMode);

	onDestroy(() => {
		setCounted(false);
		if (typeof window !== 'undefined') {
			window.removeEventListener('close-dropdown', handleGlobalClose);
		}
	});
</script>

{#if selectMode}
	<div class="select-dropdown">
		{#if label}<span class="select-dropdown-label">{label}</span>{/if}
		<button
			type="button"
			class="select-dropdown-trigger"
			id={inputId}
			on:click={() => (selectOpen = !selectOpen)}
			aria-haspopup="listbox"
			aria-expanded={selectOpen}
		>
			<span>{selectedOption?.label || options[0]?.label}</span>
			<SvgIcons name={selectOpen ? 'up' : 'down'} size="1em" />
		</button>
		{#if selectOpen}
			<div class="select-dropdown-menu" role="listbox" aria-label={label}>
				{#each options as option}
					<button
						type="button"
						class:active={value === option.value}
						role="option"
						aria-selected={value === option.value}
						on:click={() => {
							value = option.value;
							selectOpen = false;
							dispatch('value', value);
							dispatch('change', value);
						}}
					>
						{option.label}
					</button>
				{/each}
			</div>
		{/if}
	</div>
{:else}
	<div
		bind:this={containerEl}
		class="relative"
		role="navigation"
		style:--header-link-hover-color={headerLinkHoverColor}
		style:--normal-text-color={headerLinkColor}
		on:pointerenter={(e) => isMouse(e) && openDropdown()}
		on:pointerleave={(e) => isMouse(e) && closeDropdown()}
	>
		<!-- Slot «trigger»: own button instead of the navigation entry (e.g. account icon) -->
		<slot name="trigger" toggle={toggleDropdown} {isOpen}>
			<DropdownButton
				{item}
				{headerLinkColor}
				{headerLinkFontSize}
				onClick={toggleDropdown}
				{isOpen}
			/>
		</slot>

		{#if isOpen}
			<ul
				use:fitMenu
				class="dropdown-menu left-0 shadow-lg z-40 rounded pt-4 pb-4 [min-width:14rem]"
				style:background-color={dropdownBg || headerBgColor}
				style:--dropdown-top="{dropdownTop}px"
			>
				<!-- Default slot: own entries instead of navigation sub items (<li> each) -->
				<slot
					close={() => {
						closeDropdown();
						dispatch('click');
					}}
				/>
				{#each subItems as dropdownItem}
					{@const children = childrenOf(dropdownItem)}
					{#if children.length}
						<!-- 3rd level: desktop flyout to the right on hover, mobile expands below -->
						<li
							class="submenu-item px-5 py-0 font-semibold tracking-tight block text-left [min-width:14rem]"
							style:font-size="{headerLinkFontSize}rem"
							on:pointerenter={(e) => isMouse(e) && (openSub = labelOf(dropdownItem))}
							on:pointerleave={(e) => isMouse(e) && (openSub = '')}
						>
							<button
								type="button"
								class="submenu-trigger dropdown-link w-full flex items-center justify-between gap-2 text-left"
								style="color: {headerLinkColor}; --header-link-hover-color: {headerLinkHoverColor};"
								aria-expanded={openSub === labelOf(dropdownItem)}
								on:click={() =>
									(openSub = openSub === labelOf(dropdownItem) ? '' : labelOf(dropdownItem))}
							>
								<PrismicText field={dropdownItem.label} />
								<SvgIcons
									name={openSub === labelOf(dropdownItem) ? 'up' : 'down'}
									size="0.9em"
									color={headerLinkColor}
								/>
							</button>
							{#if openSub === labelOf(dropdownItem)}
								<ul
									use:fitFlyout
									class="dropdown-submenu shadow-lg rounded pt-3 pb-3 [min-width:14rem]"
									style:background-color={dropdownBg || headerBgColor}
								>
									{#each children as child}
										<li
											class="{currentPath === child.link?.url
												? 'underline'
												: ''} px-5 py-0 block text-left [white-space:normal] [overflow-wrap:break-word] [hyphens:auto]"
										>
											<PrismicLink
												field={child.link}
												on:click={() => {
													closeDropdown();
													dispatch('click');
												}}
												class="block w-full transition-colors dropdown-link"
												style="color: {headerLinkColor}; --header-link-hover-color: {headerLinkHoverColor};"
											>
												<PrismicText field={child.label} />
											</PrismicLink>
										</li>
									{/each}
								</ul>
							{/if}
						</li>
					{:else}
						<li
							class="{currentPath === dropdownItem.link.url
								? 'underline'
								: ''} px-5 py-0 font-semibold tracking-tight block text-left [white-space:normal] [overflow-wrap:break-word] [hyphens:auto] [min-width:14rem] text-left"
							style:font-size="{headerLinkFontSize}rem"
						>
							<PrismicLink
								field={dropdownItem.link}
								on:click={() => {
									closeDropdown();
									dispatch('click');
								}}
								class="block w-full transition-colors dropdown-link"
								style="color: {headerLinkColor}; --header-link-hover-color: {headerLinkHoverColor};"
							>
								<PrismicText field={dropdownItem.label} />
							</PrismicLink>
						</li>
					{/if}
				{/each}
			</ul>
		{/if}
	</div>
{/if}

<style>
	.dropdown-menu {
		/* Mobile: Static positioning to push content down */
		position: static;
		width: 100%;
		max-width: 100%;
	}

	/* Desktop: Absolute positioning to overlay, aligned to header bottom */
	@media (min-width: 1024px) {
		.dropdown-menu {
			position: absolute;
			width: max-content;
			max-width: none;
			top: calc(100% + var(--dropdown-top, 0px));
		}

		/* Not enough room on the right (last menu items): right-aligned to the entry */
		.dropdown-menu:global(.menu-align-right) {
			left: auto;
			right: 0;
		}

		/* Unsichtbarer Bereich der die Lücke zwischen Button und Dropdown überbrückt */
		.dropdown-menu::before {
			content: '';
			position: absolute;
			left: 0;
			right: 0;
			bottom: 100%;
			height: calc(var(--dropdown-top, 0px) + 1rem);
		}
	}

	.submenu-trigger {
		background: none;
		border: none;
		padding: 0;
		font: inherit;
		cursor: pointer;
	}
	/* Mobile: 3rd level expands below, indented */
	.dropdown-submenu {
		position: static;
		box-shadow: none;
		padding-left: 0.75rem;
	}
	@media (min-width: 1024px) {
		.submenu-item {
			position: relative;
		}
		/* Desktop: flyout to the right of its entry */
		.dropdown-submenu {
			position: absolute;
			left: 100%;
			top: -0.75rem;
			width: max-content;
			padding-left: 0;
			box-shadow:
				0 10px 15px -3px rgb(0 0 0 / 0.1),
				0 4px 6px -4px rgb(0 0 0 / 0.1);
		}
		/* Not enough room on the right (e.g. last menu item): flyout to the left */
		.dropdown-submenu:global(.flyout-left) {
			left: auto;
			right: 100%;
		}
	}

	:global(.dropdown-link:hover),
	:global(.dropdown-link:focus-visible) {
		color: var(--header-link-hover-color) !important;
		text-decoration: underline !important;
	}

	.select-dropdown {
		position: relative;
		min-width: 10rem;
	}

	.select-dropdown-label {
		display: block;
		margin-bottom: 0;
		font-size: 1rem;
		font-weight: 700;
		line-height: 1.5rem;
	}

	.select-dropdown-trigger {
		display: flex;
		width: 100%;
		align-items: center;
		justify-content: space-between;
		margin-top: 0.25rem;
		padding: 0.5rem 0.7rem;
		border: 0;
		border-bottom: 1px solid var(--page-color);
		background-color: var(--page-bg-color);
		color: var(--page-color);
		font: inherit;
		font-size: 0.875rem;
		line-height: 1.25rem;
		text-align: left;
		cursor: pointer;
	}

	.select-dropdown-menu {
		position: absolute;
		top: 100%;
		left: 0;
		right: 0;
		z-index: 20;
		display: flex;
		flex-direction: column;
		box-shadow: 0 0.5rem 1rem color-mix(in srgb, var(--page-color) 18%, transparent);
		border-bottom: 1px solid var(--page-color);
		background-color: var(--page-bg-color);
	}

	.select-dropdown-menu button {
		padding: 0.5rem 0.7rem;
		border: 0;
		background: transparent;
		color: var(--page-color);
		text-align: left;
		cursor: pointer;
	}

	.select-dropdown-menu button:hover,
	.select-dropdown-menu button:focus-visible,
	.select-dropdown-menu button.active {
		background-color: color-mix(in srgb, var(--page-color) 8%, var(--page-bg-color));
	}
</style>
