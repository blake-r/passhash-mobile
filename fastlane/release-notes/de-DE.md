# Release notes (de-DE)

Add one line per user-visible change under the list below. On release the workflow takes
every line added since the last published release and sends it to Google Play as the
changelog of this versionCode. Google Play allows 500 characters per locale, so the whole
list of unreleased lines has to fit that budget: consolidate lines instead of appending.

Keep lines short and written for users — no file names or internal refactors.

- Der Keeper speichert Seiten-Tags und Einstellungen verschlüsselt (AES-256-GCM, Schlüssel im Android Keystore).
- Neues Design: neues App-Icon sowie dunkles und helles Theme.
- Sprache und Design lassen sich jetzt im neuen Tab Einstellungen verwalten.
- Die Edge-to-Edge-Darstellung und das Verhalten der Systemleisten unter Android wurden verbessert.
- Seiten und Hinweise laden wieder: der vorherige Build konnte den Keeper nicht öffnen.
- Das erzeugte Passwort wird wieder kopiert, auch per Schaltfläche daneben.
- Seiten erscheinen als lesbare Liste, Tag-Hinweise zeigen alle Seiten statt fünf.
- Jede Seite zeigt ihre Einstellungen als Symbolreihe mit Legende und Filter.
- Der Keeper meldet, wenn Einstellungen nicht geöffnet werden können, und stellt sie her.
- Screenreader beschreiben Einstellungen in Worten; helles Theme hat mehr Kontrast.
- Keeper-Einträge lassen sich im Generator bearbeiten; nach links wischen löscht mit Rückgängig.
- Der Keeper legt datierte Sicherungen an, stellt sie her und verlangt vor dem Import einen Export.
