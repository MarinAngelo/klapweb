# Claude Code – Projektregeln

## Verhalten

- Dateien direkt ändern oder erstellen ohne vorher zu fragen
- Antworten auf Deutsch, kurz und direkt
- Keine Zusammenfassungen am Ende einer Antwort

## SSR-Regel

**SSR (`+page.server.ts`, `+layout.server.ts`) darf nur verwendet werden, wenn es absolut keine andere Lösung gibt.**

Gründe gegen unnötiges SSR:

- Jede SSR-Seite läuft als Netlify Function – mit Cold Starts, Laufzeit-Overhead und Fehlerrisiko
- Das Layout (`+layout.server.ts`) läuft bei **jedem** Request aller Seiten – Fehler dort betreffen das gesamte Projekt
- Statisch generierbare Seiten (`prerender = true`) sind schneller, günstiger und zuverlässiger

Konkrete Regeln:

- Feature-Flags (`FEATURE_*`) sind Build-Zeit-Konstanten – niemals zur Laufzeit berechnen
- Werte die sich nie ändern (Plan, Konfiguration) gehören in statische Imports, nicht in `readFileSync` oder API-Calls
- Vor jedem neuen `+page.server.ts`: prüfen ob `prerender = true` + clientseitiges Laden reicht

## Environment Variables

**Grundsatz: Env-Vars nur verwenden, wenn es unbedingt nötig ist.** Erlaubt sind nur Secrets (API-Keys, Tokens, Passwörter wie `ADMIN_SECRET`) und Werte, die vor dem Laden von Prismic gebraucht werden. Alles, was ein Website-Betreiber kennen oder ändern könnte (Adressen, Namen, Texte, Schalter), gehört in Prismic (Einstellungen) — gleiche Quelle für Website, Mails und Netlify-Functions, sichtbar und änderbar ohne Deploy. Neue Konfiguration → zuerst ein Prismic-Feld prüfen; eine neue Env-Var nur mit Begründung und Eintrag in `.env.example` + `gating.json` (`features.<id>.env`).

### Lokale Entwicklung (.env)

- `.env` ist **gitignored** — nicht committed
- Template: `.env.example` zeigt alle erforderlichen Variablen
- **Lokal:** Kopien Sie `.env.example` → `.env` und füllen Sie mit echten Keys
- Jeder Developer/Branch kann eigene `.env` haben (z.B. unterschiedliche API-Keys lokal)

### Production (Netlify)

- Env-Vars in **Netlify Site Settings** → **Environment** setzen (nicht via `.env`)
- Gültig für Production & Branch Deploys
- Wichtige Vars:
  - `NETLIFY_SITE_ID`, `NETLIFY_TOKEN` (für Blobs)
  - `ADMIN_SECRET` (Admin-Panel Auth)
  - `AGENCY_SECRET` (Gating-Editor Auth)
  - `RESEND_API_KEY` (E-Mail)
  - weitere API-Keys

### Secrets vs Config

| Typ                          | Lokal          | Netlify       | Committed? |
| ---------------------------- | -------------- | ------------- | ---------- |
| Echte Secrets (Keys, Tokens) | `.env`         | Site Settings | Nein       |
| Config/Doku                  | `.env.example` | —             | Ja         |

## Stack

- SvelteKit, Prismic Slice Machine, Tailwind CSS
- **Pakete aktualisieren:** `npm audit fix` ohne `--force`, danach Seiten im Browser auf neue Anfragen an fremde Server prüfen. **`p5` bleibt fest auf 2.2.2:** 2.4 lädt bei jedem Besucher eine Übersetzungsdatei von cdn.jsdelivr.net (IP an Dritte ohne Consent)
- Slices in `src/lib/slices/*/index.svelte` + `model.json`
- CMS-Sprache Deutsch
- **Tests:** `npm test` (Vitest, `vitest.config.ts`, Dateien `src/**/*.test.ts` neben dem Code) nur für reine Logik ohne Server/Prismic/Blobs (z.B. Termine, Stornobedingungen, Rabatt-Codes). Fall-IDs aus dem Testplan (A1, D4 …) im Testnamen
- **Browser-Tests:** `npm run test:e2e` (Playwright, `playwright.config.ts`, `tests/e2e/`) startet einen eigenen Dev-Server auf Port 5179 mit `MAIL_CAPTURE_DIR` (Mails nicht senden, sondern als JSON in `test-mails/` ablegen, `installMailCapture` in `mailRedirect.ts`). Nur auf `main` (Prismic-Repo klapweb, Test-Store); Testtermine über «+ Termin hinzufügen», alles mit «Test E2E» wird vorher und nachher entfernt. `terminbuchung-einstellungen*.spec.ts` brauchen Test-Einstellungen in klapweb (stehen im Kopf der Datei, je Datei andere); `*.ohne-mail.spec.ts` laufen nur mit `npx playwright test -c playwright.ohne-mail.config.ts` (eigener Server ohne `RESEND_API_KEY`): vorher per Release veröffentlichen, danach Einstellungen-Version wiederherstellen

## Wichtige Konventionen

- JS/TS-Variablen immer auf Englisch
- **Prismic API-IDs immer auf Englisch** (`snake_case`), Labels immer auf Deutsch
  - Richtig: `section_border`, `mobile_full_width`, `search_enabled`
  - Falsch: `sektion_rahmen`, `mobile_vollbreite`, `mit_suche`
  - **Achtung:** API-ID nur umbenennen wenn das Feld noch keinen Inhalt hat — sonst gehen Daten verloren
- TypeScript-Casts (`as any`) nie im Svelte-Template — immer im `<script>`-Block
- Scroll-Animationen: kein reaktiver State, nur `bind:this` + direktes `element.style` im RAF
- **Animationsfelder in Slice-Modellen:** Wenn eine Variation die Felder `animate`, `anim_direction`, `anim_delay` und `anim_duration` verwendet, stehen diese vier Felder immer als letzter Block in `primary` — nach allen Inhalts-, Layout- und Darstellungsfeldern. `Timeline` und `Galerie` sind Ausnahmen: Sie besitzen derzeit nur das Boolean-Feld `animate`, weil ihre Animation fest im Code definiert ist.
- Heading-Tags (`h1`–`h4`) haben globale Grössen in `app.css` — nie mit `text-*`-Klassen überschreiben
- CSS-Variablen (`--header-color` etc.) können leer sein → Store-Werte bevorzugen
- **Placeholder-Farbe ist global gelöst** (app.css): Tailwind-Preflight setzt fixes `#9ca3af`, wird überschrieben mit `color-mix(in srgb, currentColor 55%, transparent)`. Keine komponenten-lokalen `::placeholder`-Regeln schreiben — Ausnahme nur bei bewusst abweichender Farbe (z.B. `.code-input`)

## CSS-Konzept

Theme-Farben kommen zur Laufzeit aus Prismic (CSS-Variablen via `themeUpdater.ts`) — Tailwind kennt sie nur über Variablen. Jede Ebene hat eine feste Rolle:

| Ebene                                        | Zuständig für                                            | Beispiel                                                                      |
| -------------------------------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Tailwind-Utilities                           | Layout, Abstände, Grössen, Responsive                    | `flex gap-3 md:grid-cols-2`                                                   |
| Tailwind-Theme-Farben (`tailwind.config.ts`) | Einzelne Farb-Zuweisungen aus dem Theme                  | `text-page`, `bg-page-bg`, `border-page`, `text-panel`                        |
| `app.css` (zentrale Klassen)                 | Wiederkehrende Bausteine mit Theme-Bezug                 | `.btn-solid`, `.panel-tinted`, `.form-input`, `.text-muted`, `.collapse-body` |
| `updateContrastColors()` (themeUpdater)      | Abgeleitete, kontrastsichere Farben (WCAG AA)            | `--panel-bg`, `--panel-color`, `--btn-solid-color`                            |
| Inline `style:`                              | **Nur** Werte direkt aus dem CMS (z.B. Slice-`bg_color`) | `style:background-color={bgColor \|\| undefined}`                             |

Regeln:

- **Keine Inline-`style="…"`** für statische Werte oder Theme-Variablen — stattdessen Tailwind-Theme-Farbe oder zentrale Klasse; fehlt etwas: in `app.css` ergänzen
- **CMS-Farben in Slices:** Wrapper bekommt `class="color-scope"` + nur CSS-Variablen (`--scope-color`, `--scope-bg`); Tönungen/Rahmen/Buttons via `.scope-*`-Klassen. Auf **Komponenten** (`Bounded`, `PrismicLink` …) ist ein `style="…"`-Attribut nur mit CSS-Variablen/CMS-Werten erlaubt (dort gibt es keine `style:`-Direktive)
- **Kundenkonto** (`/konto`, alle Seiten inkl. Anmeldung/Registrierung/Passwort): Website-Stil (Seitenfarben, `Bounded`, `LoginCard`, `panel-tinted`), kein Admin-UI
- **Kundenkonto = Dashboard mit Kacheln:** `/konto` zeigt pro Bereich eine Kachel (`KontoKachel`, Kennzahl → `/konto/<bereich>`), Bereichsseiten im Rahmen `KontoPage` (Titel, «← Mein Konto»). Daten nur über `$lib/server/konto.ts` (`requireKontoUser`, `loadKonto…`, `…Active`). **Neuer Bereich:** Loader in `konto.ts` + Route `/konto/<bereich>` + Kennzahl in `/konto/+page.server.ts` + Kachel in `/konto/+page.svelte`
- **Kundenkonto nur mit bestätigter E-Mail:** Registrierung fragt nur Name + E-Mail, das Konto entsteht erst, wenn über den Mail-Link das Passwort gesetzt wird (`startRegistration()` → `setPasswordByToken()`, `src/lib/server/users.ts`). `locals.user` nur bei `isSessionValid()` (bestätigt, Sitzung nach der letzten Passwort-Änderung). Bereichs-Loader geben nur angezeigte Felder zurück (`toKontoBooking()`), nie ganze Datensätze
- **Systemseiten für einzelne Empfänger** (Links aus Mails, z.B. `/assistenz/lohn/<token>`): Landingpage-Prinzip ohne jede Leiste — keine Kopf-/Fusszeile, keine Rechtsleiste, kein Chat. Neue Routen dieser Art → Präfix in `SYSTEM_PAGE_PREFIXES` (`src/routes/+layout.svelte`); alle Seiten unter `/assistenz/` sind bereits erfasst
- **Bestätigungsseiten** (nach Buchung, Bestellung, Newsletter-An-/Abmeldung, Stornierung) **und Nachschlage-Seiten** (`/prismic-feldreferenz`, öffnet in neuem Tab → kein Button): gleiches Layout ohne Leisten, Route-ID in `SYSTEM_ROUTES` (`src/routes/+layout.svelte`), einziger Weg zurück: `$lib/components/HomeButton.svelte` («Zurück zur Homepage», in der Sprache des Besuchers) bzw. `BackButton.svelte` («Zurück»: vorherige Seite dieser Website, sonst Startseite); Abstand oben ohne Kopfzeile: `Bounded yPadding="sm"`
- **Admin** (`/admin`): neutrales, theme-unabhängiges UI-Kit `.admin-*` (app.css › Admin-UI), Kopfzeile via `AdminHeader.svelte` — keine eigenen Styles pro Seite; reduzierter Kontrast: kein reines Weiss/Schwarz, Farben nur über die Tokens `--admin-page`, `--admin-surface`, `--admin-text`, `--admin-dark`, `--admin-on-dark`, `--admin-on-color` … (app.css), nie `bg-white`/`text-white`/`text-black` oder Tailwind-Grautöne; Dunkelmodus per Knopf im Admin-Kopf (`AdminThemeToggle.svelte`, `localStorage` `klap_admin_theme`, vor dem ersten Zeichnen gesetzt in `AdminTheme.svelte`) überschreibt nur diese Tokens (`:root[data-admin-theme='dark']`) — neue Admin-Farben deshalb immer als Token
- **Admin mobil (ab 375 px):** Tabellen immer in `.admin-table-wrap` (scrollt seitlich mit Schatten-Hinweis), mehrspaltige Grids nur mit Breakpoint (`sm:grid-cols-2`, nie `grid-cols-2` für Formularfelder), keine festen Breiten (`min-w-[…]`, `w-[…px]`) ausserhalb von Tabellen
- **Mehrfachauswahl in Admin-Tabellen:** nur über `$lib/components/admin/`: `createSelection()` (`selection.ts`, eine pro Tabelle: Auswahl, Shift-Anker, Modus «Bereich auswählen») + `AdminSelectBox.svelte` (Kästchen pro Zeile mit `value` + `ids` in Anzeigereihenfolge, «Alle auswählen» im Kopf nur mit `ids`) + `AdminBulkActions.svelte` (Anzahl, Aktion → «Ausführen», Bestätigung mit {n}, Knopf «Bereich auswählen»). Shift-Klick/Shift+Leertaste und der Handy-Modus gelten damit in jeder Tabelle gleich — keine eigene Auswahl-Logik in Seiten, kein eigenes `<input>` (Commit-Check `check-form-controls`). Server: Form-Action `?/bulk` mit `action` + `ids` (JSON), Ergebnis als Hinweis über der Tabelle; neue Aktion → Eintrag in den Aktionen der Seite + `case` in `bulk`, dieselben Server-Funktionen wie die Einzelaktion
- **Seiten mit Inhalts-Elementen** immer über `$lib/components/SliceZone.svelte` rendern (nicht `@prismicio/svelte`): setzt die Felder für alle Slices um (`COMMON_SLICE_FIELDS` in `build-customtypes.js`: `invert_colors` «Seitenfarben umkehren», `y_padding` «Vertikaler innerer Abstand», `y_padding_same` «Innerer Abstand oben / unten gleich» (alle ausser Titelbereich/P5Grafik; «Ja» ergänzt den Abstand unten, «Nein» behält die Form des Slices) — `SliceShell` gibt sie per Kontext an das äusserste `Bounded` des Slices, ausser der Slice setzt `yPaddingSize`/`yPaddingSame` selbst oder `yPadding="none"`)
- **Inhalts-Elemente nur laden, wenn sie auf der Seite vorkommen:** Seiten-Routen holen die Komponenten im `+page.ts` mit `loadSliceComponents(slices)` (`$lib/slices/lazy.ts`, Zuordnung aus der generierten `slices/index.ts`) und geben `data.components` an `SliceZone` — nie `components` aus `$lib/slices` in öffentlichen Seiten importieren (lädt alle Elemente). Ausnahme: interne Werkzeuge (Katalog, Slice-Simulator, Slice-Vorschau)
- **Seitenfarben in Slices/Komponenten** nie aus `$theme.pageColor`/`$theme.pageBgColor`, sondern `pageColors()` (`$lib/stores/pageColors`) — sonst greift «Seitenfarben umkehren» nicht
- **Keine Tailwind-Palette-Farben** (`text-gray-500`, `bg-red-100` …) im öffentlichen Frontend — sie ignorieren das Theme. Ausnahme: Fehlermeldungen (`text-red-600`) und Admin
- **Fokus = Hover:** jede eigene `:hover`-Regel auch für `:focus-visible` schreiben (`:is(:hover, :focus-visible)`), nie `:focus` (bliebe nach Mausklick stehen). Tailwind `hover:`/`group-hover:` gelten automatisch auch bei `:focus-visible` (Plugin in `tailwind.config.ts`). Fokusrahmen global einfarbig (`app.css` › `@layer base`: `outline: 1px solid currentColor`), Schaltflächen in der Hover-Randfarbe — kein `focus:outline-none` ohne eigenen Ersatz
- **Kein `opacity-*` für Text** — zu wenig Kontrast; `.text-muted` verwenden (`opacity-*` nur für dekorative Elemente/Platzhalter)
- **Text auf eigenem Hintergrund** (Panels, Buttons) braucht eine kontrastgeprüfte Farbe: neue Fälle in `updateContrastColors()` ergänzen, nicht per Hand abdunkeln
- Wiederkehrende Kombinationen (≥ 2 Komponenten) als Klasse in `app.css`, nicht kopieren; komponenten-lokale `<style>`-Blöcke nur für wirklich Einmaliges
- **Seitenrand** (Abstand Inhalt ↔ Fensterrand): nur über `--page-gutter` (Theme «Seitenrand» `page_gutter`, Zuordnung in `src/lib/utils/pageGutter.ts`, Server + Browser + Design Studio). `Bounded` nutzt `px-[var(--page-gutter)]`; Vollbreite auf dem Handy mit `-mx-[var(--page-gutter)] md:mx-0` (+ `px-[var(--page-gutter)] md:px-0`) — nie `px-6`/`-mx-6` für den Seitenrand
- Theme-Farben unterstützen keine Opacity-Modifier (`bg-page/50`) — Tönungen über `color-mix()` in `app.css`

