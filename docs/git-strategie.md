# Git-Strategie: Kern und Kunden-Branches

Ein Repository und viele Websites: Jede Kunden-Website ist ein eigener Branch. `main` enthält den
**Kern**, also die Grundstruktur aller Features (Slices, Custom Types, Admin, E-Commerce, Aufgaben …).
Kunden-Branches bauen darauf auf.

**Grundsatz:** Alle Websites stimmen 1:1 mit `main` überein, unabhängig vom Plan. Eigen ist nur
`slicemachine.config.json` (Prismic-Repository, Plan, Feature-Schalter). Einzige Ausnahme:
`klap-web-ch` (Agentur).

## Branch-Typen

| Typ                     | Weicht von `main` ab?                | Richtung zu `main`                       |
| ----------------------- | ------------------------------------ | ---------------------------------------- |
| `main` (Kern)           | –                                    | –                                        |
| Kunde (alle Pläne)      | Nein, nur `slicemachine.config.json` | Änderungen direkt auf `main` machen      |
| `klap-web-ch` (Agentur) | Ja (Katalog, Mietvertrag …)          | **Nie mergen**, nur Kern-Commits picken  |
| `*-staging`             | wie der zugehörige Branch            | wird aus dem zugehörigen Branch gespeist |

## Grundregeln

1. **`main` fliesst nach unten.** Jeder Branch holt Kern-Updates mit `git merge main`, auch wenn er
   weit zurückliegt. **Keine Cherry-Picks und keine eigenen Änderungen in Kunden-Branches**, auch
   nicht für dringende Fixes: Sie erzeugen Konflikte beim nächsten Merge.
2. **Nach oben fliesst nur Kern-Code.** Aus `klap-web-ch` gelangt nichts per Merge nach `main`,
   sondern nur einzelne Kern-Commits per `cherry-pick`.
3. **Ein Commit auf `klap-web-ch` ist entweder Kern oder Agentur, nie beides.**
4. **Wunsch eines Kunden:** zuerst Konfiguration (Prismic, Theme, Feature-Schalter), sonst Option,
   Feld oder Feature auf `main` (bei Bedarf exklusiv: `"plans": []` in `gating.json`), danach
   `git merge main`.
