# Neuer Kunde: Branch mit neuem Prismic-Repository verbinden

Schritt für Schritt vom leeren Prismic-Repository bis zur laufenden Netlify-Site.
Grundregeln zu Branches: `docs/git-strategie.md`.

## 1. Prismic-Repository anlegen

1. Auf [prismic.io/dashboard](https://prismic.io/dashboard) ein neues Repository anlegen.
   Name = späterer `repositoryName` (z.B. `muster-gmbh` → `muster-gmbh.prismic.io`).
2. Hauptsprache **German - Switzerland (de-ch)** wählen.
3. Den Einrichtungs-Assistenten («Set up your project», «Copy setup prompt», «Waiting for your
   project to connect…») **nicht** verwenden. Er ist für neue Projekte gedacht und wartet auf die
   neue Prismic-CLI. Unser Projekt verbindet sich über Slice Machine (Schritt 3). Assistent
   schliessen bzw. direkt `https://<repo>.prismic.io` öffnen.
   - Lässt sich der Assistent nicht schliessen: ignorieren, das Repository existiert bereits.
     Direkt `https://<repo>.prismic.io/builder/working` öffnen oder einfach mit Schritt 2 und 3
     weitermachen; nach dem Push aus Slice Machine verschwindet er.
   - Findet Slice Machine das Repository nicht: `npx prismic login` mit dem Konto, dem das
     Repository gehört, danach Slice Machine neu starten.

## 2. Branch anlegen

```sh
git checkout main
git pull
git checkout -b <kunde> main
```

In `slicemachine.config.json` (branch-eigen, kommt nie nach `main`):

```json
"repositoryName": "<repo>",
"plan": "basis"
```

- `plan`: `basis`, `professional` oder `individuell` (`gating.json` › `plans`)
- Zusatz-Features oder Abschaltungen: `"features": [...]`, `"featuresDisabled": [...]`
  (am einfachsten über `/agency/gating` im lokalen Dev-Server)
- Prüfen, dass der Merge-Schutz eingerichtet ist: `git config --get merge.ours.driver` → `true`

Modelle für diesen Plan erzeugen:

```sh
node scripts/build-customtypes.js
```

## 3. Modelle nach Prismic übertragen

1. **Write-Token anlegen:** `https://<repo>.prismic.io` › Settings › API & Security ›
   **Write APIs** › Application anlegen, Name z.B. «KLAP WEB – Wartung (nicht löschen)» (nur
   Bezeichnung, der Kunde sieht sie) › **Generate token** › Token kopieren.
2. **Token in `.env` speichern** (Block 1, einmal pro Kunde, gilt danach auf dem Branch
   automatisch):

   ```sh
   PRISMIC_WRITE_TOKEN_<REPO>=<Token>
   ```

   `<REPO>` = `repositoryName` aus `slicemachine.config.json`, gross, `-` → `_`
   (z.B. `ubs-fitnessclub-neu` → `PRISMIC_WRITE_TOKEN_UBS_FITNESSCLUB_NEU`). Prüfen:
   `npm run push:models` zeigt das Repository und die Modelle; «Kein Write-Token für …» nennt den
   erwarteten Namen. Denselben Token später auf Netlify als `PRISMIC_WRITE_TOKEN` setzen (Abschnitt 6).

3. Übrige Werte in `.env` Block 2 auf den neuen Kunden anpassen, siehe `.env.example`.
4. `npm run dev` startet Website (http://localhost:5173) und Slice Machine
   (http://localhost:9999).
5. In Slice Machine mit dem Prismic-Konto anmelden, das Zugriff auf das neue Repository hat.
6. **Push** klicken. Alle Inhalts-Typen und Inhalts-Elemente des Plans landen im Repository.

Die Website zeigt bis Abschnitt 4 einen Fehler («Kritisches Dokument fehlt …»). Das ist normal.

**Ohne Login beim Kunden (Konto gehört dem Kunden allein):** Modelle per Write-Token übertragen,
statt über Slice Machine:

```sh
npm run push:models              # zeigt neue/geänderte Modelle, überträgt nichts
npm run push:models -- --apply   # überträgt sie (Types API, PRISMIC_WRITE_TOKEN aus .env)
```

- Repository aus `slicemachine.config.json`, Token aus `.env`: `PRISMIC_WRITE_TOKEN_<REPO>` (z.B.
  `PRISMIC_WRITE_TOKEN_UBS_FITNESSCLUB_NEU`, einmal pro Kunde eintragen), sonst `PRISMIC_WRITE_TOKEN`
- Löscht nie: Modelle, die nur noch in Prismic existieren, werden nur aufgelistet
- Screenshots der Inhalts-Elemente bleiben erhalten (neue Elemente haben keinen)
- Token vor der Übergabe des Kontos erstellen; der Kunde kann danach sein Passwort ändern. Löscht er
  den Token, sind keine Modell-Updates mehr möglich

## 4. Pflicht-Dokumente in Prismic anlegen

In dieser Reihenfolge, jeweils veröffentlichen:

| Inhalts-Typ    | Mindestens                                                    |
| -------------- | ------------------------------------------------------------- |
| Einstellungen  | «Website Titel», «Website Domain», «Absender-E-Mail»          |
| Design Vorlage | Farben, Schrift, **«Aktiv» = Ja** (genau eine aktive Vorlage) |
| Navigation     | mindestens ein Link                                           |
| Page           | Startseite mit UID **`home`**                                 |

Impressum, Datenschutz und AGB kommen aus dem Code (`[legal=legal]`), die Angaben dazu aus den
Einstellungen.

Solange die Website im Aufbau ist: Einstellungen › «Platzhalter statt Startseite» = Ja
(Vorschau der Startseite zeigt trotzdem die echte Startseite) und SEO › «Ganze Website nicht
indexieren» = Ja.

Danach lokal prüfen: `npm run dev` → http://localhost:5173 lädt ohne Fehler.

## 5. Committen

Nur auf dem Kunden-Branch, nicht nach `main`:

```sh
git add slicemachine.config.json
git commit -m "<Kunde>: Prismic-Repository und Plan"
git push -u origin <kunde>
```

## 6. Netlify-Site anlegen

1. Netlify › Add new site › Import from Git › Repository `klapweb`, **Branch `<kunde>`**.
   Build-Einstellungen kommen aus `package.json` / `netlify.toml` (Build `npm run build`).
2. Site settings › Environment variables (Block 2 aus `.env.example`, Werte des Kunden):
   - `NETLIFY_SITE_ID` (Site settings › General › Site ID), `NETLIFY_TOKEN`
   - `ADMIN_SIGN_SECRET` (signiert die Admin-Anmeldung), pro Kunde ein eigener Zufallswert: `openssl rand -base64 32`
   - `ADMIN_SECRET` (Admin-Login `/admin`), pro Kunde ein eigenes, anders als `AGENCY_SECRET`.
     Neue Geräte brauchen zusätzlich einen Code per Mail, sobald `RESEND_API_KEY`, «Absender-E-Mail» und
     «Benachrichtigungen an (intern)» gesetzt sind (sonst Warnung im Dashboard)
   - `RESEND_API_KEY` (E-Mails), Absender-Domain in Resend verifizieren
   - `PRISMIC_WRITE_TOKEN` (Token aus Abschnitt 3, Design Studio)
   - je nach Plan/Features weitere: `ANTHROPIC_API_KEY` (Chat-Bot), `DOOR_CODE` … (`gating.json` › `features.<id>.env`)
3. Deploy auslösen und die Netlify-URL öffnen.

## 7. Prismic mit der Website verbinden

1. **Vorschau:** Prismic › Settings › Previews › Create a preview
   - Domain: Netlify-URL bzw. Kunden-Domain (`https://…`)
   - Link Resolver / Preview route: **`/api/preview`**
2. **Neu bauen beim Veröffentlichen:** Netlify › Site settings › Build & deploy › Build hooks ›
   Hook anlegen (Branch `<kunde>`), URL kopieren → Prismic › Settings › Webhooks › neuer Webhook
   mit dieser URL, Auslöser «A document is published / unpublished».
   Ohne Webhook erscheinen veröffentlichte Inhalte erst nach dem nächsten Deploy (Seiten sind
   vorgerendert).
3. **Live-Ansicht im Page Builder** (Inhalts-Elemente werden beim Bearbeiten live angezeigt):
   beliebiges Dokument öffnen › oben rechts **⋮ › «Live preview settings»** › URL
   **`https://<domain>/slice-simulator`** (z.B. `https://klap-web.ch/slice-simulator`) › Save.
   - Route `src/routes/slice-simulator` ist im Kern vorhanden, nichts einzurichten
   - Tippfehler in der Domain (z.B. `klap-web-ch` statt `klap-web.ch`) → jedes Element zeigt «Error»
   - Neue Felder/Varianten erscheinen erst nach dem Deploy des Codes; vorher «Error» bei
     betroffenen Elementen

## 8. Domain und Start

1. Netlify › Domain management › Kunden-Domain hinzufügen, DNS beim Anbieter setzen.
2. Prismic › Einstellungen › «Website Domain» auf die Kunden-Domain setzen (Sitemap, robots.txt).
3. Vorschau-Domain (Schritt 7.1) und Live-Ansicht-URL (Schritt 7.3) in Prismic auf die
   Kunden-Domain ändern.
4. Zum Start: «Platzhalter statt Startseite» = Nein und «Ganze Website nicht indexieren» = Nein
   (in allen Sprachen der Einstellungen), veröffentlichen.

## Danach: Kern-Änderungen übernehmen

Neue Kern-Änderungen kommen per `git merge main` (Skill `/kunden-merge`). Neue oder geänderte
Modelle danach jeweils mit **Push** in Slice Machine übertragen.
