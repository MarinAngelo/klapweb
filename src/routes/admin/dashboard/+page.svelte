<script lang="ts">
	import SvgIcons from '$lib/components/SvgIcons.svelte';
	import AdminThemeToggle from '$lib/components/admin/AdminThemeToggle.svelte';
	import { _ } from '$lib/stores/i18n';
	import type { PageData } from './$types';
	export let data: PageData;

	const allSections = [
		{
			id: 'bestellungen',
			title: 'Bestellungen',
			description: 'Eingegangene Bestellungen aus dem Online-Shop und ihr Status',
			href: `/admin/bestellungen`,
			icon: '🛒'
		},
		{
			id: 'rechnungen',
			title: 'Rechnungen',
			description: 'Rechnungen erstellen, bearbeiten, versenden (E-Commerce + Manuell)',
			href: `/admin/rechnungen`,
			icon: '📄'
		},
		{
			id: 'kunden',
			title: 'Kunden',
			description: 'Bestellungen und Kundendaten einsehen, neue Kunden erfassen',
			href: `/admin/kunden`,
			icon: '👥'
		},
		{
			id: 'buchhaltung',
			title: 'Einfache Buchhaltung',
			description: 'Einnahmen und Ausgaben mit Belegen, bezahlte Rechnungen automatisch',
			href: `/admin/buchhaltung`,
			icon: '📒'
		},
		{
			id: 'stunden',
			title: 'Stunden',
			description: 'Erfasste Arbeitszeiten und Spesen, Total und CSV-Export',
			href: `/admin/stunden`,
			icon: '⏱️'
		},
		{
			id: 'assistenz',
			title: 'Assistenz',
			description: 'Monatsstunden der Assistenzpersonen, Lohn, Abzüge und Jahrestotal',
			href: `/admin/assistenz`,
			icon: '🧾'
		},
		{
			id: 'buchungen',
			title: 'Terminverwaltung',
			description: 'Buchungen anzeigen, löschen, Termine sperren',
			href: `/admin/buchungen`,
			icon: '📅'
		},
		{
			id: 'ressource-buchungen',
			title: 'Ressource-Buchungen',
			description: 'Ferienhäuser, Räume etc. — Buchungen einsehen und löschen',
			href: `/admin/ressource-buchungen`,
			icon: '🏠'
		},
		{
			id: 'aufgaben',
			title: 'Aufgaben',
			description: 'Angenommene Aufgaben bestätigen und als erledigt markieren',
			href: `/admin/aufgaben`,
			icon: '✅'
		},
		{
			id: 'event-anmeldungen',
			title: 'Event Anmeldungen',
			description: 'Anmeldungen aus Event-Checkouts einsehen, gruppiert nach Event',
			href: `/admin/event-anmeldungen`,
			icon: '🎟️'
		},
		{
			id: 'newsletter',
			title: 'Newsletter',
			description: 'Info-Mails aus Prismic an alle Kunden senden',
			href: `/admin/newsletter`,
			icon: '✉️'
		},
		{
			id: 'chatbot',
			title: 'Chat-Bot',
			description: 'Fragen und geschätzte KI-Kosten pro Tag und Monat',
			href: `/admin/chatbot`,
			icon: '💬'
		},
		{
			id: 'inhalte',
			title: 'Inhalte prüfen',
			description: 'Fehlende Übersetzungen und fehlerhafte Links in Prismic finden',
			href: `/admin/inhalte`,
			icon: '🔎'
		},
		{
			id: 'seiten',
			title: 'Passwortgeschützte Seiten',
			description: 'Alle geschützten Seiten anzeigen und ohne Passwortabfrage öffnen',
			href: `/admin/seiten`,
			icon: '🔒'
		},
		{
			id: 'rabatt-codes',
			title: 'Rabatt-Codes',
			description: 'Codes für Rabatte im Online-Shop und bei der Terminbuchung',
			href: `/admin/rabatt-codes`,
			icon: '🏷️'
		}
	];

	// Which access the website uses (information for the agency)
	const STORAGE_LABELS = {
		netlify: 'Datenspeicher mit eigenem Zugang von Netlify',
		token: 'Datenspeicher mit NETLIFY_TOKEN',
		none: 'Datenspeicher nicht eingerichtet'
	};
	const LOGIN_KEY_LABELS = {
		own: 'Anmeldung mit eigenem Schlüssel',
		token: 'Anmeldung mit NETLIFY_TOKEN',
		none: 'Anmeldeschlüssel ADMIN_SIGN_SECRET fehlt'
	};

	$: sections = allSections.filter((s) => !data.disabledSections.includes(s.id));

	// Help for website operators (always available, opens in a new tab)
	const helpSections = [
		{
			title: 'Prismic-Feldreferenz',
			description: 'Alle Felder der Inhaltstypen und Bausteine mit Erklärung',
			href: '/prismic-feldreferenz',
			icon: '📖'
		}
	];