5. **Nach jedem Cherry-Pick sofort zurückmergen.** Wurde ein Commit nach `main` übernommen, im
   Ursprungs-Branch **sofort** `git merge main` ausführen, bevor auf `main` weitergearbeitet wird.
   Siehe [Warum zurückmergen?](#warum-zurückmergen).
6. **Branch nie wechseln, während gearbeitet wird.** Jeder Branch hat seine eigene
   `slicemachine.config.json`. Nach jedem Wechsel `npm run dev` neu starten, damit die Modelle für
   den Plan neu generiert werden.

```
                 ┌──────────── merge main ────────────┐
                 │                                    ▼
 main (Kern) ────┼──► alle Kunden (identischer Code)
                 └──► klap-web-ch ──► main  nur per cherry-pick (Kern-Commits)
```

## Kundenwünsche ohne eigenen Code

1. **Konfiguration statt Code:** Prismic-Inhalte, Settings, Theme, Feature-Schalter in
   `slicemachine.config.json`.
2. **Erweiterung im Kern:** Option, Feld, Variation oder Feature auf `main` ergänzen, sodass alle
   Kunden davon profitieren können. Nur für einen Kunden → exklusives Feature (`"plans": []`), beim
   Kunden mit `"features": ["<id>"]` einschalten.

## Workflows

### Kern-Änderung (für alle Kunden)

```sh
# auf main
git commit -m "Aufgaben: Abbrechen im Anmeldedialog"
# danach in jedem Kunden-Branch
git merge main
```

### Prüfen, ob ein Kunden-Branch 1:1 stimmt

```sh
# nach jedem Merge: darf nur slicemachine.config.json zeigen
git diff --name-only main <kunde>
```

### Allgemeine Verbesserung, die auf `klap-web-ch` entstanden ist

1. Als **eigenen** Commit festhalten, ohne Agentur-Code.
2. Auf `main` übernehmen:
   ```sh
   # auf main
   git cherry-pick <sha>
   ```
3. **Sofort** zurück in den Ursprungs-Branch und `git merge main` ausführen, bevor auf `main`
   weitergearbeitet wird. Dieser Merge ist meist konfliktfrei; wurde der Commit beim Cherry-Pick
   angepasst, entsteht hier einmalig ein kleiner Konflikt, der jetzt noch leicht zu lösen ist.
   ```sh
   # auf klap-web-ch
   git merge main
   ```

Gibt es beim Cherry-Pick Konflikte in Dateien, die es auf `main` nicht gibt, gehört der Commit
(oder Teile davon) zum Agentur-Code und nicht in den Kern.

### Warum zurückmergen?

Ein Cherry-Pick erzeugt auf `main` eine **Kopie** mit neuer Commit-ID. Für Git sind Original und
Kopie zwei verschiedene Commits, und der gemeinsame Stand der beiden Branches (`git merge-base`)
rückt nicht vor. Beim nächsten Merge vergleicht Git deshalb mit einem alten Stand und sieht die
Änderung auf beiden Seiten.

Solange beide Seiten exakt gleich aussehen, geht das gut. Ändert `main` dieselben Zeilen danach
weiter (z.B. ein neues Feld in einer gerade übernommenen Datei), meldet Git Konflikte in allen
diesen Dateien, obwohl inhaltlich nichts widersprüchlich ist. So geschehen im Oktober 2026:

- Teilaufgaben auf `campelli` gebaut → nach `main` kopiert → auf `main` Feld «Priorität» in
  denselben Dateien ergänzt → `git merge main` in `campelli`: Konflikte in 5 Dateien
- Warenkorb auf `klap-web-ch` gebaut → beim Kopieren nach `main` angepasst (ohne Feld `slices`)
  → `git merge main` in `klap-web-ch`: Konflikte in `leistung/index.json` und `services.ts`

Ein Merge direkt nach dem Cherry-Pick setzt den gemeinsamen Stand auf heute; spätere Änderungen
auf `main` kommen danach konfliktfrei an.

Prüfen, wie alt der gemeinsame Stand ist:

```sh
git log -1 --format='%h %cd %s' $(git merge-base HEAD main)
```

Liegt er weit zurück, obwohl kürzlich Commits nach `main` kopiert wurden: zuerst `git merge main`.

### Plan eines Kunden ändern

Nur `plan` in `slicemachine.config.json` ändern, committen, `npm run dev`, `slicemachine push`.
Der Code bleibt gleich.

### Neuer Kunde

```sh
git checkout -b <kunde> main
# slicemachine.config.json: repositoryName + plan setzen, committen
```

Komplette Anleitung (Prismic-Repository, Slice Machine, Netlify, Vorschau, Webhook): `docs/neuer-kunde.md`.

## Schutz von `slicemachine.config.json`

`.gitattributes` enthält `slicemachine.config.json merge=ours`. Dafür muss der Merge-Treiber lokal
einmal eingerichtet sein:

```sh
git config merge.ours.driver true
```

Einschränkung: `merge=ours` greift nur, wenn die Datei **auf beiden Seiten** geändert wurde. Wurde
sie nur auf der anderen Seite geändert, übernimmt Git deren Version ohne Rückfrage. Deshalb:

- Änderungen an `slicemachine.config.json` immer in einem eigenen Commit, nie zusammen mit Kern-Code
- Nach jedem Merge und Cherry-Pick prüfen: `git diff HEAD~1 -- slicemachine.config.json`

## Nützliche Befehle

```sh
# Was hat dieser Branch, das main nicht hat? (bei Kunden: nur Merges und slicemachine.config.json)
git log --oneline main..HEAD

# Welche Kern-Updates fehlen diesem Branch?
git log --oneline HEAD..main

# Inhaltliche Abweichung eines Branches vom Kern
git diff --stat main <branch>

# Plan aller lokalen Branches
for b in $(git for-each-ref --format='%(refname:short)' refs/heads); do
  echo "$b: $(git show $b:slicemachine.config.json | grep -o '"plan": *"[^"]*"')"
done
```
