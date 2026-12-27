# Linienbild zu SVG

Wandelt schwarzweiße Linienbilder, zum Beispiel Ausmalbilder, in saubere SVG-Dateien um, auch für den Laser. Die Linien werden weich, Ecken und Spitzen bleiben spitz.

> **English:** Converts black-and-white line art, such as coloring pages, into clean SVG files with smooth centerlines and sharp corners. It can also export for laser cutters. Free, runs offline on Windows, Linux or in any modern browser. The user interface is in German. [Download](https://github.com/M-Rapske/LineArtToSVG/releases/latest)

![Das Programm mit dem Beispielbild](docs/vorschau.png)

## Herunterladen

Die neueste Version liegt unter [Releases](https://github.com/M-Rapske/LineArtToSVG/releases/latest):

| Datei | Für wen |
| --- | --- |
| `Linienbild-zu-SVG-Setup-….exe` | Windows, wird installiert |
| `Linienbild-zu-SVG-Portable-….exe` | Windows, startet ohne Installation |
| `Linienbild-zu-SVG-….AppImage` | Linux |
| `Linienbild-zu-SVG-Browser.html` | Mac und alle anderen: Datei herunterladen und im Browser öffnen |

**Windows:** Das Programm ist nicht signiert. Windows zeigt deshalb beim ersten Start „Der Computer wurde durch Windows geschützt“. Wähle „Weitere Informationen“ und dann „Trotzdem ausführen“, wenn du die Datei von hier geladen hast.

**Linux:** Mach die Datei vor dem ersten Start ausführbar, in den Dateieigenschaften oder mit `chmod +x Linienbild-zu-SVG-*.AppImage`.

## So geht’s

1. Ziehe ein Bild ins Fenster oder klicke auf „Bilder wählen“.
2. Wähle rechts die **Ausgabe**. Anfangs ist „Laser: Linien abfahren“ eingestellt. Zum Drucken oder Weiterbearbeiten nimmst du „Bildschirm und Druck“.
3. Prüfe das Ergebnis mit „Vergleich“ und klicke auf „SVG speichern“.

**Geeignet** sind dunkle Linien auf hellem Grund, als PNG, JPG oder WebP. Fotos und weiße Linien auf schwarzem Grund eignen sich nicht. Bilder über 16 Megapixel werden vor dem Umwandeln verkleinert.

## Was es kann

- **Strichbreite** überall gleich oder wie im Original
- **Laser-Ausgabe** als Linien zum Abfahren oder als Flächen mit Umriss. Flächen sind blau, Umrisse rot, Linien schwarz, damit sie sich im Laserprogramm getrennt auswählen lassen.
- **Radierer und Stift**, um Striche zu entfernen oder Lücken zu schließen
- **Mehrere Bilder** auf einmal umwandeln und als ZIP speichern
- **Bild per URL** laden. In der Browser-Datei sperren viele Webseiten das; speichere das Bild dann und wähle es aus.

**Größe beim Lasern:** Das ganze Bild samt weißem Rand ist 200 mm breit, das Motiv selbst ist also meist schmaler. Die endgültige Größe stellst du im Laserprogramm ein.

## Wenn etwas nicht passt

| Problem | Abhilfe |
| --- | --- |
| Störende kleine Punkte | „Flecken entfernen“ höher stellen |
| Blasse oder graue Linien fehlen | „Schwarz-Schwelle“ höher stellen |
| Linien kleben zusammen | „Schwarz-Schwelle“ niedriger stellen |
| Kurven sind unruhig | „Glättung“ höher stellen |
| Kleine Details gehen verloren | „Glättung“ niedriger stellen |
| Spitzen werden rund | „Ecken spitz halten“ höher stellen |
| Kurze Striche fehlen beim Lasern | „Kürzeste Linie“ niedriger stellen |

Fehler gefunden oder eine Idee? Schreib sie bei den [Issues](https://github.com/M-Rapske/LineArtToSVG/issues) auf, am besten mit dem Bild, um das es geht. Issues sind öffentlich: Häng nur Bilder an, die du zeigen darfst.

## Datenschutz und Updates

Alle Bilder werden auf deinem Computer verarbeitet und nirgendwohin hochgeladen.

Beim Start fragt das Programm bei GitHub nach, ob es eine neuere Version gibt, und zeigt dann einen Hinweis mit Link. GitHub sieht dabei wie bei jedem Aufruf deine IP-Adresse. Die Prüfung lässt sich unten rechts bei „Beim Start prüfen“ abschalten.

## Kommandozeile

Für viele Bilder oder eigene Abläufe. Braucht [Node.js](https://nodejs.org) ab Version 22 und den Quellcode aus diesem Repository.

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

Wie eine neue Version entsteht, steht in [docs/veroeffentlichen.md](docs/veroeffentlichen.md).

## Lizenz

[MIT](LICENSE), © M-Rapske. Die verwendeten Bausteine stehen in [THIRD-PARTY.md](THIRD-PARTY.md).