</script>

<svelte:head><title>{$_('Admin Dashboard')}</title></svelte:head>

<div class="admin-container-narrow">
	<div class="admin-header">
		<h1>{$_('Dashboard')}</h1>
		<div class="admin-header-actions">
			<AdminThemeToggle />
			<a href="/admin/dashboard/e-mails" class="admin-btn">{$_('E-Mail-Vorschau')}</a>
			<a href="/" class="admin-btn">⌂ {$_('Zur Website')}</a>
			<form method="POST" action="/admin?/logout">
				<button type="submit" class="admin-btn">{$_('Abmelden')}</button>
			</form>
		</div>
	</div>

	{#if data.loginWithoutCode}
		<p class="admin-notice admin-notice-warn">
			{$_(
				'Die Anmeldung ist nur mit dem Passwort geschützt, weil die Website keinen Code per E-Mail senden kann. Bitte in Prismic unter «Einstellungen» die Felder «Absender-E-Mail» und «Benachrichtigungen an (intern)» ausfüllen und prüfen, ob der E-Mail-Versand auf dem Hosting eingerichtet ist.'
			)}
		</p>
	{/if}

	<div class="grid gap-3">
		{#each sections as section}
			<a
				href={section.href}
				class="admin-card mb-0 flex items-center gap-4 text-inherit no-underline transition-shadow hover:shadow-md"
			>
				<span class="text-3xl leading-none">{section.icon}</span>
				<div class="flex-1">
					<div class="font-semibold">
						{$_(section.title)}
						{#if section.id === 'bestellungen' && data.newOrders}
							<span class="admin-badge admin-badge-blue">{data.newOrders} {$_('neu')}</span>
						{/if}
					</div>
					<div class="admin-muted mt-0.5 text-sm">{$_(section.description)}</div>
				</div>
				<SvgIcons name="right" size="1.25rem" color="#9ca3af" />
			</a>
		{/each}
	</div>

	<h2 class="mb-3 mt-8">{$_('Hilfe')}</h2>
	<div class="grid gap-3">
		{#each helpSections as section}
			<a
				href={section.href}
				target="_blank"
				rel="noopener"
				class="admin-card mb-0 flex items-center gap-4 text-inherit no-underline transition-shadow hover:shadow-md"
			>
				<span class="text-3xl leading-none">{section.icon}</span>
				<div class="flex-1">
					<div class="font-semibold">{$_(section.title)}</div>
					<div class="admin-muted mt-0.5 text-sm">{$_(section.description)}</div>
				</div>
				<span class="admin-muted" aria-hidden="true">↗</span>
			</a>
		{/each}
	</div>

	<p class="admin-muted mt-8 text-sm">
		{$_('Technik')}: {$_(STORAGE_LABELS[data.technical.storage ?? 'none'])} · {$_(
			LOGIN_KEY_LABELS[data.technical.loginKey ?? 'none']
		)}
	</p>
</div>
