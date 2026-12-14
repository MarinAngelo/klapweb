<script lang="ts">
	import { PrismicText } from '@prismicio/svelte';
	import PrismicLink from '$lib/components/PrismicLink.svelte';
	import { theme } from '$lib/stores/theme';
	import { designPreview } from '$lib/stores/designPreview';
	import type { Content } from '@prismicio/client';
	import { page } from '$app/stores';
	import { _ } from '$lib/stores/i18n';

	import Bounded from './Bounded.svelte';
	import FooterLegalLinks from './FooterLegalLinks.svelte';

	export let settings: Content.SettingsDocument;
	export let navigation: Content.NavigationDocument;
	export let lang: string | undefined;
	export let mainLang: string | undefined;

	// Reaktive Daten-Sicherung
	$: settingsData = settings?.data || {};
	$: navigationLinks = navigation?.data?.links || [];
	$: footerLinks = navigationLinks.filter((link) => link.footer_sec_nav === true);

	function getWebUrl(link: unknown): { url: string; target?: string } | null {
		const l = link as { link_type?: string; url?: string; target?: string };
		return l?.link_type === 'Web' && l?.url ? { url: l.url, target: l.target } : null;
	}

	// Design Studio preview ($designPreview) wins over the saved theme values
	$: preview = $designPreview;
	$: footerCurveEnabled = preview.footerCurve ?? $theme.footerTopCurve;
	$: footerCurveColor =
		preview.footerBgColor ||
		$theme.footerTopCurveColor ||
		$theme.footerBgColor ||
		'var(--footer-bg-color)';
	$: footerCurveHeight = Math.max(
		0,
		Number(preview.footerCurveHeight ?? $theme.footerTopCurveHeight ?? 32)
	);
	$: footerCurveAmplitude = Math.min(
		footerCurveHeight,
		Math.max(0, Number(preview.footerCurveAmplitude ?? $theme.footerTopCurveAmplitude ?? 16))
	);
	$: footerCurveWaves = Math.min(
		8,
		Math.max(1, Number(preview.footerCurveWaves ?? $theme.footerTopCurveWaves ?? 1))
	);
	$: footerCurveStartAtMax =
		(preview.footerCurveStart ?? $theme.footerTopCurveStart) === 'Maximale Höhe';
	$: footerCurvePath = (() => {
		const points = 32;
		const values = Array.from({ length: points + 1 }, (_, index) => {
			const x = (index / points) * 100;
			const curve =
				(footerCurveAmplitude / 2) *
				(1 - Math.cos((index / points) * footerCurveWaves * Math.PI * 2));
			const y = footerCurveStartAtMax ? footerCurveHeight - curve : curve;
			return `${x},${y}`;
		});
		return `M 0,${footerCurveHeight} L 100,${footerCurveHeight} L ${values.reverse().join(' L ')} Z`;
	})();

	$: email = settingsData.e_mail || '';
	$: responsiblePersonCompany = settingsData.responsible_person_company || '';
	// Top bar (footer links, contact) only when it has content
	$: hasTopBar = footerLinks.length > 0 || !!email;
	const currentYear = new Date().getFullYear();
</script>

{#if settings && navigation}
	<footer
		class="footer-shell"
		data-design-element="footer"
		style:--footer-bg-color={preview.footerBgColor}
		style:--footer-color={preview.footerColor}
		style:--footer-link-color={preview.footerLinkColor}
		style:--footer-link-hover-color={preview.footerLinkHoverColor}
	>
		{#if footerCurveEnabled && footerCurveHeight > 0}
			<svg
				class="footer-top-curve"
				aria-hidden="true"
				viewBox={`0 0 100 ${footerCurveHeight}`}
				preserveAspectRatio="none"
				style:height="{footerCurveHeight}px"
			>
				<path d={footerCurvePath} fill={footerCurveColor} />
			</svg>
		{/if}
		<Bounded tag="div" yPadding="none" class="footer-body {hasTopBar ? '' : 'footer-body-compact'}">
			<div class="w-full h-full">
				{#if footerLinks.length > 0}
					<div class="flex flex-col sm:flex-row sm:justify-center items-center lg:gap-4">
						<ul class="flex flex-col items-center gap-0 mb-10">
							{#each footerLinks as link}
								{@const webUrl = getWebUrl(link.link)}
								<li class="m-0">
									{#if webUrl}
										<a
											href={webUrl.url}
											target={webUrl.target || '_self'}
											rel="noopener noreferrer"
											class="footer-nav-link footer-text-top hover:underline leading-tight text-center"
										>
											<PrismicText field={link.label} />
										</a>
									{:else}
										<PrismicLink
											field={link.link}
											class="footer-nav-link footer-text-top hover:underline leading-tight text-center"
										>
											<PrismicText field={link.label} />
										</PrismicLink>
									{/if}
								</li>
							{/each}
						</ul>
					</div>
				{/if}

				{#if email}
					<div class="flex justify-center items-center h-full mb-9">
						<p class="footer-text-top">
							{$_('Kontakt')}:
							<a
								href={`mailto:${email}`}
								class="footer-link footer-text-top text-center hover:underline"
							>
								{email}
							</a>
						</p>
					</div>
				{/if}

				{#if hasTopBar}
					<hr class="border-current opacity-20 mb-6" />
				{/if}

				<div class="text-center" class:mt-4={hasTopBar}>
					<FooterLegalLinks {settings} {lang} {mainLang} />

					<p class="footer-buttonbar-p">
						&copy; {currentYear}
						{responsiblePersonCompany}. {$_('Alle Rechte vorbehalten.')}
					</p>
				</div>
			</div>
		</Bounded>
		<!-- Credits: own band (tinted footer colour), full width -->
		<Bounded tag="div" yPadding="none" class="footer-credits-bar">
			<div class="footer-credits">
				<p class="footer-buttonbar-p">
					{$_('Website erstellt mit')}
					<a
						href="https://svelte.dev"
						target="_blank"
						rel="noopener noreferrer nofollow"
						class="footer-link hover:underline">Svelte</a
					>
					&nbsp;|&nbsp;
					<a
						href="https://prismic.io"
						target="_blank"
						rel="noopener noreferrer nofollow"
						class="footer-link hover:underline">Prismic</a
					>
				</p>
				<p class="footer-buttonbar-p">
					{$_('Gehostet auf')}
					<a
						href="https://www.netlify.com/"
						target="_blank"
						rel="noopener noreferrer nofollow"
						class="footer-link hover:underline">Netlify</a
					>
					&nbsp;|&nbsp;
					<a
						href="https://resend.com/"
						target="_blank"
						rel="noopener noreferrer nofollow"
						class="footer-link hover:underline">Resend</a
					>
				</p>
			</div>
		</Bounded>
	</footer>
{/if}

<style>
	:global(footer) {
		position: relative;
	}

	.footer-shell {
		position: relative;
	}

	.footer-top-curve {
		position: absolute;
		left: 0;
		width: 100%;
		/* overlap the (always opaque) footer by 1px → no hairline on fractional device pixel ratios */
		top: 1px;
		transform: translateY(-100%);
		pointer-events: none;
		z-index: 1;
		display: block;
	}
</style>
