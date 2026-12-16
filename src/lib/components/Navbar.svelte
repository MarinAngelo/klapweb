<script lang="ts">
	import { _ } from '$lib/stores/i18n';
	import { PrismicText } from '@prismicio/svelte';
	import PrismicLink from '$lib/components/PrismicLink.svelte';
	import { page } from '$app/stores'; // NEU: Für die Pfad-Überwachung
	import Dropdown from './Dropdown.svelte';
	import SvgIcon from './SvgIcons.svelte';
	import LanguageSwitcher from './LanguageSwitcher.svelte';
	import CartLink from './CartLink.svelte';
	import { cartCount } from '$lib/stores/cart';
	// import { theme } from '../stores/theme';
	// import { get } from 'svelte/store';
	import { isMenuOpen } from '../stores/isMenuOpen';
	import { onMount, onDestroy } from 'svelte';

	export let navigation;
	export let headerBgColor;
	export let headerLinkColor;
	export let headerLinkFontSize;
	export let headerLinkHoverColor;
	export let currentPath;
	export let headerHeight;
	export let lang: string | undefined;
	export let locales: string[] | undefined;
	export let showSwitcher: boolean | undefined;
	export let allAlternates: any[] = [];
	export let headerLinkFont;
	export let userBackendActive: boolean = false;
	export let user: { name: string; email: string } | null = null;
	/** Design-Vorlage «Animiertes Menü-Symbol (Mobile)»: two lines that turn into an X */
	export let animatedMenuIcon: boolean = false;

	// const { headerLinkFont } = get(theme);

	// Pfad ohne Locale-Prefix ermitteln
	function pathWithoutLocale(pathname: string, knownLocales: string[]): string {
		const segments = pathname.split('/').filter(Boolean);
		if (segments.length > 0 && knownLocales.includes(segments[0])) {
			return '/' + segments.slice(1).join('/');
		}
		return pathname;
	}

	// Menü schließen bei echten Seitennavigationen, aber NICHT bei Sprachwechsel
	let prevContentPath = '';
	$: {
		const currentContentPath = pathWithoutLocale($page.url.pathname, locales ?? []);
		if (prevContentPath && currentContentPath !== prevContentPath) {
			isMenuOpen.set(false);
		}
		prevContentPath = currentContentPath;
	}

	function toggleMenu() {
		isMenuOpen.update((open) => !open);
	}

	let menuEl: HTMLDivElement | null = null;

	// Body-Scroll-Lock wenn Menü offen: verhindert dass Seiten-Scroll window.scroll triggert
	$: if (typeof document !== 'undefined') {
		document.body.style.overflow = $isMenuOpen ? 'hidden' : '';
	}

	// Seiten-Scroll (window.scroll feuert nicht bei internem Menü-Scroll)
	function handleWindowScroll() {
		if ($isMenuOpen) isMenuOpen.set(false);
	}

	// Touch-Bewegung: nur schließen wenn der Touch außerhalb des Menü-Containers ist
	function handleTouchmove(e: TouchEvent) {
		if ($isMenuOpen && !menuEl?.contains(e.target as Node)) {
			isMenuOpen.set(false);
		}
	}

	// Crossing the desktop breakpoint (e.g. window resized while the mobile menu is open):
	// close the mobile menu, otherwise its mobile-only styles (scroll container, body scroll
	// lock) stay active on desktop
	let desktopQuery: MediaQueryList | null = null;
	function handleDesktopChange(e: MediaQueryListEvent) {
		if (e.matches) isMenuOpen.set(false);
		// Open submenus keep the position measured for the other layout → close them as well
		window.dispatchEvent(new CustomEvent('close-dropdown'));
	}

	onMount(() => {
		if (typeof window !== 'undefined') {
			window.addEventListener('scroll', handleWindowScroll, { passive: true });
			window.addEventListener('touchmove', handleTouchmove, { passive: true });
			desktopQuery = window.matchMedia('(min-width: 1024px)');
			desktopQuery.addEventListener('change', handleDesktopChange);
		}
	});

	onDestroy(() => {
		if (typeof window !== 'undefined') {
			window.removeEventListener('scroll', handleWindowScroll);
			window.removeEventListener('touchmove', handleTouchmove);
		}
		desktopQuery?.removeEventListener('change', handleDesktopChange);
		if (typeof document !== 'undefined') {
			document.body.style.overflow = '';
		}
	});

	// Hilfsfunktion zum Ermitteln der Subitems
	type NavItem = {
		label?: { text: string }[];
		sub_link?: string;
		link?: { url?: string };
		dropdown_link?: boolean;
		main_nav?: boolean;
		[key: string]: any;
	};

	function getSubItems(triggerItem: NavItem, allLinks: NavItem[]): NavItem[] {
		if (!triggerItem || !allLinks) return [];
		const triggerLabel = triggerItem.label?.[0]?.text;
		if (!triggerLabel) return [];
		return allLinks.filter(
			(subItem: NavItem) =>
				subItem.sub_link && subItem.sub_link === triggerLabel && subItem !== triggerItem
		);
	}