## Design Studio (KlapStudio, Ctrl+Shift+K)

- Feature `erweiterte_gestaltung`; Seite (Farben, Schrift), Kopf-/Fusszeile (Theme) und **alle Inhalts-Elemente** der Seite
- Inhalts-Elemente generisch aus dem Modell (`KlapStudioSliceFields.svelte`, `$lib/utils/sliceModels.ts`, lädt `model.json` erst beim Öffnen): alle Felder vom Typ Color, Boolean, Select, Number der Variante → **neues Gestaltungsfeld im Slice-Modell erscheint automatisch**, kein Studio-Code nötig. Schieberegler statt Zahlenfeld: Bereich in `RANGES` ergänzen
- **Farbsketch** (`text-bg-color.ts`, Maus X/Y → Hintergrund/Schrift) wirkt auf die Auswahl: Inhalts-Element (Ziel-Farbfelder wählbar, `applyColors()` in `KlapStudioSliceFields`), Kopf-/Fusszeile, sonst Seite. Der Sketch selbst setzt keine CSS-Variablen
- **Hover-Vorschau:** `<html data-studio-hover="links buttons header footer">` (`$lib/utils/studioHover.ts`, Regeln in `app.css` › «Design Studio: Hover-Vorschau») zeigt Hover-Farben ohne Maus auf dem Element — automatisch beim Hover-Farbfeld (`use:hoverPreview`, Feld-ID mit `hover`), dauerhaft per Knopf ◐. Neue Hover-Regel für Links/Schaltflächen → dort ergänzen
- Vorschau nur über Daten: `sliceOverrides` (`$lib/stores/designPreview`) → `SliceZone` mischt die Werte in `primary` und mountet das Element neu — **keine DOM-Eingriffe** in Slices aus dem Studio
- Speichern: `/api/design-slice` (Admin-Session, `PRISMIC_WRITE_TOKEN`) prüft jedes Feld gegen das Modell, Slice per `id` im Seiten-Dokument → «Migration Release»

## Service Worker

- Nur **einer**: SvelteKits `src/service-worker.ts` (Feature `pwa`, Registrierung in `svelte.config.js`), cacht auch Prismic-Bilder. Nie einen zweiten Service Worker registrieren — zwei auf demselben Scope ersetzen sich bei jedem Seitenaufruf (hängende Tabs)
- `static/sw.js` ist ein Selbstzerstörer für Besucher mit dem alten Worker — nicht wieder verwenden
- Im Dev-Server nie aktiv (`svelte.config.js`); das Layout entfernt dort installierte Worker (alle Branches teilen `localhost:5173`)

## Schriften (selbst gehostet, kein Google)

- Google-Schriften werden beim `npm run dev` / `build` von `scripts/self-host-fonts.js` nach `static/fonts/` geladen (gitignored): eine CSS pro Schrift (`/fonts/<slug>.css`) + woff2. Besucher laden nie von Google
- Quellen: vordefinierte Schriften `PRESET_FONTS` (`src/lib/fontSources.js`) + Prismic-Font-Dokumente mit Anbieter «Google» (Feld «Varianten»)
- Anbieter «Lokal»: Gruppe «Schriftdateien» (Datei aus der Mediathek, Gewicht, Stil) → Script lädt die Dateien ebenfalls nach `static/fonts/` und erzeugt `@font-face` (eigene Domain, keine CORS-Probleme)
- **Nie** `fonts.googleapis.com` / `fonts.gstatic.com` einbinden — Schrift-URL immer über `localFontCss(name)`
- Neues Font-Dokument in Prismic → wird beim nächsten Build/Dev-Start geladen (`npm run fonts` manuell)

## i18n

- **Niemals UI-Text hardcodieren** — jeden sichtbaren String über den `$_`-Store ausgeben
- Import im Template: `import { _ } from '$lib/stores/i18n'` → Verwendung: `{$_('Schlüssel')}`
- Neuen Key zuerst in `src/lib/i18n/translations.ts` eintragen (Key = deutscher Text, mind. `de-ch` + `en-us`)
- `translations.ts` enthält nur Daten; Funktion `t(key, lang)` immer aus `$lib/i18n/t` importieren, nie `translations.ts` direkt (sonst lädt der Browser alle Sprachen). Der Browser lädt pro Sprache ein eigenes Paket (`scripts/vite-plugin-i18n.js`, `virtual:i18n`) im Root-`+layout.ts`; Server hat alle Sprachen
- Gilt auch für interne Tools wie den Katalog
- **Gilt auch für Fallback-Strings im Code** — z.B. `|| 'Beauftragung'` → `|| t('Beauftragung', lang)` im Template, nicht im Server-Code
- **Gilt für alle hardcodierten Labels in Arrays**, z.B. `invoiceFields`-Labels in `beauftragung/+page.svelte` → `{t(f.label, lang)}` statt `{f.label}`
- **Jede neu erstellte oder bearbeitete Seite/Komponente**: alle sichtbaren Strings auf fehlende `t()`-Wraps prüfen, bevor die Aufgabe als erledigt gilt
- `scripts/check-i18n-keys.js` findet Schlüssel in `$_('…')`/`t('…')` ohne Eintrag in `translations.ts` (Warnung bei `npm run dev`/`build`; `npm run check:i18n` endet mit Fehler)

### Mehrsprachige Inhalte (Prismic)

- Hat das Prismic-Repo mehr als eine Sprache, braucht **jede statisch generierte Seite** eine Übersetzung in allen Sprachen (sonst 404 unter `/en-us/…`)
- `scripts/check-translations.js` prüft die Typen in `TRANSLATED_TYPES` (`page`, `leistung`, `ressource`) bei `npm run dev` und `npm run build` (nur Warnung); `npm run check:translations` endet mit Fehler bei Lücken
- Neuer Custom Type mit eigener (prerender-)Route → in `TRANSLATED_TYPES` (`src/lib/contentCheck.js`) ergänzen
- **Links immer über `$lib/components/PrismicLink.svelte`** (nicht `@prismicio/svelte`) bzw. `$linkHref(field)` (`$lib/stores/linkContext`): setzt URLs für Ressource/Leistung und hält Besucher in ihrer Sprache (`/en-us/…`). Neue Route ausserhalb `[[lang=lang]]` → in `UNLOCALIZED_ROUTES` (`src/lib/utils/documentLinks.ts`) eintragen
- Hreflang nur für echte Übersetzungen (`verified` in `allAlternates`, `+layout.svelte`), nie für geratene URLs; Sprach-Umschalter zeigt nicht übersetzte Sprachen durchgestrichen statt als Link
- Gemerkte Sprache (`klap_lang`): Inline-Script im `<head>` leitet vor dem ersten Rendern auf die Übersetzung um (Ziel aus den Hreflang-Tags)
- **Rechtliche Seiten:** eine Route `src/routes/[[lang=lang]]/[legal=legal]` für alle Slugs (`staticRoutes` in `src/lib/i18n/i18n.ts`, Matcher `src/params/legal.ts`). Neue rechtliche Seite → Eintrag in `staticRoutes` + Komponente in `[legal=legal]/+page.svelte`
- `check-translations.js` meldet auch Link-Probleme: Web-Links ohne führenden `/`, Links in Übersetzungen auf die Hauptsprache trotz vorhandener Übersetzung
- **Für Redakteure:** dieselbe Prüfung live unter `/admin/inhalte` (Dashboard «Inhalte prüfen»), mit Link zum Dokument in Prismic. Prüflogik nur in `src/lib/contentCheck.js` (Script + Admin), `TRANSLATED_TYPES` steht dort
- Prüfung meldet auch **unbekannte Tokens** `{{…}}` (mit Vorschlag bei Tippfehlern). Bekannt = `CODE_TOKENS` in `contentCheck.js` + Variablen aus Prismic. **Neuer Token im Code → in `CODE_TOKENS` eintragen**

## Cookie-Banner (Schweizer Recht, Opt-out)

- Rechtsgrundlage: Art. 45c FMG + DSG → informieren + Ablehnung ermöglichen (keine vorgängige Einwilligung wie in der EU)
- **Jeder Dienst, der Cookies setzt, im Browser speichert oder Daten (z.B. IP) an Dritte überträgt, muss in `src/lib/consent/services.ts` registriert werden** (Kategorie, Anbieter, Zweck, Speicher, Datenschutz-URL; Texte als i18n-Keys)
- Dienst gehört zu einer Funktion, die nicht jede Website nutzt (Konto, Warenkorb, Chat …) → `requires` im Dienst + Bedingung in `consentInUse` (`+layout.server.ts`); Dialog und Datenschutzerklärung zeigen nur Dienste aktiver Funktionen
- Nicht-funktionale Inhalte (iframes, externe Scripts) immer mit `<ConsentGate service="…" minHeight={…}>` umschliessen — nur dann erscheint der Banner auf der Seite und nur dann kann der Besucher ablehnen
- Banner erscheint nur auf Seiten, die einen nicht-funktionalen Dienst nutzen; Auswahl in `localStorage` (`klap_consent`); Footer-Link „Cookie-Einstellungen“ öffnet den Dialog
- Datenschutzseite listet die Dienste automatisch: funktionale immer, nicht-funktionale nur wenn im CMS-Inhalt gefunden (`src/lib/consent/siteServices.ts` scannt Embeds, `*map*`-URLs, externe iframes/Scripts). Neue Erkennungsmuster dort ergänzen
- **Eigene Videos** (MP4 aus der Prismic-Mediathek, Link-to-Media-Feld `video_file`) über `$lib/components/VideoFile.svelte` — kein Drittanbieter, kein ConsentGate; hat Vorrang vor YouTube/Vimeo (`EmbedFieldHandler` mit ConsentGate)
- Wird die Bedeutung gespeicherter Auswahlen geändert: `CONSENT_VERSION` in `src/lib/stores/consent.ts` erhöhen → Banner erscheint erneut

## Website-Suche (Feature `suche`, ab Professionell)

