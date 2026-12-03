# Konzept: Angebot «Nur Backend» (ohne Website, ohne Prismic)

> **Status:** Idee / Analyse vom 2026-12-03, **nicht umgesetzt**. Liegt bewusst unter `docs/konzepte/`
> (nicht `docs/*.md`), damit der Dev-Chat-Bot es nicht als bestehende Funktion beschreibt.

## Ziel

Angebot für Kunden, die schon eine Website haben, aber den Admin-Bereich nutzen wollen,
z.B. nur **Assistenz** (Lohnabrechnung für Assistenzpersonen). Keine Website, wenn möglich kein Prismic-Repo.

## Ausgangslage im Code

**Admin-Daten sind unabhängig von Prismic.**

- Assistenz, Stunden, Buchhaltung, Kunden, Rechnungen liegen in Netlify Blobs.
- `src/lib/server/assistenz.ts`, `src/lib/assistenz.ts` und `src/routes/admin/assistenz/` rufen Prismic nirgends auf.
- Anmeldung über `ADMIN_SECRET` (`hooks.server.ts`), Admin-UI theme-unabhängig (`.admin-*` in `app.css`).

**Blocker: das Root-Layout.**

- `src/routes/+layout.server.ts` läuft bei jeder Anfrage, auch unter `/admin` und `/api`.
- Es lädt aus Prismic: Repo-Info, `settings`, `navigation` und Theme. Ohne Repo bricht es mit einem Fehler ab.
- Ausnahme-Muster existiert schon: `/slice-preview/` gibt `{}` zurück, ohne Prismic.

**Funktionen, die Prismic-Einstellungen lesen:**

| Funktion                                                                         | Ohne Prismic? | Grund                                                                         |
| -------------------------------------------------------------------------------- | ------------- | ----------------------------------------------------------------------------- |
| Assistenz, Buchhaltung (manuelle Einträge), Kunden                               | ja            | nur Blobs                                                                     |
| Rechnungen, Mahnungen, QR-Rechnung                                               | nein          | `loadInvoiceSettings()`: IBAN, Adresse, Texte in Einstellungen › Rechnungen   |
| Alle E-Mails                                                                     | nein          | `getMailFrom()`, `getNotifyTo()`, `getTextStyle()` lesen Einstellungen › Main |
| Newsletter                                                                       | nein          | Inhalt = Custom Type `newsletter`                                             |
| Stundenerfassung, Terminbuchung, Ressourcen, Events, Shop, Chat-Bot, Kundenkonto | sinnlos       | brauchen Formulare/Seiten auf der Website                                     |

## Varianten

### A: Mini-Prismic-Repo (ohne Code-Änderung)

Pro Kunde ein Repo mit leeren `settings`, `navigation` und Theme; Startseite leitet auf `/admin`.

- Pro: sofort machbar, alle Funktionen inkl. Rechnungen.
- Contra: ein Prismic-Repo pro Kunde, eine Schein-Website, Einstellungen in einem CMS, das der Kunde nie sieht.

### B: Plan «Nur Backend» ohne Prismic (Empfehlung)

1. **Plan** in `gating.json`, z.B. `"backend": { "label": "Nur Backend", "noWebsite": true }`, ohne `extends`.
   - Funktionen pro Kunde über `"features": [...]` in `slicemachine.config.json` (wie exklusive Features).
   - Prüfung nur über `planIncludesFeature()`, `effectiveGating()` (`src/lib/gatingOverrides.js`).
2. **Layout-Ausnahme:** Bei `noWebsite` lädt `+layout.server.ts` für `/admin`, `/api` und die Login-Seiten nichts aus Prismic (Muster `/slice-preview/`).
   - Auch `+layout.svelte` prüfen: Header, Footer, Theme, Consent, Schriften dürfen ohne Daten nicht abstürzen.
3. **Startseite und öffentliche Routen:** `/` → Weiterleitung `/admin`, öffentliche Routen 404, `noindex`.
4. **Einstellungen ohne Prismic:**
   - Admin-Seite `/admin/einstellungen` mit Blob-Store: Absender-Mail, Firmenadresse, IBAN, Anrede Du/Sie, Begrüssung.
   - Eine Lesefunktion, z.B. `loadSiteSettings()`: Prismic, wenn vorhanden, sonst Blob-Store.
   - Auf diese Funktion umstellen: `getMailFrom()`, `getNotifyTo()`, `getTextStyle()` (`mailFrom.ts`), `loadInvoiceSettings()` (`invoicing/settings.ts`).
   - Bewusste Ausnahme von der Regel «Konfiguration gehört in Prismic» → in `CLAUDE.md` dokumentieren.
5. **Build-Scripts:** Bei `noWebsite` überspringen oder tolerant machen:
   - `check-translations.js`, `self-host-fonts.js`, `check-anleitung.js`, `chatbot-dev-wissensbasis.js`, `build-search-index.js`.
   - Slice-Machine-Modelle bleiben im Code, werden aber nie geladen.

**Etappen**

- **Etappe 1:** Plan, Layout-Ausnahme, Startseite. Reicht für Assistenz, Buchhaltung, Kunden; kleiner Aufwand, Assistenz verschickt keine Mails.
- **Etappe 2:** Einstellungen im Admin → Rechnungen, Mahnungen, Mails.

## Weitere Punkte

- **Datenschutz:** Assistenz-Daten sind Lohndaten und zeigen den Bezug eines IV-Assistenzbeitrags.
  - Daraus lässt sich auf eine Behinderung schliessen → besonders schützenswerte Personendaten (DSG Art. 5 lit. c).
  - Klären: Speicherort der Netlify Blobs (Region), Auftragsbearbeitungsvertrag mit dem Kunden, eventuell Zwei-Faktor-Anmeldung statt nur `ADMIN_SECRET`.
- **Mehrere Personen:** Heute ein gemeinsames Admin-Passwort pro Site. Angehörige oder Treuhänder mit eigenem Zugang → Benutzerverwaltung nötig (grössere Erweiterung).
- **Betrieb:**
  - Wie bisher eine Netlify-Site und ein Branch pro Kunde, Adresse z.B. `verwaltung.kunde.ch`.
  - Bei vielen Kunden wäre später eine gemeinsame Instanz mit mehreren Mandanten effizienter. Das ist ein Umbau der Datenhaltung: Blob-Stores sind heute pro Site getrennt.
- **Später, Anbindung an eine fremde Website:**
  - Die Stundenerfassung als eigenständige, passwortgeschützte Seite (z.B. `/erfassen`, ohne Prismic), die der Kunde von seiner Website verlinkt.
  - Damit wäre auch Stundenabrechnung im Angebot möglich.
