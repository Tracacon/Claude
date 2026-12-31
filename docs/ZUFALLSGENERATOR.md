# Zufallsgenerator für die Bühne

**Profil → Team → Zufallsgenerator** (`/team/zufallsgenerator`), nur für Team und Admins. Gäste brauchen keine App und kein Konto.

1. **Lose im Lostopf:** je Losfarbe die kleinste und größte ausgegebene Nummer eintragen, z. B. Rot 1–300 und Blau 1–200. Weitere Bereiche
   lassen sich jederzeit ergänzen, auch für dieselbe Farbe (nur ohne doppelte Nummern). Entfernen geht, solange daraus noch nichts gezogen wurde.
2. **Gewinne:** Name und Anzahl. Die Summe ist die Zahl der Lose, die gezogen werden.
3. **Beamerfenster öffnen** und auf den Beamer ziehen, dort bei Bedarf die angepasste Tonspur über „Tonspur auswählen“ laden (MP3, maximal 1 MB), „Ton aktivieren“, „Sound testen“ und Lautstärke einstellen. Dann „Vollbild starten“. Die eigene Tonspur bleibt im lokalen Browserprofil, ohne Upload; beim Öffnen nach Browserneustart den Ton erneut freigeben.
4. **Los ziehen.** Gezogen wird aus allen Farben zusammen, der Beamer zeigt Farbe und Nummer mit der eigenen Tonspur nach 2,4 Sekunden (Danis Schnitt: gemeinsam 4,8 s gekürzt). Ohne eigene Tonspur bleibt die Ziehung stumm; es gibt keinen Ersatzsound. Die Tonspur lässt sich auch bei einem bereits angezeigten Ergebnis wechseln oder entfernen, ohne Lose oder Gewinne zu löschen. Nur ein Beamerfenster pro Browserprofil kann den Ton freigeben. Andere Fenster schließen oder dort den Ton ausschalten; ohne sie läuft die Ziehung stumm weiter. Ist die Person da: „Gewinn übergeben“ (heller Bestätigungston mit Hall). Sonst „Nicht da · neu ziehen“ (tiefer Rücksetzton mit Hall, 1,6 Sekunden Vorlauf, dann exakt synchron dieselbe MP3) für denselben Gewinn. Keine Überlagerung, keine Wiederholung bei Reload oder Vollbild.
5. Nach einer Probe „Ziehungen löschen“. Lose und Gewinne bleiben stehen.

- Jedes Los (Farbe und Nummer) wird höchstens einmal gezogen, auch nach „Nicht da“. Alle offenen Lose sind gleich wahrscheinlich
  (Zufall aus dem Browser, `crypto.getRandomValues`).
- Der Stand liegt nur auf dem Gerät (`localStorage`), damit die Ziehung bei schlechtem WLAN weiterläuft. Deshalb auf dem Gerät und im
  Browser vorbereiten, mit dem gezogen wird. Kein privates Fenster, Browserdaten bis nach der Messe nicht löschen. Beide Fenster vorher öffnen.
- Wer welches Los hat, weiß die App nicht. Dass jede Person nur ein Los bekommt, regelt die Ausgabe vor Ort.
- Der bisherige Messepass mit Losen in der App bleibt unverändert und getrennt.
- Technik: `src/lib/number-draw.ts`, `src/components/number-draw/`; die 16:9-Leinwand nutzt den Original-Look des Einlass-/Kassenmonitors (Kritzelwand, Axolotl, Türkis) und die eigene Lucky-Pack-Animation. Die frühere Messepass-Leinwand bleibt unverändert.
  Steuerung und Beameransicht funktionieren mit den bisherigen lokalen Ziehungsdaten. Bei reduzierter Bewegung steht das Ergebnis sofort bereit; die Ziehung bleibt stumm. Ein Wechsel zu Vollbild wiederholt keinen Ton.
  Browsertest: `tests/e2e/number_draw_flow.py`.