- Schaltfläche-Variante «Suche» = **Suche auf dieser Seite**: `SearchDialog.svelte` mit `scope="page"` → `$lib/utils/pageSearch.ts` durchsucht den gerenderten Hauptinhalt (auch zugeklappte Akkordeons), Klick öffnet das Akkordeon und scrollt zur Stelle; kein Index, funktioniert überall. Elemente ausschliessen: `data-page-search-ignore`
- **Website-Suche** (`scope="site"`, vorgesehen für eine Lupe in der Navigation, noch nicht eingebaut): **Pagefind** komplett im Browser (Open Source, kein Dienst, kein Consent)
- Index: `scripts/build-search-index.js` nach `vite build` → `build/pagefind/` (nur wenn die Variante im generierten Button-Modell aktiv ist). Lokal: `vite.config.js` liefert in `npm run dev` und `vite preview` den Index des letzten `npm run build` unter `/pagefind/` aus; ohne Build → Hinweis im Dialog
- Indexiert wird nur `<main data-pagefind-body>` auf Routen unter `[[lang=lang]]`, nie passwortgeschützte Seiten; ein Index pro `<html lang>` (wird serverseitig via `locals.htmlLang` → `hooks.server.ts` gesetzt)
- Inhalte, die erst im Browser laden (Eventmanagement, Termine …), sind nicht durchsuchbar; Teile ausschliessen mit `data-pagefind-ignore`

## Rezensionen (Feature `rezensionen`, ab Professionell)

- Slice «Rezensionen»: Google-Rezensionen (Feld «Google-Ort» = Place-ID oder «Name, Ort») + von Hand erfasste Rezensionen (Gruppe `reviews`, Plattform frei wählbar). Neue Plattform mit API → eigenes Modul `src/lib/server/<plattform>Reviews.ts` + Feld im Slice + Zweig in `/api/rezensionen`
- Google nur serverseitig (`src/lib/server/googleReviews.ts`, Places API (New), Env `GOOGLE_PLACES_API_KEY`): Besucher kontaktieren Google nie, keine Autorenfotos → kein Consent-Dienst. Ort kommt immer aus dem Slice in Prismic (`?doc=&slice=`), nie aus dem Request (sonst bezahlte Abfragen für beliebige Orte)
- Cache: 1 h pro Instanz + Netlify-CDN (`s-maxage=3600`), nicht bei Vorschau-Cookie. Google liefert max. 5 Rezensionen; Autor-Link + «Google» bleiben sichtbar (Attributionspflicht)

## Kartenpunkt (Karten-Felder)

- Alle Felder für einen Punkt auf der Karte heissen «Kartenpunkt» (Text-Feld, Platzhalter «OSM-Link oder Koordinaten, z.B. 47.3769, 8.5417»): `map_url`, `location_map_url`, `geo_koordinaten`, `Event.map_point`
- Parser `src/lib/mapPoint.js` (`parseMapPoint`): Koordinaten, OSM (inkl. Kurzlink), Google (Shortlinks via `/api/maps-embed`), Apple, swisstopo → Anzeige **immer OpenStreetMap** (`osmEmbedUrl`, `osmMarkerUrl`, `osmDirectionsUrl`)
- Google-Kurzlinks (`maps.app.goo.gl`) bleiben erlaubt: Server `resolveGoogleShortLink()`, Browser `resolveMapPoint()` (`mapUrl.ts`) via `/api/maps-embed` — Karten-Felder deshalb immer über diese Funktionen auswerten, nicht nur `parseMapPoint`
- Neues Karten-Feld → Label/Platzhalter wie oben + API-ID in `MAP_POINT_FIELDS` (`contentCheck.js`), Karte mit `GoogleMap.svelte` bzw. `use:whenShown` erst laden, wenn sichtbar

## Bilder von Fremden (Uploads, andere Websites)

- Öffentlich ausgelieferte Bilder nur über `safeImageResponse()` (`src/lib/server/safeImage.ts`): JPEG, PNG, WebP, erkannt am Datei-Inhalt, mit Schutz-Headern (`/api/og-proxy`, `/api/aufgabe-foto`). **Nie den angegebenen Typ übernehmen oder `image/*` durchlassen** — ein SVG kann Scripts unter unserer Adresse ausführen. Datei-Felder: `accept` mit denselben drei Typen (iPhone wandelt HEIC dann in JPEG um)
- **Adressen, die Besucher angeben können, lädt der Server nur mit `publicFetch()`** (`src/lib/server/publicFetch.ts`: `/api/og`, `/api/og-proxy`, `/api/favicon`), nie mit `fetch()`: prüft die IP-Adresse der Verbindung und jede Weiterleitung (nichts Internes, SSRF), mit Grössen- und Zeitlimit. Keine eigenen Listen mit Hostnamen

## Sicherheits-Header

- Auf allen Seiten: Einbetten nur durch die eigene Website und Prismic (`frame-ancestors`), `nosniff`, `Referrer-Policy`, `Permissions-Policy` (Kamera, Mikrofon, Standort gesperrt). Werte **an zwei Stellen gleich**: `src/lib/server/securityHeaders.ts` (dynamische Seiten, via `hooks.server.ts`) und `netlify.toml` (vorgebaute Seiten); ein Test vergleicht sie
- Eigene Header einer Route haben Vorrang. Neue Route mit Token oder persönlichen Daten in der Adresse → `PRIVATE_ROUTES` ergänzen (nie `no-referrer`: Formulare schlagen dann fehl)
- Website soll auf einer fremden Seite eingebettet werden oder braucht Kamera/Standort → an beiden Stellen freigeben

## Anfragelimits (öffentliche Endpunkte)

- Öffentlicher Endpunkt, der Mails verschickt oder Kosten auslöst → `isRateLimited(scope, ip)` (`src/lib/server/rateLimit.ts`), neue Funktion = Eintrag in `LIMITS`; nie eigene Zähler im Arbeitsspeicher (zählen nur pro Server-Instanz). Bestellung, Chat, Assistenz-Personalien, Registrierung, Passwort-Link, Newsletter, Kunden-Code, Termin- und Ressourcen-Buchung, `/api/form` haben eines; Status 429 muss das Formular anzeigen. Buchungen des Admins zählen nicht; bei den Browser-Tests (`MAIL_CAPTURE_DIR`) ausgeschaltet
- Zählt über alle Instanzen: Blob-Store `rate_limits`, ein Eintrag pro Anfrage (IP nur als HMAC), abgelaufene werden nebenbei gelöscht. Speicher nicht erreichbar → Anfrage erlaubt, Limit gilt dann nur pro Instanz

## Netlify Blobs

- **Zugang** nur in `src/lib/blobAccess.js` (auch für `netlify/functions`): zuerst der kurzlebige Zugang von Netlify, der nur für diese Site gilt (`NETLIFY_BLOBS_CONTEXT`, einzige erlaubte Stelle mit `process.env`), sonst `NETLIFY_SITE_ID` + `NETLIFY_TOKEN` (persönlicher Token, öffnet **alle** Sites). Den Zugang von Netlify erhalten nur moderne Funktionen (`export default`): die Zeitfunktionen und die Website selbst dank `@sveltejs/adapter-netlify` v6 (v3 erzeugte die alte Art, v7 braucht SvelteKit 3). Was gilt, steht unten im Admin-Dashboard
- `getBlobStore(name)` bei jeder Verwendung aufrufen, nie in einer Modul-Variablen behalten (Zugang läuft ab); liest immer «strong». Eingerichtet? → `blobAccessSource()`
- **Region:** jeder Store nur über `getBlobStore()` (`src/lib/server/blobStore.ts`), nie `getStore()` direkt — Region pro Branch aus `slicemachine.config.json` `"blobRegion"` (fehlt = `us-east-2`, Netlify-Standard). Ein Aufruf ohne Region sieht Daten einer anderen Region nicht. Region wechseln = Daten migrieren: `scripts/migrate-blobs-region.mjs`, Ablauf `docs/blobs-region.md`

## Teilen-Bild (`meta_image`)

- Reihenfolge (`+layout.svelte`): Bild der Seite → Einstellungen der Sprache → Einstellungen der Hauptsprache (`mainShareImage`, `+layout.server.ts`)
- **Seiten mit «Keine Indexierung»** (`no_index` der Seite bzw. `data.no_index` einer Route) übernehmen nichts SEO-Relevantes aus den Einstellungen: nur eigenes Bild, eigener Titel ohne « | Website-Name», eigene Beschreibung; ohne Bild keine `og:image`-Tags (`pageNoIndex` in `+layout.svelte`). «Ganze Website nicht indexieren» ist davon ausgenommen
- **Leeres `meta_image` auf Seiten ist gewollt** — Prismic-Prüfung `share_image` (Content checks / MCP) ignorieren, keine Seiten «reparieren». Prüfen nur: «Meta Image» in den Einstellungen der Hauptsprache gesetzt, mind. 1200×630

## Prismic-Vorschau

- `/api/preview` setzt das Cookie `io.prismic.preview` mit **Ablauf nach 1 Stunde** (`maxAge`); `createClient({ cookies })` liest damit überall den Vorschau-Stand statt der veröffentlichten Fassung
- **Ungültiges/abgelaufenes Token** → `hooks.server.ts` löscht das Cookie (`dropInvalidPreviewCookie`, `src/lib/server/previewCookie.ts`, einmal pro Token geprüft, Netzwerkfehler behalten es). Ohne das scheitert jede Prismic-Abfrage → ganze Website auf der Fehlerseite (404 «Navigation fehlt»)
- **Hinweis «Vorschau aktiv – Vorschau beenden»** (`PreviewNotice.svelte` im Root-Layout, Popover API): erscheint nur, wenn das Cookie gesetzt ist und die Prismic-Leiste nach 5 s fehlt (Brave/Safari/private Fenster blockieren sie: Script von prismic.io, Drittanbieter-Cookies). «Vorschau beenden» löscht das Cookie und öffnet die Seite ohne `/preview`. **Nie bei sichtbarer Leiste anzeigen:** Die Vorschau ist auch eine Sitzung bei prismic.io; die Leiste setzt ein gelöschtes Cookie aus dieser Sitzung neu — beenden kann sie nur das Kreuz der Leiste (`closeSession`)
- Diagnose bei altem Stand: privates Fenster bzw. `curl` gegen die Seite. Redakteurs-Anleitung: Kapitel «Vorschau»

## Prismic nicht erreichbar

- **Nur ein fehlendes Dokument ist ein 404.** In Loads Prismic-Fehler mit `rethrowUnlessNotFound(e, kontext)` (`src/lib/server/prismicErrors.ts`) prüfen, erst danach das eigene 404 werfen: Netzwerkfehler, Zeitüberschreitung, Prismic-Störung → 503 «Prismic nicht erreichbar» (sonst «Seite nicht gefunden» bzw. in Zweitsprachen das Fenster «Übersetzung fehlt» mit Umleitung)
- Zeitgrenze 15 s pro Anfrage in `createClient()` (`src/lib/prismicio.ts`, eigener `AbortController` + Timer — `AbortSignal.timeout()` hält SvelteKits `Request` nur schwach)
- Fällt das Root-Layout aus, zeigt SvelteKit `src/error.html` (statisch, DE + EN, ohne Theme); Fehler einzelner Seiten `+error.svelte` (503 = «Website vorübergehend nicht erreichbar»)

## Prismic Link-Felder in Custom Types

- **NIEMALS `"select": "document"` setzen** auf Link-Feldern — das blockiert externe URLs (Web Links) komplett!
- `"select": "document"` + `"customtypes": ["page"]` = nur interne Seiten, keine Web URLs möglich
- **Richtig:** `"customtypes": ["page"]` OHNE `select` property → erlaubt Web URLs UND Prismic-Links auf Pages
- **Grund:** Ein fehlerhaft konfiguriertes Link-Feld blockiert externe Links in ALLEN Projekten
- **Ausnahme:** Reine Verknüpfungen auf genau einen Inhalts-Typ, bei denen eine Web-Adresse keinen Sinn ergibt (z.B. Angebot → «Ort», Arbeitstag → «Buchbares Angebot»), dürfen `"select": "document"` behalten — die Regel gilt für Navigations- und Inhaltslinks
- **Links auf gated Typen (Ressource, Leistung) in der Navigation:** `gating.json` → `features.<feature>.linkTargets` (z.B. `ressourcenbuchung` → `["ressource"]`); `build-customtypes.js` ergänzt die Typen bei aktivem Feature im Link-Feld der Navigation (Quelle `customtypes/navigation/base.json`, `index.json` generiert). Die URL setzt `src/lib/utils/documentLinks.ts` (Route-Präfix pro Typ) — **nie in den Route Resolver** (Repos ohne den Typ lehnen jede Abfrage ab). Neuer Typ mit eigener Route → `ROUTE_PREFIX` + `linkTargets` ergänzen

## Git-Strategie (Kern + Kunden-Branches)

Details: `docs/git-strategie.md`

- `main` = Kern; fliesst per `git merge main` in alle Branches
- **Alle Websites 1:1 wie `main`**, unabhängig vom Plan; eigen ist nur `slicemachine.config.json`. Einzige Ausnahme: `klap-web-ch` (**nie nach `main` mergen**, nur reine Kern-Commits per `cherry-pick`)
- Änderungen und Fixes immer auf `main`, dann `git merge main` in alle Branches — nie Cherry-Picks oder eigene Änderungen in Kunden-Branches. Kontrolle: `git diff --name-only main <kunde>` zeigt nur `slicemachine.config.json`
- **Nach jedem Cherry-Pick nach `main` sofort `git merge main` im Ursprungs-Branch** — sonst bleibt die Merge-Base alt und spätere Änderungen auf `main` an denselben Zeilen erzeugen Konflikte
- Kundenwunsch: reicht Konfiguration? Sonst Option oder (exklusives) Feature auf `main`

