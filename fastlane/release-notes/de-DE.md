# Release notes (de-DE)

Add one line per user-visible change under the list below. On release the workflow takes
every line added since the last published GitHub release and sends it to Google Play as the
changelog of this versionCode (500 characters per locale at most).

Keep lines short and written for users — no file names or internal refactors.

- Der Keeper speichert Seiten-Tags und Einstellungen verschlüsselt (AES-256-GCM, Schlüssel im Android Keystore).
- Neues Design: neues App-Icon sowie dunkles und helles Theme.
- Sprache und Design lassen sich jetzt im neuen Tab Einstellungen verwalten.
- Die Edge-to-Edge-Darstellung und das Verhalten der Systemleisten unter Android wurden verbessert.
- Der Keeper meldet jetzt, wenn gespeicherte Einstellungen nicht geöffnet werden können, und kann sie aus der Einstellungsdatei der Vorgängerversion wiederherstellen.
- Keeper lässt sich in eine Datei sichern und wieder importieren; die Zwischenablage dient nur dem schnellen Teilen.
- Der Keeper zeigt gespeicherte Seiten jetzt als lesbare Liste statt als rohen verschlüsselten Text.
- Die Tag-Vorschläge zeigen alle gespeicherten Seiten statt nur fünf Einträge.
- Das Erzeugen für einen erhöhten Tag (+1) überschreibt nicht mehr die gespeicherten Einstellungen dieser Seite.
- Jede gespeicherte Seite zeigt ihre festgelegten Einstellungen als feste Symbolreihe, mit kurzer Legende und Filter für lange Listen.
- Screenreader beschreiben die Einstellungen jeder gespeicherten Seite jetzt in Worten statt in Symbolnamen.
- Legenden-Links und die aktive Tab-Beschriftung sind im hellen Theme besser lesbar; nicht festgelegte Einstellungen zeigen eine zentrierte Markierung, damit die Symbolreihe gleichmäßig bleibt.
- Gespeicherte Seiten und ihre Vorschläge laden wieder: der vorherige Build konnte den verschlüsselten Keeper nicht öffnen.
- Das erzeugte Passwort wird wieder kopiert, und eine Schaltfläche mit Zwischenablage-Symbol neben dem Passwortfeld kopiert es auf Anforderung.
