# Zufallsgenerator für die Bühne

**Profil → Team → Zufallsgenerator** (`/team/zufallsgenerator`), nur für Team und Admins. Gäste brauchen keine App und kein Konto.

1. **Nummern im Lostopf:** kleinste und größte ausgegebene Nummer eintragen. Der Bereich lässt sich später anpassen.
2. **Gewinne:** Name und Anzahl. Die Summe ist die Zahl der Nummern, die ausgelost werden.
3. **Beamerfenster öffnen** und auf den Beamer ziehen, dort „Vollbild starten“.
4. **Nummer ziehen.** Ist die Person da: „Gewinn übergeben“. Sonst „Nicht da · neu ziehen“ für denselben Gewinn.
5. Nach einer Probe „Ziehungen löschen“. Nummern und Gewinne bleiben stehen.

- Jede Nummer wird höchstens einmal gezogen, auch nach „Nicht da“. Alle offenen Nummern sind gleich wahrscheinlich
  (Zufall aus dem Browser, `crypto.getRandomValues`).
- Der Stand liegt nur auf dem Gerät (`localStorage`), damit die Ziehung bei schlechtem WLAN weiterläuft. Deshalb auf dem Gerät und im
  Browser vorbereiten, mit dem gezogen wird. Kein privates Fenster, Browserdaten bis nach der Messe nicht löschen. Beide Fenster vorher öffnen.
- Wer welche Nummer hat, weiß die App nicht. Dass jede Person nur eine Nummer bekommt, regelt die Ausgabe vor Ort.
- Der bisherige Messepass mit Losen in der App bleibt unverändert und getrennt.
- Technik: `src/lib/number-draw.ts`, `src/components/number-draw/`; die Leinwand teilt sich `StageView` mit dem Messepass.
  Browsertest: `tests/e2e/number_draw_flow.py`.