## slicemachine.config.json Protection

- **Datei ist Branch-spezifisch** — `main` hat `"plan": "individuell"`, andere Branches können andere Pläne haben
- **Automatischer Schutz via `.gitattributes`**: `slicemachine.config.json merge=ours` (gitignored, nicht manuell editieren)
- Git-Merge: Behält immer die lokale Version, nie die Remote-Version übernehmen
- **Grund:** Ein Merge von klap-web-ch nach main würde den Plan überschreiben und Funktionen sperren

## Button-Stile

### Workflow: Neuen Button-Stil erfassen

1. In **`gating.json`** → `button_stile`: neuen Eintrag anlegen (nur Slug + Label):
   ```json
   "meinStil": {
     "label": "Mein Stil"
   }
   ```
2. `npm run dev` neu starten → Stil erscheint in Slice-Dropdowns und im Theme-Formular
3. In Prismic **Theme**-Dokument → Generell → Button-Stile: Eintrag mit gleichem Label + Farben ausfüllen
4. Committen (nur `gating.json`)

### Nach Branch-Merge mit neuen Button-Stilen

- Neue Stile aus `gating.json` erscheinen nach Neustart automatisch im Dropdown
- Ohne Theme-Konfiguration greift der CSS-Fallback auf die Standard-Button-Farben des Themes
- Für projekt-spezifische Farben: Theme-Dokument in Prismic öffnen und Stile ergänzen

### Technisches Konzept

- `gating.json button_stile` = Code-seitige Quelle (git-versioniert): Slug → Label + optionale Defaults
- Theme-Dokument = Content-seitige Quelle (Prismic): visuelle Overrides
- `themeUpdater.ts` wendet zuerst gating-Defaults an, dann Theme-Werte als Override
- Slug-Berechnung: Label → `toSlug()` → CSS-Var-Suffix (z.B. `--btn-mein-stil-color`)

## Feature-Flag-System

### Übersicht

| Datei                                                           | Zweck                                                           | Committed |
| --------------------------------------------------------------- | --------------------------------------------------------------- | --------- |
| `gating.json`                                                   | Einzige Konfigurationsquelle: Pläne, Features, Gating-Regeln    | Ja        |
| `slicemachine.config.json`                                      | Wählt den aktiven Plan (`"plan": "starter"`)                    | Ja        |
| `scripts/build-customtypes.js`                                  | Liest `gating.json` + `base.json` → generiert Output            | Ja        |
| `src/lib/slices/*/base.json`                                    | Slice-Quelldatei (kein `_meta` mehr nötig)                      | Ja        |
| `src/lib/slices/*/full.json`                                    | Slice mit Extra-Variationen (für Features)                      | Ja        |
| `src/lib/slices/*/model.json`                                   | Generiert — gitignored                                          | Nein      |
| `customtypes/*/index.json`                                      | Generiert — gitignored                                          | Nein      |
| `customtypes/_features/{feature}/customtypes/{type}/index.json` | Quelle für Custom Types mit Feature-Gate                        | Ja        |
| `customtypes/_plans/{plan}/customtypes/{type}/index.json`       | Quelle für Custom Types mit Plan-Gate (z.B. `ort`)              | Ja        |
| `src/lib/generated/prismic-field-reference.json`                | Generiert (planabhängig, auch bei `npm run build`) — gitignored | Nein      |

**Page, Settings, Navigation, Theme:** Quelle `customtypes/<typ>/base.json`, `index.json` generiert (Feld-Gates in `gating.json` → `customTypes.<typ>.fields`, z.B. `theme.nav_dropdown_blur` → `erweiterte_gestaltung`). Änderungen am Modell in `base.json`, nie in `index.json`.

**Gated Custom Types:** `customtypes/{type}/index.json` ist nur eine Kopie der Quelle in `_features/` bzw. `_plans/` und wird bei inaktivem Gate gelöscht. Änderungen in der Slice Machine UI landen in der Kopie → das Script überschreibt sie nicht, sondern warnt mit dem `cp`-Befehl, um sie in die Quelle zu übernehmen. Neuer Custom Type mit Plan-Gate: Quelle unter `_plans/{plan}/…` anlegen + Pfad in `.gitignore` ergänzen.

### gating.json — Struktur

```json
{
	"plans": {
		"starter": { "label": "Basis" },
		"professional": { "label": "Professionell", "extends": "starter" },
		"individuell": { "label": "Individuell", "extends": "professional" }
	},
	"features": {
		"ecommerce": { "label": "E-Commerce", "plans": ["individuell"] }
	},
	"customTypes": {
		"leistung": { "feature": "ecommerce" }
	},
	"slices": {
		"Akkordeon": {
			"plan": "professional", // Slice-Ebene: ganzer Slice gesperrt
			"fields": {
				"mit_suche": { "plan": "professional" } // Feld-Ebene
			},
			"variations": {
				"leistungen": { "feature": "ecommerce" } // Variations-Ebene
			}
		}
	}
}
```

### Feature-Schalter pro Kunde (`slicemachine.config.json`)

- Zusatz-Features und Abschaltungen gehören in die **committete** `slicemachine.config.json` des Branches (branch-eigen, `merge=ours`): `"features": [...]` (über den Plan hinaus), `"featuresDisabled": [...]`, `"adminSectionsDisabled": [...]`
- Wirkt überall gleich: `build-customtypes.js` (Modelle), `src/lib/server/features.ts` (`FEATURE_*`, statischer Import → Build-Zeit, gilt in Production), Admin-Dashboard
- Agency-Editor (`/agency/gating`) schreibt diese Felder — nur auf dem lokalen Dev-Server, danach committen und deployen. Erinnerung: Editor zeigt nach dem Speichern bzw. bei nicht committeter Config einen Hinweis, `npm run dev` warnt ebenfalls (`configUncommitted()`)
- Lesen/Schreiben nur über `src/lib/gatingOverrides.js`. Die frühere `gating.overrides.json` (gitignored) wirkte nur lokal und wird nicht mehr gelesen; Reste meldet `npm run dev` mit Warnung
- Ohne `"plan"` gilt überall «basis»
- **Exklusive Kern-Features:** Feature in `gating.json` mit `"plans": []` = Code im Kern, aber in keinem Plan → nur Branches mit `"features": ["<id>"]` haben es (z.B. vorerst nur bei einem Kunden anbieten). Editor: Plan-Definition «Exklusiv (kein Plan)», Übersicht zeigt die Branches mit Schalter (lokal per git). Freigeben = Plan zuordnen, danach Schalter in den Branches entfernen
- **`klap-web-ch` hat immer alle Features** (auch exklusive): Plan mit `"allFeatures": true` in `gating.json`. Prüfung nur über `planIncludesFeature()` (`src/lib/gatingOverrides.js`, genutzt von `features.ts`, `build-customtypes.js`, `check-anleitung.js`, Agency-Editor) — nie eigene `def.plans`-Abfrage schreiben
- **Branch-Features** (Code nur auf einem Branch, z.B. Katalog auf `klap-web-ch`): Definition in `slicemachine.config.json` → `"branchFeatures": { "<id>": { "label", "env"? } }`, einschalten mit `"features"`. Nie in `gating.json` (Kern). `effectiveGating()` (`gatingOverrides.js`) führt sie mit `gating.json` zusammen (Kern-ID gewinnt); im Code `branchFeatureActive('<id>')` (`features.ts`). Editor: Karte «Features nur auf diesem Branch». Keine Gates für Modelle

#### Agency-Editor: lokal vs. Production

|                                    | Lokal (`npm run dev`)                                       | Production                                                                |
| ---------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------- |
| Plan + Feature-Schalter des Kunden | speichern in `slicemachine.config.json` **dieses Branches** | nur anzeigen («Speichern» gesperrt)                                       |
| Plan-Definition (Feature → Paket)  | speichern in `gating.json`, gilt für **alle** Branches      | nur anzeigen                                                              |
| Modelle (Custom Types, Slices)     | werden beim Speichern neu erzeugt (`build-customtypes.js`)  | —                                                                         |
| Angezeigter Stand                  | Dateien auf dem Rechner                                     | Stand des letzten Deploys (`gating.json` + Config beim Build eingebunden) |

Grund: Netlify-Functions können keine Dateien dauerhaft ändern; Plan/Schalter müssen über Git laufen, damit Modelle, Prismic und Website zusammenpassen.

Ablauf Änderung bei einem Kunden:

1. Lokal auf den Kunden-Branch, `npm run dev`, `/agency/gating` öffnen
2. Plan/Schalter setzen, speichern (Editor erinnert ans Committen)
3. Modelle geändert (neue Variante, neuer Custom Type) → `slicemachine push`
4. Committen + pushen → Netlify-Deploy; erst dann gilt es live

`gating.json` (Plan-Definition) ist Kern → Änderungen auf `main`, dann in die Kunden-Branches mergen. Plan/Schalter eines einzelnen Kunden → nur auf dessen Branch.

### Plan-Hierarchie & Features

- Pläne sind hierarchisch via `extends`: `individuell → professional → starter`
- `activePlanChain` = aktueller Plan + alle Eltern, z.B. `["individuell", "professional", "starter"]`
- Ein Feature ist aktiv wenn mindestens ein Eintrag aus `feature.plans` in `activePlanChain` vorkommt
- **Gating-Regel**: `{ plan: "professional" }` → aktiv bei professional + individuell (nicht starter)

### Gating-Ebenen in gating.json.slices

| Ebene     | Schlüssel                                    | Effekt wenn inaktiv                       |
| --------- | -------------------------------------------- | ----------------------------------------- |
| Slice     | direkt `plan`/`feature` auf dem Slice-Objekt | `model.json` wird nicht generiert         |
| Variation | `variations.{id}.plan/feature`               | Variation erscheint nicht in `model.json` |
| Feld      | `fields.{key}.plan/feature`                  | Feld fehlt in allen Variationen           |

`features: ["a", "b"]` statt `feature` = **oder**-Gate (aktiv, wenn eines der Features aktiv ist), z.B. die Rechnungsfelder in `customTypes.settings.fields`.

### Variationen aus full.json

Extra-Variationen (die nicht in `base.json` stehen) werden in `full.json` definiert.
`gating.json slices.{Name}.variations` steuert welche davon aktiv sind — ersetzt die alten `customtypes/_features/*/slices.json`.

### Tab-Overlays für Custom Types (page/settings)

Inhalt bleibt in `customtypes/_features/{feature}/page.json` bzw. `settings.json`.
Aktiv wenn das Feature aktiv ist — keine Deklaration in `gating.json` nötig.

### Workflow bei Planänderung

1. `slicemachine.config.json` → `plan` ändern
2. `npm run dev` → Script generiert neue `model.json` + `index.json`
3. `git diff` → `slicemachine.config.json` + evtl. `full.json` committen
4. `slicemachine push`

**Push ohne Slice-Machine-Login:** `npm run push:models` (Trockenlauf) bzw. `npm run push:models -- --apply` überträgt die generierten Modelle per Write-Token über die Types API (`scripts/push-models.js`, löscht nie, behält Slice-Screenshots) — für Kunden, deren Prismic-Konto ihnen allein gehört (Prismic verbietet geteilte Passwörter). Token immer über `prismicWriteToken(env, repositoryName)` (`src/lib/prismicWriteToken.js`): lokal `PRISMIC_WRITE_TOKEN_<REPO>` je Kunde in `.env`, sonst `PRISMIC_WRITE_TOKEN`.

### Neuen Slice erstellen und allen Branches verfügbar machen

1. Slice via Slice Machine UI erstellen
2. In Slice Machine UI den Slice der Page-Slice-Zone zuweisen (Custom Type → Page → Slices → Add)
3. **`customtypes/page/base.json` manuell ergänzen** — das ist der entscheidende Schritt:
   ```json
   "slices": { "config": { "choices": {
     "mein_neuer_slice": { "type": "SharedSlice" }
   }}}
   ```
4. Alles committen: `src/lib/slices/NeuerSlice/` + `customtypes/page/base.json`
5. `slicemachine push`
6. Branch in andere Branches mergen → `base.json` bringt den Eintrag automatisch mit

**Warum:** `customtypes/page/index.json` ist gitignored (generiert). Die Slice Machine UI schreibt nur dort hin. Nur `base.json` ist versioniert und damit branch-übergreifend gültig.

**Frühwarnung:** `npm run dev` warnt automatisch wenn `index.json` Slices enthält, die in `base.json` fehlen:

```
⚠ page/base.json fehlen Slice-Choices, die in index.json vorhanden sind: → mein_neuer_slice
```

## Agency-Bereich (`/agency/*`)

- Anmeldung mit `AGENCY_SECRET` (gemeinsam: `src/lib/server/agencyAuth.ts`), Login im Website-Stil (`LoginCard`), Editor im neutralen Admin-UI
- `/agency/gating`: Plan + Feature-Schalter
- `/agency/feldreferenz`: Beschreibungen (DE/EN) für die Prismic-Feldreferenz der Website-Betreiber (`/prismic-feldreferenz`) → `src/lib/fieldDescriptions.json` (committet, auf `main` pflegen, gilt für alle Branches; Schlüssel `<Custom Type oder Slice>.<Feld-API-ID>`). Ohne Eintrag: automatischer Text aus `build-customtypes.js`
- Dateien, die committet werden, sind nur im lokalen Dev-Server bearbeitbar