</script>

<nav
	aria-label={$_('Hauptnavigation')}
	class="flex items-center justify-between flex-wrap p-6 pr-0 lg:py-0 lg:pr-6"
	style:font-family={headerLinkFont ? headerLinkFont : 'var(--page-font), sans-serif'}
>
	<div class="flex lg:hidden h-full items-center gap-3">
		<!-- Mobile: cart stays visible next to the burger -->
		<CartLink color={headerLinkColor} />
		<button
			class="btn btn-square btn-ghost h-10 w-10"
			on:click={toggleMenu}
			aria-label={$_('Menü')}
			aria-expanded={$isMenuOpen}
			aria-controls="main-nav-menu"
		>
			{#if animatedMenuIcon}
				<svg
					class="menu-duo"
					class:open={$isMenuOpen}
					viewBox="0 0 24 24"
					width="1.5rem"
					height="1.5rem"
					fill="none"
					aria-hidden="true"
				>
					<path class="menu-duo-line menu-duo-top" d="M3 9H21" stroke={headerLinkColor} />
					<path class="menu-duo-line menu-duo-bottom" d="M3 15H21" stroke={headerLinkColor} />
				</svg>
			{:else if $isMenuOpen}
				<SvgIcon name="close" color={headerLinkColor} size="1.5rem" />
			{:else}
				<SvgIcon name="menu" color={headerLinkColor} size="1.5rem" />
			{/if}
		</button>
	</div>

	<div
		id="main-nav-menu"
		bind:this={menuEl}
		class={`${
			$isMenuOpen
				? 'fixed left-0 right-0 bottom-0 z-50 flex flex-col items-start text-left p-8 overflow-y-auto lg:overflow-visible'
				: 'hidden'
		} lg:static lg:block lg:w-auto lg:max-w-none lg:shadow-none lg:p-0`}
		style:top={$isMenuOpen
			? /* 1px overlap with the header → no hairline on fractional device pixel ratios */ `${Math.max(0, $headerHeight - 1)}px`
			: undefined}
		style:background-color={$isMenuOpen ? headerBgColor : undefined}
	>
		<ul
			class="flex flex-col items-start text-left gap-6 w-full
                   lg:flex-row lg:items-center lg:text-center lg:gap-6 lg:w-auto"
		>
			{#each navigation.data?.links as item}
				{#if item.dropdown_link === true && !item.sub_link}
					{@const subItems = getSubItems(item, navigation.data.links)}
					{#if subItems.length > 0}
						<li class="text-xl block mt-4 lg:inline-block lg:mt-0">
							<Dropdown
								{item}
								{subItems}
								allLinks={navigation.data.links}
								{headerBgColor}
								{headerLinkColor}
								{headerLinkFontSize}
								{headerLinkHoverColor}
								{currentPath}
								on:click={() => isMenuOpen.set(false)}
							/>
						</li>
					{:else if item.link?.url}
						<li
							class="font-semibold block mt-4 lg:inline-block lg:mt-0"
							style:color={headerLinkColor}
							style:font-size="{headerLinkFontSize}rem"
						>
							<PrismicLink field={item.link} on:click={() => isMenuOpen.set(false)}>
								<PrismicText field={item.label} />
							</PrismicLink>
						</li>
					{/if}
				{:else if !item.sub_link && item.link?.url && item.main_nav}
					<li
						class="text-xl font-semibold {currentPath === item.link.url
							? 'underline'
							: ''} hover:no-underline"
						style:color={headerLinkColor}
						style:--hover-text-color={headerLinkHoverColor}
					>
						<PrismicLink
							field={item.link}
							on:click={() => isMenuOpen.set(false)}
							class="transition nav-link !text-inherit"
							style="font-size: {headerLinkFontSize}rem; --hover-text-color: {headerLinkHoverColor};"
						>
							<PrismicText field={item.label} />
						</PrismicLink>
					</li>
				{/if}
			{/each}

			{#if showSwitcher && lang && locales}
				<li
					class="mt-4 pt-6 border-t border-white/10 w-full lg:w-auto lg:mt-0 lg:pt-0 lg:border-none lg:ml-4"
					style:color={headerLinkColor}
					style:--hover-text-color={headerLinkHoverColor}
				>
					<LanguageSwitcher {lang} {locales} {allAlternates} fontSize={headerLinkFontSize} />
				</li>
			{/if}

			{#if $page.data.cartActive && $cartCount > 0}
				<li class="hidden lg:flex lg:items-center lg:ml-4">
					<CartLink color={headerLinkColor} fontSize={headerLinkFontSize} />
				</li>
			{/if}

			{#if userBackendActive}
				<li
					class="mt-4 pt-6 border-t border-white/10 w-full lg:w-auto lg:mt-0 lg:pt-0 lg:border-none lg:ml-2"
				>
					{#if user}
						<!-- Account menu: dashboard + logout -->
						<Dropdown
							item={null}
							subItems={[]}
							{headerBgColor}
							{headerLinkColor}
							{headerLinkFontSize}
							{headerLinkHoverColor}
							{currentPath}
							on:click={() => isMenuOpen.set(false)}
						>
							<button
								slot="trigger"
								let:toggle
								let:isOpen
								type="button"
								on:click={toggle}
								class="nav-link flex items-center gap-1.5 transition"
								style:color={headerLinkColor}
								style:font-size="{headerLinkFontSize}rem"
								title={user.name}
								aria-label={$_('Mein Konto')}
								aria-haspopup="true"
								aria-expanded={isOpen}
							>
								<SvgIcon name="user" color={headerLinkColor} size="1.25em" />
								<span class="lg:hidden">{user.name}</span>
							</button>
							<svelte:fragment let:close>
								<li
									class="px-5 py-0 font-semibold tracking-tight block text-left"
									style:font-size="{headerLinkFontSize}rem"
								>
									<a
										href="/konto"
										on:click={close}
										class="block w-full transition-colors dropdown-link"
										style="color: {headerLinkColor}; --header-link-hover-color: {headerLinkHoverColor};"
										>{$_('Mein Konto')}</a
									>
								</li>
								<li
									class="px-5 py-0 font-semibold tracking-tight block text-left"
									style:font-size="{headerLinkFontSize}rem"
								>
									<form method="POST" action="/konto/abmelden" class="m-0">
										<button
											type="submit"
											class="dropdown-link block w-full cursor-pointer border-0 bg-transparent p-0 text-left font-[inherit]"
											style="color: {headerLinkColor}; --header-link-hover-color: {headerLinkHoverColor};"
											>{$_('Abmelden')}</button
										>
									</form>
								</li>
							</svelte:fragment>
						</Dropdown>
					{:else}
						<a
							href="/konto/anmelden"
							on:click={() => isMenuOpen.set(false)}
							class="nav-link flex items-center gap-1.5 transition"
							style:color={headerLinkColor}
							style:font-size="{headerLinkFontSize}rem"
						>
							<SvgIcon name="user" color={headerLinkColor} size="1.25em" />
							<span class="lg:hidden">{$_('Anmelden')}</span>
						</a>
					{/if}
				</li>
			{/if}
		</ul>
	</div>
</nav>

<style>
	/* Animated menu icon: two lines move to the centre and rotate into an X */
	.menu-duo-line {
		stroke-width: 2;
		stroke-linecap: round;
		transform-box: view-box;
		transform-origin: 12px 12px;
		transition: transform 0.3s ease;
	}
	.menu-duo.open .menu-duo-top {
		transform: translateY(3px) rotate(45deg) scaleX(0.8);
	}
	.menu-duo.open .menu-duo-bottom {
		transform: translateY(-3px) rotate(-45deg) scaleX(0.8);
	}
	@media (prefers-reduced-motion: reduce) {
		.menu-duo-line {
			transition: none;
		}
	}
	/* Override global li { mb-4 } — nav li must have no bottom margin for correct flex centering */
	nav :global(li) {
		margin-bottom: 0;
	}

	nav :global(.nav-link:hover),
	nav :global(.nav-link:focus-visible) {
		color: var(--hover-text-color) !important;
	}
</style>
