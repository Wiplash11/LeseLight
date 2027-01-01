# LeseLight für Android

Diese Android-App packt die Web-App `web/leselicht.html` in eine eigene App und fügt Handy-Funktionen hinzu.

## Was die App kann
- **Natürliche Stimmen ohne Schlüssel (neu in 1.2):** Supertonic 3 läuft direkt auf dem Handy (sherpa-onnx). 10 deutsche Stimmen, ruhiger Vortrag im Fluss, kein Internet nötig, nachdem das Stimmpaket (einmalig etwa 129 MB) beim ersten Vorlesen geladen wurde. Bis dahin und bei Problemen liest die Gerätestimme weiter.
- **Weiterlesen bei ausgeschaltetem Display:** Benachrichtigung mit Pause/Weiter/Vor/Zurück, Tasten auf dem Sperrbildschirm und am Kopfhörer.
- Vorlesen mit den Stimmen deines Handys (Android-Sprachausgabe). Am natürlichsten klingen Stimmen mit „Premium“ im Namen.
- **Natürliche KI-Vorleser (Gemini):** Eine KI-Stimme liest ganze Absätze im Fluss, mit Betonung, Atmung und Pausen. Sprecherin oder Sprecher, 30 Stimmen, 13 Genres (Angenehm, Erzähler, Sachlich, Action, Thriller, Horror, Drama, Romantik, Fantasy, Hektisch, Heiter, Traurig, Kinder) mit jeweils passenden Stimmen. Unten über „Stimmen“ oder durch erneutes Tippen auf Sprecherin/Sprecher öffnet sich die Stimmenliste zum Probehören und Auswählen und Tempo sind wählbar. Mit „✦ Automatisch“ plant die Claude-KI-Regie Stimmung und Rollen pro Satz, wörtliche Rede bekommt eine eigene Stimme. Braucht einen kostenlosen Gemini-API-Schlüssel von aistudio.google.com/apikey (in den Einstellungen eintragen).
- **Text analysieren:** Ein Tipp auf „✦ Text analysieren“ lässt die KI Genre, Stimmung, Tempo und Figuren erkennen. Danach wählt sie automatisch Sprecherin oder Sprecher, die passende Stimme und das Grundtempo (abschaltbar in den Einstellungen). Läuft mit dem Claude- oder dem Gemini-Schlüssel.
- Kamera und Dateien (PDF, Word, TXT, Bilder) öffnen, Texte als .txt in Downloads/Leselicht speichern.
- Texte aus anderen Apps über „Teilen“ an Leselicht schicken.
- Texterkennung aus Fotos und die KI-Regie laufen über die Claude-API mit deinem eigenen API-Schlüssel (in der App unter Einstellungen eintragen).

## APK bauen

**Fertige APK:** Die aktuelle Version liegt unter „Releases“. Sie lässt sich ab Version 1.1 über die installierte App installieren.

**Über GitHub:** Der Workflow `.github/workflows/apk.yml` baut bei jedem Push eine Test-APK. Sie hat einen anderen Signaturschlüssel und lässt sich deshalb nicht über eine installierte Version installieren.

**Mit Android Studio:** Ordner öffnen, warten bis Gradle fertig ist, dann *Build › Build APK(s)*.

**Mit der Kommandozeile:** `gradle assembleRelease` (Gradle 8.9 oder neuer, JDK 17, Android SDK). Die APK liegt dann unter `app/build/outputs/apk/release/app-release.apk`.

## Web-Teil aktualisieren
Nach Änderungen an `web/leselicht.html` einmal `python3 web/build_index.py` ausführen. Das kopiert die Web-App nach `app/src/main/assets/www/`.