## Admin-Anmeldung

- Login unter `/admin` mit `ADMIN_SECRET` → signiertes Session-Cookie `admin_session` (HttpOnly, 8 h; mit „Angemeldet bleiben“ 14 Tage), Logout im Dashboard
- **Neues Gerät → zusätzlich Code per Mail** (`src/lib/server/adminCode.ts`, 6 Ziffern, 10 Min., 5 Versuche) an `getNotifyTo()`; danach gilt das Gerät 30 Tage als bekannt (`admin_device`). Ohne Code nur: Mailversand nicht eingerichtet (Warnung im Dashboard), aktive Agency-Anmeldung im selben Browser (Notweg, wenn Mails nicht ankommen), Dev-Server ohne `MAIL_TEST_TO`/`MAIL_CAPTURE_DIR`. Resend oder Prismic gestört → keine Anmeldung nur mit Passwort. Mail-Text `adminMails.ts`, Vorschau `/admin/dashboard/e-mails`
- **Anmelde-Cookies nur mit `loginHmac()` signieren** (enthält `ADMIN_SIGN_SECRET`, pro Site ein eigener Zufallswert; ohne ihn übergangsweise `NETLIFY_TOKEN`; fehlt beides → Hinweis unten im Dashboard), nie mit `ADMIN_SECRET` allein: Das ist das Passwort selbst, wer es kennt, könnte Cookies fälschen. `ADMIN_SIGN_SECRET` setzen/ändern → alle Admin-Sitzungen und bekannten Geräte ungültig
- **Alle `/admin/*`-Routen werden zentral in `hooks.server.ts` geschützt** — keine eigenen Secret-Prüfungen in Seiten/Actions, **nie `?secret=` in Links, Formularen oder Fetches**
- `?secret=` meldet **nie** an (sonst Passwort-Raten ohne Sperre): `hooks.server.ts` entfernt es nur aus der Adresse, `isAuthorizedAdminAction()` akzeptiert nur Aktions-Token oder Admin-Session
- **Links in E-Mails** (Freigaben/Bestätigungen): `adminActionToken(action, id)` aus `src/lib/server/adminAuth.ts` statt Admin-Passwort; prüfen mit `isAuthorizedAdminAction()`
- **Seiten hinter diesen Links** (`/api/bestaetige-buchung`, `/api/freigabe-aufgabe`, `/api/freigabe-abrechnung`): HTML nur mit `` html`…` `` + `actionPage()` (`src/lib/server/actionPage.ts`: maskiert jeden Wert, CSP ohne Scripts) — nie Werte in rohe HTML-Strings setzen. GET zeigt nur an, ausgelöst wird per Knopf (POST), weil Mail-Scanner Links öffnen
- APIs für Admins ausserhalb von `/admin` (z.B. `/api/design-theme`): `isAdmin(cookies)`
- **Neue Schnittstelle oder Form-Action ausserhalb von `/admin`** → in `src/lib/server/protectedEndpoints.test.ts` eintragen: `PROTECTED` (mit Anmeldung, der Test ruft sie ohne auf) oder `PUBLIC` (bewusst öffentlich, mit Grund); ohne Eintrag schlägt `npm test` fehl
- `ADMIN_SECRET` ändern → alle Sessions und alle Aktions-Links werden ungültig
- **Passwortgeschützte Seiten:** Seiten-Passwort nur im Admin (`/admin/seiten`), gespeichert als scrypt-Hash im Blob-Store `seiten_passwort` (`src/lib/server/pagePassword.ts`, `loadPagePassword()`); **nie in Prismic** (Content API öffentlich) — das alte Feld `settings.page_password` gilt nur noch als Übergang, solange im Admin keins gesetzt ist, wird nie an den Browser gegeben (`withoutSecrets` im Root-Layout) und von «Inhalte prüfen» gemeldet. Login mit `loginThrottle` (Scope `page`). Cookie `klap_auth` = Ablaufzeit + Signatur (`src/lib/server/pageAuth.ts`, Schlüssel `signKey`), nie das Passwort selbst; Seiten-Passwort ändern → alle Freigaben ungültig. **Geschützte Seiten werden nie vorgerendert** (`[uid]/+page.server.ts`: `building` → 404, keine Datei → Server-Funktion); sonst liefert Netlify eine feste Login-Weiterleitung aus (Endlosschleife) Weiterleitung nach Login nur auf relative Pfade (`safeRedirectPath`)

## Anmeldungen (alle Logins)

- Admin, Kundenkonto, passwortgeschützte Seiten, Agency-Editor, Aufgabenliste: gemeinsame Komponenten `src/lib/components/auth/` — `RememberMe.svelte` („Angemeldet bleiben“, Feld `remember`), `CancelLogin.svelte` („Abbrechen“ + Escape → vorherige Seite dieser Website, sonst Startseite), `LoginCard.svelte` (Login im Website-Stil), `CodeInput.svelte` (Code aus einer Mail)
- Dauer zentral in `src/lib/auth/remember.ts` (`REMEMBER_DAYS` = 14); Server liest den Haken mit `wantsRemember(formData)`. Ohne Haken: Admin 8 h, Seiten-Passwort 24 h, Agency 1 h, Kundenkonto Browser-Sitzung (Server max. 1 Tag)
- Neue Anmeldung → dieselben Komponenten + `wantsRemember()` verwenden
- **Schutz gegen Passwort-Raten** (Admin, Agency): `src/lib/server/loginThrottle.ts` — pro Anmeldung + IP (nur Hash gespeichert, Blob-Store `login_attempts`) nach 5 Fehlversuchen in 15 Min. gesperrt, jede weitere Sperre doppelt so lang (max. 24 h), richtiges Passwort setzt zurück; gesperrte IP wird gar nicht geprüft. Store nicht erreichbar → Anmeldung bleibt möglich. Neue Anmeldung mit gemeinsamem Passwort → `loginLockedMinutes` / `loginFailed` / `loginSucceeded` verwenden
- **Kundenkonto** (`/konto/anmelden`): `accountLockedMinutes` / `accountLoginFailed` / `accountLoginSucceeded` — 5 Fehlversuche pro E-Mail + IP, 20 pro IP über alle Adressen (Erfolg setzt nur E-Mail + IP zurück); unbekannte Adressen gleich behandelt. IPv6 zählt überall pro /64-Netz (`clientNetwork`)
- **Buchungsreferenz** (Check-in/-out, Aufgaben): öffentliche Endpunkte nur über `lookupReferenz()` (`src/lib/server/buchungsReferenz.ts`), nie `getBuchungByReferenz()` direkt — 10 falsche Codes pro IP → 429 `code: 'LOCKED'`. Geheime Codes nie mit `Math.random()`, sondern `randomInt`/`randomUUID` aus `node:crypto`

## Admin-Panel — Rechnungen & Kunden

### Rechnungsverwaltung (`/admin/rechnungen`)

**Datenstruktur:** `ManualInvoiceRecord` mit:

- `id`: eindeutige Blob-ID (`${Date.now()}_${uuid}`)
- `invoiceNumber`: `INV-${timestamp}` (für PDF/E-Mail)
- `status`: `'gespeichert' | 'gesendet'` (Versand-Status)
- `paymentStatus`: `'offen' | 'bezahlt'` (Zahlungs-Status, manuell editierbar)
- `paymentMethod`: `'rechnung' | 'bar'` (woher die Rechnung kam)
- `date`, `vorname`, `nachname`, `firma`, `email`, `adresse`, `plz`, `ort`, `land`
- `items`: Array von Leistungsposten (description, quantity, unitPrice)
- `notes`: optionale Notizen
- `emailSentAt`: Timestamp wenn E-Mail versendet wurde
- `currency`: Währung (z.B. 'CHF')

**Workflows:**

1. **Manuelle Rechnung erstellen:**
   - Kunde aus Dropdown wählen (oder "Neuer Kunde" inline erfassen)
   - Leistungsposten hinzufügen
   - PDF Vorschau
   - Speichern (optional: E-Mail versenden)

2. **Existierende Rechnung bearbeiten:**
   - Tab "Bearbeiten": Kundenangaben, Leistungsposten, Notizen, **Zahlungsstatus** ändern
   - Tab "Anzeigen": Vorschau der gespeicherten Daten
   - Tab "PDF": PDF generieren/laden

**Duplikat-Prüfung:**

- E-Mail ist primäres Merkmal (case-insensitive)
- Falls keine E-Mail: Prüfung nach Name (Vorname + Nachname)
- Verhindert doppelte Kundenerträge

### Rechnungsmodul (`src/lib/server/invoicing/`) — für alle Features

- **Jede Rechnung nur über `createInvoice()`** (`$lib/server/invoicing`): rendert das PDF (`pdf.ts`, einziger Renderer) inkl. **Schweizer QR-Zahlteil** und speichert im Blob-Store `manuelle_rechnungen` (sichtbar in `/admin/rechnungen`). Versand macht der Aufrufer (eigener Mail-Text, `invoiceAttachment()`) oder `sendInvoiceMail()` (setzt «gesendet»)
- Nutzer: Checkout `/api/invoice` (`source: 'checkout'`/`'event'`), Admin `/admin/rechnungen` (`'admin'`), Terminbuchung (`'terminbuchung'`, Einstellung «Rechnungsstellung» (`booking_invoice`, nur Angebote mit «Preis»; aus = keine Rechnungen, die Stornogebühr wird nur in der Mail genannt)): Buchung merkt `invoicePending` + Preis + Rechnungsadresse vor, `sendDueBookingInvoices()` (`src/lib/server/bookingInvoices.ts`) erstellt und verschickt nach Terminende — stündlich via `netlify/functions/termin-rechnungen.ts` → `/api/cron/termin-rechnungen` (Schlüssel `cronKey()` aus `ADMIN_SECRET`) und beim Öffnen der Terminverwaltung. Neues Feature → `source` in `InvoiceSource` (`invoices.ts`) + Label in `SOURCE_LABELS` (`admin/rechnungen/+page.svelte`)
- **Wiederkehrende Rechnungen** (zurzeit nur jährlich): Rechnung mit `recurrence` (`{ interval: 'jaehrlich', nextDate, active }`) ist Vorlage; `sendDueRecurringInvoices()` (`src/lib/server/recurringInvoices.ts`) erstellt am Fälligkeitstag eine Kopie (`source: 'wiederkehrend'`, `relatedId` = Vorlage), mailt sie an den Kunden + Info an `getNotifyTo()` und setzt `nextDate` ein Jahr weiter (verpasste Jahre werden nicht nachgeholt) — täglich via `netlify/functions/wiederkehrende-rechnungen.ts` → `/api/cron/wiederkehrende-rechnungen` (`cronKey()`) und beim Öffnen von `/admin/rechnungen`
- **Mahnwesen:** Einstellungen › Rechnungen «Automatisch mahnen» (`invoice_dunning_active`, Standard aus), `invoice_dunning_days` / `invoice_dunning_terms_days` (Standard 10). `sendDueReminders()` (`src/lib/server/dunning.ts`): offene/gemahnte Rechnungen (nicht bar) nach Frist + Tagen → Mahnung per Mail mit Rechnungs-PDF, `paymentStatus: 'gemahnt'`, Eintrag in `dunning[]` mit neuer Frist; 2 Stufen, danach einmalige Info (`dunningDone`). Täglich via `netlify/functions/mahnungen.ts` → `/api/cron/mahnungen` und beim Öffnen von `/admin/rechnungen`. Von Hand: Mehrfach-Aktion «Mahnung senden» → `sendRemindersNow(ids)` (sofort, ohne Frist und Schalter, überspringt bezahlt/storniert/bar/2 Mahnungen, ohne Info-Mail). «gemahnt» gilt überall als unbezahlt (z.B. Stornierung von Buchungen)
- **Rabatt-Codes** (Online-Handel + Terminbuchung, gemeinsame Codes): nur im Admin `/admin/rabatt-codes` (Bereich `rabatt-codes`, Gate `ecommerce`|`terminbuchung`), Blob-Store `rabatt_codes` (`$lib/server/discountCodeStore.ts`, `loadDiscountCodes()`); **nie in Prismic** (Content API öffentlich) — das alte Feld `settings.discount_codes` gilt nur als Übergang, bis die Liste im Admin einmal gespeichert ist, wird nie an den Browser gegeben (`withoutSecrets`) und von «Inhalte prüfen» gemeldet. Ablaufdatum = Tag (gilt bis und mit, Schweizer Zeit). Prüfung nur über `$lib/server/discountCodes.ts` (`checkDiscountCode`: Gross-/Kleinschreibung egal, Ablaufdatum), Eingabe nur über `$lib/components/DiscountCodeInput.svelte` (erscheint nur, wenn Codes erfasst sind). Terminbuchung: Buchung speichert `price` nach Rabatt + `discountCode`/`discountPercent`/`priceBeforeDiscount`, Rechnung = voller Preis + Rabattzeile
- Positionen: `{ description, quantity, unitPrice, billingType? }`, Rabatt = Position mit negativem Preis. Total inkl. MWST = Betrag im QR-Code
- Einstellungen: Tab «Rechnungen» (`invoice_*` + `invoice_qr_bill`, in `customtypes/settings/base.json`, Feld-Gate `features: [...]` = aktiv bei einem der Rechnungs-Features); Laden nur über `loadInvoiceSettings()` / `invoiceSettingsFrom()`
- **QR-Rechnung** (`src/lib/qrBill.js`, Standard 2.3, nur strukturierte Adressen): IBAN CH/LI, Absender-Adresse aus «Verantwortliche Adresse» (Zeile «Strasse Nr.» + Zeile «PLZ Ort»), nur CHF/EUR. Referenz: normale IBAN → Creditor Reference `RF…`, QR-IBAN → 27-stellige QR-Referenz, beides aus der Rechnungsnummer. Fehlt etwas → PDF ohne QR-Teil, «Inhalte prüfen» meldet `invoice_qr` (nur wenn eine Rechnungs-Funktion aktiv ist, `activeInvoicingFeatures()` in `gatingOverrides.js`; Terminbuchung allein nur mit «Rechnung nach dem Termin senden»)
- **Zahlungsabgleich** (keine Bankanbindung): Bank-Export als CSV in `/admin/rechnungen` hochladen → `reconcilePayments()` (`src/lib/server/paymentMatching.ts`) sucht pro Zeile Referenz (RF/QR, auch nachgerechnet aus der Rechnungsnummer) oder Rechnungsnummer im Text (ZKB: «Zahlungszweck»), Betrag nur aus Gutschrift-Spalte (falls vorhanden), bei exaktem Betrag → «bezahlt» mit Buchungsdatum; «Nur prüfen» = ohne Verbuchen. Sonst «bezahlt» von Hand / Mehrfachauswahl

