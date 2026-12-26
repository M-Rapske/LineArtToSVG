# Linienbild zu SVG

Wandelt schwarzweiße Linienbilder, zum Beispiel Ausmalbilder, in saubere SVG-Dateien um. Die Linien werden weich, Ecken und Spitzen bleiben spitz.

![Das Programm mit dem Beispielbild](docs/vorschau.png)

## Herunterladen

Die neueste Version liegt unter [Releases](https://github.com/M-Rapske/linienbild-zu-svg/releases/latest):

| Datei | Für wen |
| --- | --- |
| `Linienbild-zu-SVG-Setup-….exe` | Windows, wird installiert |
| `Linienbild-zu-SVG-Portable-….exe` | Windows, startet ohne Installation |
| `Linienbild-zu-SVG-….AppImage` | Linux |
| `Linienbild-zu-SVG-Browser.html` | alle anderen: Datei im Browser öffnen |

Das Programm ist nicht signiert. Windows zeigt deshalb beim ersten Start „Der Computer wurde durch Windows geschützt“. Wähle „Weitere Informationen“ und dann „Trotzdem ausführen“, wenn du die Datei von hier geladen hast.

## Was es kann

- **Strichbreite** überall gleich oder wie im Original
- **Laser-Ausgabe** als Linien zum Abfahren oder als Flächen mit Umriss. Flächen sind blau, Umrisse rot, Linien schwarz, damit sie sich im Laserprogramm getrennt auswählen lassen. Das Motiv ist 200 mm breit, die Größe stellst du im Laserprogramm ein.
- **Radierer und Stift**, um Striche zu entfernen oder Lücken zu schließen
- **Mehrere Bilder** auf einmal umwandeln und als ZIP speichern
- **Bild per URL** direkt aus dem Netz laden

Alle Bilder werden auf deinem Computer verarbeitet und nirgendwohin hochgeladen.

## Updates

Beim Start fragt das Programm bei GitHub nach, ob es eine neuere Version gibt, und zeigt dann einen Hinweis mit Link. GitHub sieht dabei wie bei jedem Aufruf deine IP-Adresse. Die Prüfung lässt sich unten rechts bei „Beim Start prüfen“ abschalten.

## Kommandozeile

Braucht [Node.js](https://nodejs.org) ab Version 22.

```
npm install
node cli.js bilder/ -o svgs/ --laser linie
node cli.js --hilfe
```

## Selbst bauen

```
npm install
npm start        # Programm starten
npm test         # Tests
npm run dist     # Installationsdateien nach dist/
```

### Neue Version veröffentlichen

```
npm version patch
git push --follow-tags
```

`patch` macht aus 1.0.0 die 1.0.1, `minor` die 1.1.0. GitHub baut danach die Programme und legt die Veröffentlichung an. Alle Nutzer bekommen beim nächsten Start den Hinweis.

## Lizenz

[MIT](LICENSE), © M-Rapske. Die verwendeten Bausteine stehen in [THIRD-PARTY.md](THIRD-PARTY.md).
