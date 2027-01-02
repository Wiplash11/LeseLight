# LeseLight für Android

**Lesen war gestern. Heute hörst du.**

**[LeseLight 1.4.1 herunterladen (APK, 39 MB)](https://github.com/Wiplash11/LeseLight/raw/Wiplash11/leselicht/download/LeseLight-1.4.1.apk)**

Diese Android-App packt die Web-App `web/leselicht.html` in eine eigene App und fügt Handy-Funktionen hinzu.

## Was die App kann (1.4.1)
Alles in dieser Liste läuft **ohne Schlüssel** und direkt auf dem Gerät.

- **Bücher verstehen:** Beim Öffnen liest `web/kern.js` Proben aus dem ganzen Text, erkennt Art (Roman, Krimi, Sachbuch, Kinderbuch …), Schreibstil, Erzählperspektive und Stimmung, und passt Stimmung und Pausen an.
- **Ganze Bücher:** EPUB, PDF, Word, TXT, HTML. Kapitel zum Springen. Texte liegen als einzelne Dateien im App-Speicher (`DocStore.java`), im Browser in IndexedDB. Die Bibliothek aus 1.2 wird beim ersten Start übernommen.
- **Saubere PDFs:** Seitenzahlen, Kopf- und Fußzeilen und Fußnoten werden nicht vorgelesen, getrennte Wörter wieder verbunden.
- **Lebendiges Vorlesen:** Wörtliche Rede bekommt passende Stimmen, wiederkehrende Figuren behalten ihre Stimme (einschaltbar). Abkürzungen, Zahlen, Daten und Beträge werden ausgeschrieben gesprochen. Eigene Aussprachen lassen sich in den Einstellungen eintragen.
- **Sechs Sprecher:** Elara, Piper und Sophie, Gideon, John und Tom, jeweils dunkel, mittel und hell. Einmal gewählt, lesen sie alle Texte. Stimmungen wie Spannung, Drama und Action ändern Tonhöhe, Tempo, Lautstärke und Pausen (`shape()` in `NeuralVoice.java`).
- **Bibliothek:** Favoriten, beliebig viele Ordner, auf Wunsch mit Selbstlöschen.
- **Hintergrund:** Hell, Grau, Dunkelgrau, Schwarz, Nachtgrün.
- **AGB und Datenschutz:** Entwurf in den Einstellungen, markierte Stellen sind offen.
- **Natürliche Stimmen:** Supertonic 3 über sherpa-onnx. Das Stimmpaket (etwa 129 MB) wird beim ersten Vorlesen einmal geladen; bis dahin liest die Gerätestimme.
- **Fotos und Scans:** Texterkennung mit ML Kit auf dem Gerät (`Ocr.java`), das Modell steckt in der APK.
- **Weiterlesen bei ausgeschaltetem Display** mit Benachrichtigung und Kopfhörertasten. Nach einem Anruf liest die App von selbst weiter, beim Abziehen der Kopfhörer hält sie an.
- Texte aus anderen Apps über „Teilen“ empfangen, Texte als .txt speichern.

Freiwillig, mit eigenem Schlüssel: Gemini-Stimmen und KI-Regie über Claude oder Gemini.

## APK bauen

**Fertige APK:** Die aktuelle Version liegt im Ordner [`download`](download). Sie lässt sich ab Version 1.1 über die installierte App installieren.

**Release:** `.github/workflows/release.yml` veröffentlicht die neueste APK aus `download` als Release, sobald sie auf dem Hauptzweig liegt. Den Text dazu nimmt der Ablauf aus der gleichnamigen `.md`-Datei.

**Über GitHub:** Der Workflow `.github/workflows/apk.yml` baut bei jedem Push eine Test-APK. Sie hat einen anderen Signaturschlüssel und lässt sich deshalb nicht über eine installierte Version installieren.

**Mit Android Studio:** Ordner öffnen, warten bis Gradle fertig ist, dann *Build › Build APK(s)*.

**Mit der Kommandozeile:** `gradle assembleRelease` (Gradle 8.9 oder neuer, JDK 17, Android SDK). Die APK liegt dann unter `app/build/outputs/apk/release/app-release.apk`.

## Web-Teil aktualisieren
Nach Änderungen an `web/leselicht.html` oder `web/kern.js` einmal `python3 web/build_index.py` ausführen. Das kopiert die Web-App nach `app/src/main/assets/www/` und baut die Browserfassung `web/leselicht-browser.html`.