### E-Mail-Texte und Vorschau im Admin

- **Mail-Texte pro Bereich als reine Funktionen** in `src/lib/server/<bereich>Mails.ts` (`bookingMails.ts` Terminbuchung, `invoiceMails.ts` Rechnungen/Bestellung/Mahnung, `ressourceMail.ts` Ressourcen-Buchung, `aufgabenMails.ts` Aufgaben; Ausnahme: `netlify/functions/send-reminders.ts` hat eigene Kopien, kein `$lib`). Versand und Vorschau nutzen dieselben Funktionen — nie Mail-Text direkt beim Versand schreiben
- **Vorschau** pro Admin-Bereich unter `/admin/<bereich>/e-mails` mit `$lib/components/admin/MailPreview.svelte` + `PreviewMail[]` (`$lib/server/mailText.ts`, Beispielkunde `SAMPLE_CUSTOMER`), Schaltfläche «E-Mail-Vorschau» im Kopf des Bereichs. Neue Mail → Baustein + Eintrag in der Vorschau
- **Sprachen in der Vorschau:** mehrsprachige Mails (z.B. Ressourcen-Buchung) mit `previewLanguages(client)` + Props `languages`/`lang` von `MailPreview`, Parameter `?mail_lang=` und Datenfeld `mailLang` — **nie** `?lang=` oder `data.lang` (stellen die Admin-Oberfläche um, `$page.data.lang` im i18n-Store)
- **Anrede Du/Sie, Absender Wir/Ich + Begrüssung:** Einstellungen › Main «Anrede in Standardtexten» (`address_form`, Standard «Sie»), «Absender in Standardtexten» (`sender_form`, Standard «Wir»), «Begrüssung in Standardtexten» (`mail_greeting`, leer = «Guten Tag») und «Verabschiedung in Standardtexten» (`mail_closing`, leer = «Freundliche Grüsse»). Server: `getTextStyle()` (`mailFrom.ts`) bzw. `textStyleFrom(settingsData)` → `{ du, ich, greeting, closing }`, Text mit `duSie(style.du, 'Ihre', 'Deine')`, `wirIch(style.ich, 'stehen wir', 'stehe ich')` `greetingLine(style, name)` und `closingLine(style)` (`$lib/addressForm`). Umgesetzt für alle Kunden-Mails (Terminbuchung, Rechnungen, Aufgaben, Ressourcen-Buchung, Newsletter-Anmeldung, Kundenkonto `kontoMails.ts`); mehrsprachige Mails über `styledText(lang, style)` (`mailText.ts`: `t`, `greeting`, `closing` — Einstellungen gelten auf Deutsch, andere Sprachen behalten ihre Übersetzung). Neue Standardtexte an Kunden immer in beiden Formen. **Website-Texte:** Layout-Daten `addressDu` → `$_` nimmt die Du-Fassung aus `duForms` (`translations.ts`); neuer öffentlicher Text in Sie-Form → Du-Fassung dort ergänzen; analog `senderIch` → `ichForms` (mit Sie) + `duIchForms` (mit Du, Pflicht für Schlüssel mit Du-Fassung) für Texte mit wir/uns/unser

### Terminbuchung: Stornierung (`/termin-stornieren`)

- Link in der Bestätigungs-Mail: `cancelLink()` (`src/lib/server/bookingCancel.ts`) mit zufälligem `cancelToken` der Buchung. **Nie beim Aufruf stornieren** (Mail-Scanner öffnen Links) — Seite zeigt Bedingungen, Stornierung erst per Knopf (Form-Action). Alte Links `/api/storniere-termin` leiten dorthin um
- Bedingungen werden **beim Buchen in der Buchung gespeichert** (`price`, `cancelFreeUntil`, `cancelFeePercent`): Angebot «Kostenlos stornierbar bis (Std. vor Termin)» / «Stornogebühr nach Ablauf (%)», sonst Standard aus Einstellungen › Terminbuchung. Platzhalter `{{Stornofrist}}`
- `cancelTerms()`: `free` (in der Frist bzw. ohne Frist), `fee` (nach der Frist, Gebühr % × Preis → Rechnung mit QR über das Rechnungsmodul), `contact` (nach der Frist ohne Gebühr oder ohne Preis → keine Online-Stornierung), `past` (Termin begonnen)
- `cancelBooking()`: gibt den Termin frei, setzt eine offene Rechnung der Buchung auf `storniert` (bezahlt → Hinweis «Rückerstattung prüfen» an den Betreiber), erstellt die Gebührenrechnung, informiert Kunde + Betreiber

### Bestelleingang (`/admin/bestellungen`)

- Admin-Bereich `bestellungen` (Feature `ecommerce`): jede Shop-Bestellung (Warenkorb, Kauf-Schaltfläche; **gegen Rechnung und bar, beide über `/api/invoice`**, Preise serverseitig) wird im Blob-Store `bestellungen` gespeichert (`src/lib/server/orders.ts`: `saveOrder`, `listOrders`, `setOrderStatus`). Nummer `B-<timestamp>`, Token `{{Bestellnummer}}`
- Status `neu` → `in_arbeit` → `erledigt`, `storniert`; Dashboard-Kachel zeigt die Zahl der neuen (`countNewOrders()`)
- **Rechnung:** Einstellung «Rechnung erst bei erledigter Bestellung» (`invoice_after_completion`, Online-Handel, Standard aus). Aus = Rechnung sofort beim Checkout (wie bisher; bar ohne Mail an den Kunden), Bestellung verknüpft (`invoiceId`). An = Checkout speichert nur die Bestellung + «Bestellbestätigung E-Mail» (`order_confirmation_email_*`, `orderConfirmationMail`); bei «Erledigt» erstellt `setOrderStatus()` die Rechnung (gegen Rechnung: Mail mit «Rechnung E-Mail»-Text; bar: Quittung «offen», ohne Mail)
- **Abschluss-Mail (Erstbestellung mit Paket):** «Erledigt» einer ersten Bestellung mit Paket (`isFirstPackageOrder`: Paket in `orderRefs`, keine frühere nicht stornierte Paket-Bestellung dieser E-Mail, Kunde nicht «Hat ein Paket») geht nur über den Entwurf im Bestelleingang (`/admin/bestellungen/entwurf` → `loadCompletionDraft`, Aktion `complete`; ohne Entwurf `completion_required`). Vorlage Einstellungen › Online-Handel «Abschluss E-Mail» (`completion_email_*`, `completionMailDraft`/`completionMail`); `{{CMS-URL}}`, `{{CMS-Benutzername}}`, `{{CMS-Passwort}}`, `{{Rechnungsnummer}}` erst beim Senden ersetzt. CMS-URL + Benutzername beim Kunden (`cmsUrl`, `cmsUsername`), **Passwort nie speichern**. Gegen Rechnung: Rechnung angehängt; bar bzw. Rechnung schon beim Checkout: ohne Anhang
- **Projektname:** kein Formularfeld; `/api/invoice` übernimmt «Registrierter Domainname», sonst leer → im Bestelleingang editierbar, solange keine Rechnung existiert (`setOrderProject`), erscheint als «Projektname: …» auf der Rechnung (Rechnung speichert `extraLines`, damit das PDF im Admin gleich aussieht)
- **Sperre:** «Erledigt» mit Rechnung → nur noch «Storniert»; «Storniert» storniert eine unbezahlte Rechnung (bezahlt → Hinweis «Rückerstattung prüfen») und ist endgültig
- Paket-Prüfung (`packageCheck.ts`) zählt nicht stornierte Bestellungen mit Paket (`orderRefs`), auch ohne Rechnung
- Event-Tickets (gegen Rechnung und bar über `/api/invoice`, `source: 'event'`) und Terminbuchungen gehören nicht dazu; Mail-Vorschau unter `/admin/rechnungen/e-mails`

### Kunden-Management (`/admin/kunden`)

- Feature `kundenverwaltung` (gating.json, ab Professionell) schaltet den Admin-Bereich frei. Kunden werden unabhängig davon von Checkout/Terminbuchung gespeichert
- Feld `lang` (Prismic-Locale, z.B. `de-ch`): Dropdown mit den Sprachen aus dem Prismic-Repository

**Datenstruktur:** Kunden aus Netlify Blobs, mit:

- `date`, `vorname`, `nachname`, `firma`, `email`, `adresse`, `plz`, `ort`, `land`
- `paymentMethod`: `'manuell' | 'rechnung' | 'bar'` (Quelle)
- `service`, `amount`, `currency` (legacy E-Commerce Felder, werden nicht angezeigt)

**Spalten:** Datum | Name | E-Mail | Firma | Adresse | **Quelle** (Manuell erfasst / E-Commerce)

**Architektur:**

- Kunden sind **unabhängig** von Rechnungen
- Ein Kunde kann mehrere Rechnungen haben
- Duplikat-Prüfung (E-Mail primär, dann Name) verhindert Mehrfacherfassung

### Warenkorb (Leistungen + Pakete)

- Leistung hat Feld `price_chf` («Preis exkl. MwSt. (CHF)», immer einmalig); ohne Preis kein «In den Warenkorb»
- Paketseiten (Page mit «E-Commerce aktiv»): Kauf-Schaltfläche = Direktkauf wie bisher, daneben «In den Warenkorb»
- Store `src/lib/stores/cart.ts` (localStorage `klap_cart`, Consent-Dienst `cart`), Seite `/warenkorb`, Icon mit Anzahl in der Navbar
- Transport nur als Referenzen `?warenkorb=leistung:<uid>,page:<uid>` (`src/lib/utils/cartSpec.ts`) → Beauftragung → Zusammenfassung → `/api/invoice` (`cart`). **Preise immer serverseitig** via `src/lib/server/cartLines.ts`, nie aus dem Browser
- Pakete im Warenkorb bringen ihre Zusatzleistungen (Pflicht) mit; Rabatt-Code gilt für Hauptpositionen, nicht für Zusatzleistungen
- Zahlungsarten nur «gegen Rechnung» und «bar» — **keine Online-Zahlung, kein Stripe** (bewusst entfernt); Rechnung + PDF mit allen Positionen
- **«Einzelne Leistungen nur mit Paket»** (Einstellungen › Online-Handel `leistung_requires_package`, Standard aus): Prüfung nur in `src/lib/server/packageCheck.ts` (`checkPackageRequirement`). Paket = Seite mit «E-Commerce aktiv» + Liste «Leistungen». Ok, wenn Paket im Warenkorb, frühere nicht stornierte Bestellung mit Paket (gleiche E-Mail; Rechnung speichert `orderRefs`) oder Kunde mit «Hat ein Paket» (`hasPackage`, `/admin/kunden`). Vorabprüfung `/api/checkout/paket-pruefen` (Hinweis in der Bestellübersicht, beide Zahlungsarten), verbindlich in `/api/invoice` (409 `package_required`)

### Checkout: bekannte Kunden (E-Mail + Code)

- `/beauftragung` Schritt 1 nur E-Mail → `/api/checkout/kunde-code`: bekannter Kunde (`kunden` oder `bestellungen`) → 6-stelliger Code per Mail (`checkoutCodeMail`, 10 Min., max. 5 Versuche, neuer Code frühestens nach 1 Min.); Antwort **immer neutral** `{ ok: true }` (verrät nicht, wer Kunde ist)
- Schritt 2 Code → `/api/checkout/kunde-daten` → gespeicherte Angaben (letzte Bestellung vor Kundeneintrag, inkl. Telefon) füllen das Formular; «Ohne Code weiter» übernimmt nur die E-Mail. **Nie Kundendaten ohne Code herausgeben** (DSG)
- Logik nur in `src/lib/server/checkoutCode.ts`, Blob-Store `checkout_codes` (Schlüssel = SHA-256 der E-Mail, nur Hash des Codes)

