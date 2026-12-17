# Netlify Blobs: Speicherregion (Datenschutz)

Stand 2026-12-04.

## Ausgangslage

- `getStore()` ohne `region` speichert in **us-east-2 (Ohio, USA)**, unabhängig von der Functions-Region. Geprüft auf klap-web-main: alle 18 Stores liegen in us-east-2, eu-central-1 ist leer.
- Die Functions (SSR, API, Admin) laufen standardmässig ebenfalls in **us-east-2** (`cmh`). Die Daten werden also auch dort verarbeitet.
- Erlaubte Blob-Regionen: `us-east-1`, `us-east-2`, `eu-central-1` (Frankfurt), `ap-southeast-1`, `ap-southeast-2`.
- Eine Region gilt pro Aufruf. Ein Aufruf ohne Region sieht die Daten in einer anderen Region nicht. Ein Wechsel verschiebt keine Daten.

## Im Code

- Region pro Branch: `slicemachine.config.json` → `"blobRegion": "eu-central-1"`. Fehlt der Eintrag, gilt `us-east-2` (bisheriges Verhalten).
- Jeder Store nur über `getBlobStore()` (`src/lib/server/blobStore.ts`), nie `getStore()` direkt. Ausnahme `netlify/functions/*` (kein `$lib`, z.B. `send-reminders.ts`, `lighthouse.ts`): lesen `blobRegion` selbst.
- Neuer Store → `getBlobStore({ name, siteID, token })`.

## Migration einer Site (z.B. nadja → Frankfurt)

Pro Netlify-Site einzeln. Das Skript liest Site und Token aus `.env` (`NETLIFY_SITE_ID`, `NETLIFY_TOKEN`), andere Site mit `--site <id>`.

1. **Code verteilen:** Der Helfer ist ohne `blobRegion` wirkungslos und kann in alle Branches gemergt werden.
2. **Trockenlauf:** `node scripts/migrate-blobs-region.mjs --site <id>`. Zeigt pro Store die Anzahl Einträge und was fehlt.
3. **Kopieren:** `node scripts/migrate-blobs-region.mjs --site <id> --copy --confirm <site-name>`. Kopiert alle Einträge mit Metadaten und prüft jede Kopie (Inhalt + Metadaten). Löscht nichts.
4. **Ruhiges Zeitfenster (ca. 5 Min.):** Im Admin nichts ändern oder löschen. Formulare auf der Website sind selten, ein Nachholen fängt sie auf (Schritt 6).
5. **Umschalten:** Im Kunden-Branch `"blobRegion": "eu-central-1"` in `slicemachine.config.json`, committen, pushen. Optional vorher in Netlify **Cloud compute › Functions › Region** auf `EU (Frankfurt)` stellen (Pro-Plan; wirkt erst mit dem nächsten Deploy).
6. **Nachholen:** Sobald der Deploy live ist, Schritt 3 nochmals ausführen. Kopiert Einträge, die die alte Version noch in us-east-2 geschrieben hat. Abweichende Einträge werden nicht überschrieben, sondern gemeldet.
7. **Prüfen:** Admin-Bereiche durchsehen (Assistenz, Stunden, Kunden, Rechnungen …). Auch lokal: `.env` zeigt auf eine andere Site (z.B. klap-web-main) → diese Site ebenfalls migrieren, sonst ist der Admin lokal leer.
   7a. **Datenschutzerklärung:** Mit `blobRegion` `eu-central-1` zeigt der Standardtext (`PrivacyContent.svelte`, «Hosting» und Assistenz-Abschnitt) automatisch «Frankfurt (EU)» statt «USA». Deshalb `blobRegion` nur zusammen mit der Functions-Region Frankfurt setzen. Hat die Site einen eigenen Datenschutztext in Prismic, diesen von Hand anpassen.
8. **Alte Daten löschen (nach einigen Tagen):** `node scripts/migrate-blobs-region.mjs --site <id> --delete-source --confirm <site-name>`. Löscht in us-east-2 nur Einträge, deren Kopie identisch ist, und nur in Stores ohne Abweichung.

**Rückweg** vor Schritt 8: `blobRegion` wieder entfernen und deployen. Die alten Daten in us-east-2 sind noch da. Einträge, die in der Zwischenzeit in Frankfurt entstanden sind, mit `--from eu-central-1 --to us-east-2 --copy` zurückholen.

**Achtung:** Was zwischen Schritt 3 und Schritt 5 in us-east-2 gelöscht wird, bleibt in Frankfurt erhalten (deshalb Schritt 4).