### E-Commerce Checkout-Anpassungen

**"Rechnung"-Zahlungen:**

- API `/api/invoice` erstellt automatisch Rechnung
- Speichert Kunde (mit Duplikat-Prüfung)
- Rechnung mit `paymentStatus: 'offen'`, `paymentMethod: 'rechnung'`
- Sendet E-Mail an Kunden + Benachrichtigung an Geschäft (optional)

**"Bar"-Zahlungen:**

- Shop-Bestellungen bar laufen über `/api/invoice` (`paymentMethod: 'bar'`, siehe Bestelleingang)
- Event-Tickets bar ebenso (Rechnung `source: 'event'` + Kunde + Anmeldung, Mail `barRegistrationMail`); `/api/create-invoice-bar` gibt es nicht mehr

**Öffentlicher Endpunkt mit Mailversand** (`/api/invoice`): Titel, Preise und Empfänger (Betrieb, Eventverantwortliche) **nie aus dem Request**, nur UIDs → Prismic. Events über `readEventCheckout()`/`eventTicketPrice()` (`src/lib/server/eventCheckout.ts`, auch für die Bestellübersicht; `eventPrice` nur bei Preisspanne, muss darin liegen), Formularfelder nur über `cleanCheckoutFields()` (`checkoutRequest.ts`: eine E-Mail-Adresse, Längen, keine Links/Zeilenumbrüche in Namen), max. 10 Anfragen / 10 Min pro IP. Unbekanntes Angebot oder Feature aus → 404

- Rechnung mit `paymentStatus: 'offen'`, `paymentMethod: 'bar'`, kein Rechnungs-Mail an den Kunden

**Duplikat-Prüfung:**

- `/api/invoice`: `rememberCustomer()` — E-Mail, ohne E-Mail nach Name; bekannte Kunden werden nicht zweimal gespeichert und **nie geändert** (die E-Mail im Formular ist nicht bewiesen, sonst könnten Fremde Kundendaten überschreiben) — neue Angaben stehen in Bestellung/Rechnung, ändern in `/admin/kunden`
- Kein öffentlicher Endpunkt, der nur Kunden speichert (`/api/save-customer` entfernt): Fremde könnten die Kundenliste füllen

### Environment Variables (E-Mail)

Für E-Commerce/Admin Rechnungen erforderlich:

- `RESEND_API_KEY`: API-Key von resend.com
- **Absender-Adresse:** Prismic Einstellungen → «Absender-E-Mail» (`email_from_address`, Hauptsprache), gilt für **alle** Mails. Im Code nur über `getMailFrom()` (`src/lib/server/mailFrom.ts`) lesen. Domain muss in Resend verifiziert sein («Inhalte prüfen» meldet leeres Feld und nicht verifizierte Domain). `EMAIL_FROM_ADDRESS` ist veraltet: nur noch Übergangs-Rückgriff, solange das Feld leer ist
- **Absender-Name** (`email_from_name`, leer = Website-Name, dann Verantwortliche Person/Firma) und **Benachrichtigungen an (intern)** (`notification_email`, leer = Verantwortliche E-Mail, dann Korrespondenz E-Mail): ebenfalls Einstellungen → Main. `getMailFrom()` liefert «Name <Adresse>», `getMailAddress()` nur die Adresse, `getNotifyTo()` den internen Empfänger. `EMAIL_FROM_NAME` und `INVOICE_TO_EMAIL` gibt es nicht mehr

Wenn Key oder Absender fehlt: Rechnung wird gespeichert, aber E-Mail versendet nicht → Status bleibt `'gespeichert'`

**Lokal testen ohne echte Empfänger:** `MAIL_TEST_TO=<eigene Adresse>` in `.env` → im Dev-Server gehen **alle** Mails dorthin (Betreff «[TEST → echter Empfänger] …»), zentral in `src/lib/server/mailRedirect.ts` (Resend-SDK gepatcht, in `hooks.server.ts` installiert), nie in Production. Netlify Functions sind nicht abgedeckt

## Buchhaltung (`/admin/buchhaltung`)

- Feature `buchhaltung` (gating.json, ab Professionell), Admin-Bereich `buchhaltung`: nur Einnahmen/Ausgaben, Übersicht pro Jahr + Monat, CSV-Export `/admin/buchhaltung/buchhaltung.csv?jahr=`
- **Bezahlte Rechnungen = Einnahmen**, nie kopiert, sondern bei jedem Aufruf aus `manuelle_rechnungen` abgeleitet (`invoiceIncome()` in `src/lib/server/buchhaltung.ts`), Datum = `paidAt`. `paidAt` setzt `updateManualInvoice()` zentral beim Wechsel auf «bezahlt» (entfernt bei anderem Status), `createInvoice()` speichert `total` inkl. MwSt.
- Manuelle Einträge: Blob-Store `buchhaltung` (Typ, Datum, Text, Betrag CHF inkl. MwSt., Kategorie aus `KATEGORIEN`), Beleg (PDF/Bild, max. 10 MB) im Store `buchhaltung_belege`, Abruf `/admin/buchhaltung/beleg/<id>`

## Stundenabrechnung (`/admin/stunden`)

- Feature `stundenabrechnung` (gating.json, exklusiv: nur Branches mit Schalter, z.B. nadja), Formular-Variante `stunden` («Stundenabrechnung», `StundenErfassung.svelte`), Admin-Bereich `stunden`
- Erfassen: Name (Pflicht), Von/Bis (`datetime-local`, Ortszeit), Stundenart (`art`: `tag`/`nacht`, fehlt = Tag; Admin zeigt Summen getrennt, CSV mit «Total Tag/Nacht»), Tätigkeit, Spesen (CHF) + Spesen-Beschreibung → `/api/stunden` → Blob-Store `stunden` (`src/lib/server/stunden.ts`, Key = Startzeit + ID)
- **Kundenkonto:** Feld «E-Mail» (optional, bei Anmeldung vorausgefüllt; leer + angemeldet → Konto-E-Mail) → `email`; «Mein Konto» zeigt die Einträge per `belongsToAccount()` (nur E-Mail, nie per Name — der ist frei wählbar; Einträge ohne E-Mail nur im Admin)
- **Nur auf passwortgeschützten Seiten:** API verlangt Seiten-Freigabe (`hasPageAccess`) oder Admin-Session; «Inhalte prüfen» meldet die Variante auf ungeschützten Seiten
- Admin: pro Person ein Abschnitt; **Offen** (Tabelle mit Dauer Std./Min., Total Dauer + Spesen, Bearbeiten/Löschen) und **Abgerechnet** (pro Abrechnung aufklappbar, nur lesen, «Zurücksetzen» → wieder offen). «Offene Stunden abrechnen» setzt `abgerechnetAm` + gemeinsame `abrechnung`-ID (`abrechnen()`); abgerechnete Einträge sind serverseitig gegen Ändern/Löschen gesperrt
- **Brücke zur Assistenz (vorbereitet, nicht angeschlossen):** `src/lib/stundenAssistenz.ts` — `zuAssistenzStunden(entries, monat, personen)` rechnet Einträge in `MonatsStunden.stunden` um (Monat = Monat von «Von», Person per Name wie beim Assistenz-Import, Rest in `unbekannt`); Anschluss = Knopf in `/admin/assistenz` + `saveMonat()`
- CSV-Export `/admin/stunden/stunden.csv` (Stunden dezimal, Spalte Status), Filter `?name=`, `?status=offen|abgerechnet`, `?abrechnung=<id>`

## Assistenz (`/admin/assistenz`)

- Feature `assistenz` (gating.json, exklusiv: nur Branches mit Schalter, z.B. nadja), Admin-Bereich `assistenz`: Monatsstunden (Tag/Nacht) von Assistenzpersonen → Lohn, Abzüge, Netto, Monats- und Jahrestotal; nur Admin erfasst (kein Formular auf der Website)
- Rechnung nur in `src/lib/assistenz.ts` (rein, Server + Browser für Live-Totale), Speicher `src/lib/server/assistenz.ts`: Blob-Store `assistenz`, Schlüssel `config` (Personen, Sätze, Jahresbeginn) + `monat-YYYY-MM`
- Sozialabzüge = alle Abzüge ausser Quellensteuer (`istSozialabzug`, Feld `Betraege.sozialabzuege`): eigene Spalte nach AHV/IV/EO + ALV, vor Quellensteuer — Monat, Jahr, pro Person, CSV
- Brutto = Tag- + Nachtlohn + Ferienentschädigung (Prozent auf Tag+Nacht: `Person.ferien` = Auswahl aus `FERIEN_SAETZE` 10.64/13.04, sonst Standard `Saetze.ferien` (Pflichtfeld, mind. `FERIEN_MIN` 8.33; fehlt in älteren Versionen → Warnung auf der Monatsseite); keine Ferienentschädigung nie möglich; nur über `ferienProzent()`), Abzüge vom Brutto. `Person.ferien` ist nicht versioniert (Änderung gilt für alle Monate der Person). Unter 20 (Geburtsdatum, Monatsanfang) mit weniger als `FERIEN_MIN_U20` → nur Warnung (`ferienUnterMinimum`), keine automatische Korrektur
- Sätze/Abzüge versioniert mit «Gültig ab» (spätere Änderung rechnet frühere Monate nie neu), Erfassung mit festen Abzugsfeldern AHV/IV/EO, ALV, Quellensteuer (`ABZUG_FELDER`, für alle Personen gleich; Datenmodell bleibt eine Liste `abzuege`, ältere/importierte Versionen mit mehreren Abzügen werden weiter gerechnet und beim Bearbeiten nach Name zugeordnet, unbekannte ins erste Feld), Abzug = Prozent vom Brutto; Lohn, Ferienentschädigung und jeder Abzug pro Person und Monat auf 5 Rappen gerundet (`fuenfRappen`, .025 aufwärts, geprüft an echten Lohnabrechnungen); Personen mit «Aktiv ab/bis», Löschen nur ohne erfasste Stunden; Personalien (`PERSON_DETAILS`: Anrede, Vor-/Nachname, Geburtsdatum, Zivilstand, Nationalität, E-Mail, Adresse, PLZ, Ort, AHV-Nr. mit Prüfziffer, IBAN) optional, Format-Prüfung in `CHECKED_DETAILS` (Formular beim Tippen + Server), nur in «Personen & Sätze» — `name` bleibt Anzeige und Import-Schlüssel; AHV-Nr./Bank nie in Mails, CSV oder Logs
- **Stundenkontingente** (`KONTINGENT_FELDER`, zurzeit nur IV) in den Sätzen versioniert (`Saetze.kontingente`: `tagMax` = Tagstunden pro Monat, `nachtProNacht`, `umwandlung`), gelten für alle Personen zusammen; Nacht-Maximum = Nächte im Monat × Stunden je Nacht (`berechneKontingente`), nicht genutzte Nächte (Rest-Nachtstunden ÷ Stunden je Nacht) × Umwandlungssatz erhöhen das Tageskontingent, Monatsseite zeigt nicht ausgeschöpfte bzw. überschrittene Stunden (`Kontingente.svelte`)
- **Verschlüsselung:** AHV-Nr. und IBAN (`ENCRYPTED_FIELDS`) liegen in Personen und Anträgen AES-256-GCM-verschlüsselt im Store (`src/lib/server/assistenzCrypto.ts`, Schlüssel `ASSISTENZ_ENCRYPTION_KEY`, in `.env` und Netlify identisch). Nur über `loadConfig`/`saveConfig` bzw. `assistenzAntraege.ts` lesen/schreiben — nie direkt `config` im Store. Ohne Schlüssel Klartext + Warnung im Admin; Klartext wird beim nächsten Laden mit Schlüssel verschlüsselt; Schlüssel verloren = Werte verloren
- **Personalien-Formular:** Formular-Variante `assistenzAntrag` («Personalien Assistenz», `AssistenzAntrag.svelte`, Pflichtfelder `ANTRAG_REQUIRED` + «Gewünschte Anstellungsform» aus `ANSTELLUNGEN` → vorausgefüllte Anstellung beim Übernehmen) → `/api/assistenz/antrag` (Honeypot, 5 pro Stunde und IP) → Antrag im Store `assistenz` unter `antrag-<ts>-<id>` (`src/lib/server/assistenzAntraege.ts`), Mail an `getNotifyTo()` nur mit Name + Link (`assistenzMails.ts`, Vorschau `/admin/assistenz/e-mails`). Prüfen in `/admin/assistenz/antraege`: korrigieren, «Übernehmen» als neue Person oder für eine bestehende (ersetzt nur die Personalien), «Ablehnen» löscht
- **Arbeitsvertrag:** Vorlage mit Platzhaltern `{{…}}` + Arbeitgeber-Angaben in `/admin/assistenz/vertrag` (`config.vertragVorlage`, leer = `DEFAULT_VERTRAG`; `config.arbeitgeber`, AHV-Nr. verschlüsselt), Logik rein in `src/lib/assistenzVertrag.ts` (`VERTRAG_PLATZHALTER`, `vertragTokens`, Markup `#`/`##`/`^`/`[x]`/`|…|`/`[Unterschriften]`), PDF `assistenzVertragPdf.ts`, Speicher/Link/Mail `src/lib/server/assistenzVertrag.ts`: Dateien AES-verschlüsselt (`encryptBytes`) unter `vertragdatei-<docId>`, Liste `vertrag-<personId>`. Unterschrift der arbeitgebenden Person als Bild (PNG/JPEG, verschlüsselt `unterschrift-arbeitgeber`) wird über der Linie eingesetzt → Mailtext «bereits unterschrieben» (`arbeitgeberSigniert`). Erstellen beim «Übernehmen» (Personalien, Beginn Pflicht) oder auf `/admin/assistenz/person/<id>` (auch unterschriebenen Vertrag hochladen). **Nie als Mail-Anhang** (AHV-Nr., IBAN): Mail `vertragMail` mit persönlichem Link `/assistenz/vertrag/<token>` (30 Tage, Store nur Hash `vertraglink-…`). Neuer Platzhalter → `VERTRAG_PLATZHALTER` + `vertragTokens`
- **Lohnabrechnung:** nach Monatsende auf der Monatsseite (Bereich «Lohnabrechnungen», nur aus gespeicherten Stunden, `monatAbgeschlossen`) pro Person oder alle offenen (`lohnAktion()`: «erstellen» = keine/geänderte Beträge → erstellen + senden, «senden» = erstellt, nicht gesendet → nur senden; Knopf-Text nennt Anzahl und Aktion) → `createAndSendLohn({ erstellen, senden })` (`src/lib/server/assistenzLohn.ts`): PDF `assistenzLohnPdf.ts` (Layout wie die bisherigen Abrechnungen, Zeilen `lohnPositionen()` in `src/lib/assistenzLohn.ts`), verschlüsselt `lohndatei-<id>`, Status pro Monat `lohn-<monat>` (Snapshot brutto/netto → Badge «Stunden geändert»). **Nie als Anhang:** `lohnMail` mit zwei Links (30 Tage, Store nur Hash `lohnlink-…`): `/assistenz/lohn/<token>/pdf` (Download) und `/assistenz/lohn/<token>` (Website-Stil, «Ja, die Lohnabrechnung ist korrekt» bzw. «Unstimmigkeit melden» nur per Knopf/POST) → Mail an `getNotifyTo()` (`lohnBestaetigtMail` / `lohnBeanstandetMail`). Neu erstellen ersetzt die Abrechnung, alte Links werden ungültig; Bestätigung ist endgültig
- Import `/admin/assistenz/import` (`src/lib/server/assistenzImport.ts`): .ods (ZIP/XML ohne Bibliothek) oder CSV, erkennt Monatsblöcke (Titel «September 2026» + Kopfzeile Person/Tagstunden/Nachtstunden), auch den eigenen CSV-Export; «Prüfen» = Trockenlauf mit demselben Code; Personen per Name, Sätze nur wenn noch keine; bestehende Monate nur mit «überschreiben»
- Assistenzjahr frei wählbar (Standard September–August), CSV-Export `/admin/assistenz/assistenz.csv?jahr=` bzw. `?monat=` (Block pro Monat + Jahrestotal pro Person)

## Chat-Bot (`/api/chat`, `/admin/chatbot`)

- Feature `chatbot` (gating.json), Env `ANTHROPIC_API_KEY`, Modell Claude Haiku 4.5; Einstellungen in Prismic Settings, Tab «Chat-Bot» (`chat_active`, Name, Begrüssung, Wissensbasis + «Ergänzungen» (`chat_knowledge_extra`, Vorrang bei Widersprüchen) pro Sprache, je Feld Fallback Hauptsprache)
- Wissensbasis für klap-web.ch: `docs/chatbot-wissensbasis.html` (nicht nach `static/`, wäre öffentlich). Mit `"chatKnowledgeFromCode": true` in `slicemachine.config.json` (nur `klap-web-ch`) liest der Bot sie direkt aus dem Code (`src/lib/server/chatKnowledge.ts`, in die Server-Funktion eingebunden) statt aus dem Prismic-Feld «Chat-Bot Wissensbasis» — aktualisieren = `npm run wissensbasis` + Deploy, kein Kopieren. «Ergänzungen» kommen weiterhin aus Prismic
- **Prompt** nur in `src/lib/server/chatPrompt.ts` (`buildCustomerPrompt`, rein): Grundregeln → Wissensbasis → Ergänzungen → Schlussregeln; Regel 3 = nur Angaben aus der Wissensbasis, Regel 4 = Ja/Nein zu Leistungen nur mit Beleg, «nicht erwähnt» ist kein Nein, sonst «Dazu habe ich keine Information» + Kontakt. `temperature: 0`. Prompt geändert → mit Fragen innerhalb und ausserhalb der Wissensbasis (DE/EN) direkt gegen Anthropic testen, nicht über `/api/chat` (Chat-Log, Mails)
- Anthropic-Aufruf mit `globalThis.fetch` — der SvelteKit-Event-`fetch` setzt einen Origin-Header → 401 (CORS)
- **Sicherheit:** Kostendeckel `CHAT_DAILY_BUDGET_USD` / `CHAT_MONTHLY_BUDGET_USD` (Standard 2 / 20 USD, `isOverBudget()` in `chatUsage.ts`); Verlauf für das Modell kommt aus dem Chat-Log (`loadConversationHistory`), vom Browser wird nur die neue Frage übernommen — nie wieder Verlauf aus dem Request vertrauen; Regel 6 im Prompt: keine Zusagen ausserhalb der Wissensbasis
- **Entwickler-Modus `@dev`:** Nachricht mit `@dev` → nur mit Agentur-Login (`isAgencyAuthenticated`), sonst 403 `dev_forbidden`; bleibt im Chat-Fenster aktiv bis `@exit`. Wissensbasis `src/lib/generated/chatbot-dev-wissensbasis.md` (gitignored) erzeugt `scripts/chatbot-dev-wissensbasis.js` bei `npm run dev`/`build` automatisch aus CLAUDE.md, `docs/*.md`, `.env.example`, `gating.json`, Env-Var-Scan des Codes, Netlify-Function-Kommentaren, der Prismic-Seite `how-to-guide` (Repo klap-web-ch, live geladen) und Feldreferenz → **Doku aktuell halten = Dev-Bot aktuell**. Env-Vars einer Funktion gehören in `gating.json` → `features.<id>.env`
- **Benachrichtigung:** jede beantwortete Frage (nicht `@dev`) → Mail mit Frage + Antwort an `getNotifyTo()` (`sendChatNotifyMail` in `/api/chat`), Schalter «Chat-Anfragen per E-Mail melden» (`chat_notify_email`, Hauptsprache)
- **Bewertung:** pro Antwort 👍/👎; bei 👎 Mini-Formular (Name, E-Mail, Kommentar, alles optional) → einmalige Mail an «Verantwortliche E-Mail» (Reply-To = Besucher), Name/E-Mail nicht im Log → `/api/chat/rating`, gespeichert im Chat-Log-Eintrag (`rateChatExchange`, nur eigene Gesprächs-ID, 24 h), Auswertung in `/admin/chatbot`
- Cookie-Banner: Dienst/Kategorie `ai_chat`, erst beim Öffnen des Chats angemeldet (`registerServiceUsage` in `ChatWidget.svelte`) → der geschlossene Button allein löst keinen Banner aus; Rate-Limit 20 Anfragen / 10 Min pro IP (`rateLimit.ts`)
- **Kosten:** `src/lib/server/chatUsage.ts`, Blob-Store `chat_usage`, ein Eintrag pro Frage (Zahlen im Key, append-only) + Monats-Zusammenfassung für abgeschlossene Monate. Keine Zähler mit `onlyIfMatch`: bedingte Writes werden via siteID+token nicht durchgesetzt. Listenpreise in `PRICE_PER_MTOK` (keine Preis-API bei Anthropic)

## Anleitung für Redakteure (`src/lib/anleitung/`)

- **Eine Quelle im Code** für die Anleitungstexte: `index.json` (Reihenfolge, `id`, `title`, `feature`, `stand`, `sources`) + `kapitel/<id>.html` (h4 pro Schritt, h3 pro Thema, ein Feld pro Zeile mit `<strong>`; Stil-Regeln im Skill `/chatbot-wissensbasis`, Muster `terminbuchung.html`; Teile zwischen `<!-- NUR-WEBSITE:START/END -->` fehlen in der Bot-Wissensbasis). Daraus entstehen die Website klap-web.ch/anleitung **und** der Abschnitt `AUTO:ANLEITUNGEN` der Chat-Bot-Wissensbasis (`npm run wissensbasis`) — nie zwischen den Markierungen schreiben. `npm run wissensbasis` liest zusätzlich die **eigenen Teile** der «Anleitung»-Elemente der Prismic-Seite `anleitung` (klap-web-ch, veröffentlicht: Titel, Beschreibung, Schritte) und setzt sie vor den Kapiteltext (wie auf der Website); Prismic nicht erreichbar → Anleitungs-Teil bleibt unverändert
- **Funktion geändert → Kapitel im selben Commit anpassen** und `stand` auf heute setzen; neue Funktion → neues Kapitel + Index-Eintrag (`feature` = ID aus `gating.json`, `covers` für mit-dokumentierte Features)
- **Prismic-Felder in Kapiteln nie abtippen:** `<li data-field="angebot.dauer"></li>` bzw. `<span data-field="…"></span>` (`src/lib/anleitung/fields.js`) → Label aus dem Modell, Beschreibung aus `fieldDescriptions.json` (`/agency/feldreferenz`); Bot-Wissensbasis nur mit Label. Feld umbenannt → Anleitung stimmt automatisch; Beschreibung fehlt → `/field-description`
- `scripts/check-anleitung.js` meldet Kapitel, deren `sources` seit `stand` Commits haben, Features ohne Kapitel und (nur auf `klap-web-ch`, wo alle Features aktiv sind) Verweise auf Felder, die es nicht mehr gibt (Warnung bei `npm run dev`; `npm run check:anleitung` mit Details und Fehler-Exit)
- **Website:** Inhalts-Element «Anleitung», Feld «Kapitel aus der Anleitung» (`chapter`, nur Plan `klap-web-ch`; Optionen erzeugt `build-customtypes.js` aus den Kapitel-Titeln). Reihenfolge: Titel → eigener Teil aus Prismic (Beschreibung mit Bildern, Video, Schritte) → «Claude Anleitung Titel» (`chapter_title`, h3) → Kapitel-Text aus dem Code. «Alle übrigen Kapitel» zeigt jedes Kapitel, das kein anderes Element der Seite gewählt hat → neue Kapitel erscheinen ohne Prismic-Änderung
- Texte kommen serverseitig über den Seiten-Load (`src/lib/server/anleitung.ts` → SliceZone-Kontext `guideChapters`), nie in den Client-Bundle importieren. Kapitel mit `feature` folgen dem Paket-Filter (`planFilter`)
- Kapitel-Titel nicht umbenennen, ohne die Auswahl in Prismic nachzuziehen (Select speichert den Titel; sonst «Kapitel nicht gefunden»)

## Newsletter / Info-Mails (`/admin/newsletter`)

- Feature `newsletter` (gating.json, ab Professionell), Admin-Bereich `newsletter`
- **Inhalt in Prismic:** Custom Type `newsletter` (Quelle `customtypes/_features/newsletter/…`): Betreff, Vorschautext, Rich Text, optionaler Button. Platzhalter `{{Name}}` (Vor- + Nachname, sonst Firma), `{{Vorname}}`, `{{Nachname}}`, `{{Firma}}` pro Empfänger
- **Vorschau:** „Preview the page“ in Prismic → `/api/preview` löst Newsletter selbst auf (nicht im Route Resolver, weil Repos ohne den Typ das ablehnen würden) → `/preview/newsletter/<uid>`; Web-Ansicht `/newsletter/<uid>`
- **Empfänger:** alle Kunden (`kunden`-Store) mit E-Mail + bestätigte Abonnenten (`newsletter_abonnenten`), dedupliziert, ohne Abgemeldete
- **Anmeldung:** Formular-Variante `newsletterSignup` („Newsletter abonnieren“, Feature `newsletter`) → `/api/newsletter/anmelden` sendet Bestätigungsmail (Double-Opt-in, signierter Link 7 Tage gültig, nichts gespeichert) → `/newsletter/bestaetigen` speichert erst per Button (Mail-Scanner bestätigen nichts). Honeypot-Feld gegen Bots, gleiche Antwort für bekannte/unbekannte Adressen
- **Versand:** `src/lib/server/newsletter.ts`, Resend Batch-API (100 pro Aufruf); Test-Mail zuerst, Versand nur mit Bestätigung; Verlauf im Blob-Store `newsletter_versand`
- **CH-Recht (UWG Art. 3 lit. o):** jede Mail mit Absender-Angaben (Settings) + Abmelde-Link; `List-Unsubscribe` + One-Click (`/api/newsletter/abmelden`). Abmeldungen im Store `newsletter_abmeldungen` (Key = SHA-256 der E-Mail), Links HMAC-signiert mit `NEWSLETTER_SECRET` bzw. `ADMIN_SECRET`
- **Abonnenten-Übersicht** im Newsletter-Admin: Name, E-Mail, Sprache, „bestätigt am“ (= Nachweis der Einwilligung), Status; „Entfernen“ löscht den Abonnenten und trägt die Adresse als abgemeldet ein; CSV-Export `/admin/newsletter/abonnenten.csv`
- Abmelde-Seite `/newsletter/abmelden` hat bewusst kein Feature-Gate (Abmeldung muss immer möglich sein)
