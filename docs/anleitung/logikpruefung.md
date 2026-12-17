# Logikprüfung Händlerbereich, Inserate, Shop (vor der Messe am 3.1.2027)

Grundlage: gelesener Code in `/home/user/claude` (Zweig `main`, Commit 064b3a7). Nur gelesen, nichts geändert, nichts im Browser ausprobiert. Wo etwas nur aus dem Code folgt und nicht gespielt wurde, steht es so da. "unklar" = aus dem Code nicht entscheidbar.
Aufwand: S = unter ½ Tag, M = ½ bis 2 Tage, L = mehr. Priorität: **A** = vor dem 3.1. nötig, **B** = vor dem 3.1. wünschenswert und klein, **C** = nach dem 3.1.
Zeilenangaben beziehen sich auf den gelesenen Stand. Texte stehen in `messages/de.json` (Schlüssel als Namensraum.Schlüssel).

Zur Einordnung: Heute ist der 17.12.2026, die Messe am 3.1.2027 ist in 17 Tagen. Datenbankänderungen kann nur der Auftraggeber im SQL Editor einspielen (`docs/UEBERGABE.md`); Textänderungen und kleine Oberflächenänderungen sind dagegen schnell machbar.

---

## Teil 1: Wie hängen Inserate, Marktplatz, Shop und Angebote zusammen (Ist-Zustand)

Das Wichtigste in einfachen Worten:

1. **Es gibt nur einen Warenbestand: die Tabelle der Inserate.** Eine Karte in der Sammlung, ein Inserat im Marktplatz und ein Artikel im "Shop" des Händlers sind dieselbe Zeile, nur mit anderem Status (Sammlung, aktiv, reserviert, erledigt, entfernt). Ein "Shop" als eigener Bereich existiert im Code nicht.
2. **Der Reiter "Shop" im Händlerprofil enthält keine Ware.** Er ist ein Schaufenster (Logo, Text, Messen, Stand). Die Ware steht im Reiter "Inserate" desselben Profils, erreichbar über den Knopf "Meine Inserate" (für Besucher: "Inserate ansehen").
3. **Für Besucher gibt es drei Wege zur Ware eines Händlers:** (a) Marktplatz (Suche über alle), (b) Profil des Händlers → Reiter "Inserate", (c) Hallenplan → Stand → "Zum Shop in der App (N Inserate)" bzw. 3D-Rundgang → "Angebot ansehen". Alle drei landen bei denselben Inseraten. (c) und (b) zeigen **alle** aktiven Inserate des Händlers, nicht nur die Ware für diese Messe.
4. **Marktplatz erkennt Händler nicht.** Karte und Detailseite zeigen kein Händlerzeichen (`src/components/listing-card.tsx`, `src/app/[locale]/marktplatz/[id]/page.tsx:245-255`, dort nur Rollenschild für Team/Admin). Es gibt keinen Filter "nur Händler". Der Verkäufer-Link führt auf das Profil, bei Händlern auf den Reiter "Shop", nicht auf die Inserate.
5. **Drei Dinge heißen "Mitbringen"/"Angebot", sind aber verschieden:** "Das bringe ich mit" (Händler, je Messe, Text und Tags), "Karte mitbringen" (Inserat einem Termin zuordnen, alle Mitglieder) und die Inserat-Art "Angebot" (Verkauf, Tausch, Verschenken). Dazu kommt "Übergabe: Auf einer Tracacon" als vierte Stelle.
6. **Händlerdaten kommen aus zwei Quellen mit Vorrangregeln**, die je nach Schalter `TRACACON_DEALER_PORTAL` wechseln: Odoo/tracacon.de oder die App.

Gesehene Wege, wo was für wen sichtbar ist (Besucher = nicht eingeloggt oder fremdes Mitglied):

| Was | Besucher sieht es hier | Händler pflegt es hier |
| --- | --- | --- |
| Logo, Shop-Name, Beschreibung, Link, Spiele, Waren | `/u/<name>` Reiter "Shop"; Händlerleiste im Hallenplan (nur Konto-Angaben, sonst Odoo); 3D-Rundgang | `/haendler/profil` (nur wenn Portal nicht aktiv/verbunden) |
| Händler in der Liste "Diese Händler sind dabei" | Terminseite `#haendler` (Daten **nur aus Odoo**, kein Link ins App-Profil) | tracacon.de |
| "Das bringe ich mit" | Reiter "Shop" (je Messe), Händlerleiste im Hallenplan | Reiter "Shop" → "Für diese Messe anpassen" |
| Einzelne Ware | Marktplatz, Reiter "Inserate", Terminseite `#mitbringen` (nur wenn zum Termin "mitgebracht"), über QR-Etikett | `/marktplatz/neu`, `/meine-inserate`, `/marktplatz/<id>/bearbeiten` |
| Anzahl Ware | Profil: "N Inserate" (aktiv + reserviert); Hallenplan/Rundgang: "N Inserate" bzw. "Angebote" (nur aktiv, ohne reserviert) | |

---

## Teil 2: Probleme (nummeriert)

### Block I. Begriffe und Wege (Inserat / Angebot / Shop / Sortiment / Artikel)

**1. "Shop" heißt in der App drei Verschiedenes, "Angebot" vier.**
- Beobachtung: Reiter-Beschriftung "Shop" (`DealerProfile.tab`) zeigt das Schaufenster ohne Ware (`src/components/dealer-profile.tsx`). Der Knopf `myShop` heißt "Meine Inserate", der Knopf `editShop` heißt "Shop bearbeiten" und öffnet die Seite "Händlerprofil gestalten" (`DealerProfile.editTitle`). Der Hallenplan sagt "Zum Shop in der App (N Inserate)" (`FloorPlan.toShop`), die Labels sagen "Noch 1 Stück im Shop" (`Labels.doneLeft`) und "Inserat ist nicht mehr im Shop" (`Labels.doneGone`). Das Profilfeld "Link zu eurem Online-Shop" meint einen externen Shop (`DealerProfile.fieldLink`, Hinweis: "Der Shop hier in der App (Meine Inserate) ist davon unabhängig"). Der 3D-Rundgang nennt dasselbe "Angebot(e)" (`public/rundgang-das-k/staende.v1.js:81-90`, Feld `angebote`). Im Marktplatz heißt "Angebot" die Art Verkauf/Tausch/Verschenken (`Market.offer`, Filter `?angebot=`; auch im Profil `?angebot=tausch`). "Sortiment" taucht im Code-Kommentar und in Docs auf ("Sortiment" in `docs/HAENDLERKONZEPT.md`), in der Oberfläche heißt es "Spiele"/"Was du anbietest". "Artikel": in der Oberfläche praktisch nicht benutzt, nur "Karte", "Ware", "Inserat", "Stück".
- Auswirkung: Händler suchen "meinen Shop", finden drei Orte; Besucher denken, "Shop" enthalte Ware, und tippen nochmal. Team und Auftraggeber können Fehler am Telefon nicht eindeutig beschreiben ("Shop bearbeiten" bearbeitet nicht den Shop).
- Verbesserung (Wortliste verbindlich, in `de.json` und `en.json` gleichzeitig): **Händlerprofil** = Schaufenster (Reiter, Seite "Händlerprofil bearbeiten"). **Inserat** = einzelne Ware im Marktplatz (nie "Shop", nie "Angebot"). **Inserate von X** = alle Inserate (Knöpfe "Alle Inserate ansehen"). **Sortiment** = Spiele und Warenarten (statt "Was du anbietest"). **Das bringe ich mit** bleibt für die Messe. **Art** (Verkauf/Tausch/Verschenken) statt "Angebot" in Filter und Formular. Konkret: Reiter "Shop" → "Händler"; `editShop` → "Händlerprofil bearbeiten"; `FloorPlan.toShop` → "Inserate ansehen (N)"; `Labels` "im Shop" → "im Marktplatz"; Rundgang "Angebote" → "Inserate"; `Market.offer`/`Listing.offer` → "Art". Das Wort "Shop" nur noch für den externen Online-Shop.
- Aufwand: S (nur Texte, ein Rundgang-Skript). Priorität: **B** (billig, sofort verständlicher; vor der Messe, weil Händler und Besucher gleichzeitig zum ersten Mal damit umgehen).

**2. Mehrere Beschriftungen für den Weg "Händlerprofil bearbeiten" und kein Eintrag im Menü.**
- Beobachtung: Der einzige Link auf `/haendler/profil` ist der Knopf "Shop bearbeiten" im Reiter (`src/components/dealer-profile.tsx:129`). Im Profilmenü gibt es für Händler keinen Eintrag für Händlerbereich, Etiketten, Verkauf oder Verkaufsliste (`src/components/user-menu.tsx`, `src/lib/user-menu-data.ts`). `/haendler` (Hub) hat keinen Menüeintrag, nur Rollenwahl, Homepage-Knopf und Anmeldung führen dorthin. Das Händlerprofil selbst erscheint erst nach der Freigabe als Reiter.
- Auswirkung: Wer das Profil schließt und später "Händlerprofil" sucht, findet es nur über Profil → Reiter. Händler, die per Link der Homepage kommen, landen auf dem Hub, nicht in einer Aufgabenliste.
- Verbesserung: Für Händler im Profilmenü einen Block "Händler" mit "Händlerprofil bearbeiten", "Meine Inserate", (wenn freigegeben) "Etiketten/Verkauf/Verkaufsliste". Die Zeile "Meine Inserate" bleibt für alle. Alternativ eine kleine "Aufgabenliste" im Reiter: Logo? Beschreibung? Rechnungsangaben? Challenge angemeldet? Inserate vorhanden?
- Aufwand: S bis M. Priorität: **B**.

**3. Beschreibungstext vermischt Dauerhaftes mit Messe-Inhalt.**
- Beobachtung: Pflichtfeld heißt "Über deinen Shop und was du zur Messe mitbringst" (`DealerProfile.fieldAbout`), Fehler "Bitte schreibe kurz, was du zur Messe mitbringst." (`Errors.shop_about_required`). Dasselbe leistet "Besonderes auf dieser Messe" je Messe (`fieldNote`) und "Das bringe ich mit". Der Kommentar in `src/lib/actions/dealer-profile.ts:262` behauptet "Pflicht: … 'Das bringe ich mit'", der Code prüft das nicht (nur Logo, Beschreibung, Rechnungsangaben).
- Auswirkung: Händler schreiben aktuelle Preise oder Aktionen ("Messe-Rabatt") in den Dauertext, der für alle Messen gilt und später veraltet.
- Verbesserung: Feld umbenennen in "Über dich und deinen Laden (gilt für alle Messen)", Fehlermeldung anpassen, Hinweis "Was du auf dieser Messe mitbringst, trägst du unten bei der Messe ein". Kommentar in der Datei korrigieren.
- Aufwand: S. Priorität: **B**.

**4. Veraltete Hinweise "Händler mit Tischbuchung" bei neuer Freigabelogik.**
- Beobachtung: Seit Freigabe durch das Team (SQL `20261216090000`) und Portal zählt die Freigabe, nicht die Tischbuchung. Mehrere Texte sagen noch das Alte: `DealerProfile.editNotDealer` ("sobald du … einen Händlertisch gebucht hast … oder das Team dich eingeladen hat"), `Errors.shop_not_dealer` und `Errors.dealer_not_dealer` ("nur für Händler mit Tischbuchung"), `Labels.notDealer`, `DealerChallenge.notDealerText` ("… Tisch … in der App mit derselben E-Mail-Adresse anmelden") und `DealerProfile.hubLoginHint` ("Das Konto der Homepage und das Konto der App sind getrennt", während das Portal einen gemeinsamen Zugang einführt, `DealerPortal.title`). `editNotDealer` hat keinen Link zu `/haendler`, wo man den Antrag stellt.
- Auswirkung: Händler ohne Freigabe landen in Sackgassen (siehe Nr. 14), weil der Text nicht auf den Antrag verweist; Missverständnis, dass die Buchung automatisch Händler macht.
- Verbesserung: Alle fünf Texte auf "Freigabe durch das Team" umstellen und Link "Händler werden beantragen" (`/haendler`) einbauen.
- Aufwand: S. Priorität: **A** (sonst Rückfragen am Messetag).

**5. Zwei "Mitbringen"-Systeme, die nichts voneinander wissen.**
- Beobachtung: (a) "Das bringe ich mit" je Messe (`dealer_event_offers`, Text und Tags, nur Händler; Anzeige im Reiter und in der Hallenplan-Leiste). (b) "Karte mitbringen": Inserat einem Termin zuordnen, für alle (`/termine/<id>/mitbringen`, `src/lib/actions/listings.ts:272-285`, max. 10 Termine; Anzeige im Abschnitt "Das bringt die Community mit" der Terminseite). (c) Kästchen "Auf einer Tracacon" bei Übergabe. Auf der Terminseite stehen die Händlerliste (`#haendler`) und die Mitbring-Liste (`#mitbringen`) direkt nacheinander; Händler-Inserate erscheinen nur in der zweiten, ohne Händlerzeichen, und die Händlerliste zeigt weder "Das bringe ich mit" noch die zugeordneten Inserate (`src/components/event-dealers.tsx`).
- Auswirkung: Ein Händler pflegt "Das bringe ich mit", glaubt, die Ware sei damit online, und bringt kein Inserat zum Termin; Besucher sehen "Händler" und "Mitbringer" getrennt und können Händlerware nicht vom privaten Tausch unterscheiden. Dreifache Pflege.
- Verbesserung: kurzfristig Text: im Formular "Das bringe ich mit" einen Satz "Einzelne Karten stellst du als Inserat ein und wählst 'Zum Event mitbringen'". Mittelfristig: Inserate, deren Besitzer Händler dieser Messe ist, im Abschnitt mit Händlerzeichen und Link zum Stand zeigen; Kästchen "Auf einer Tracacon" automatisch aus der Terminauswahl setzen.
- Aufwand: S (Text) / M bis L (Anzeige, braucht SQL). Priorität: **B** (Text), **C** (Rest).

**6. Händlerliste auf der Terminseite kommt nur aus Odoo, nicht aus der App.**
- Beobachtung: `EventDealers` bekommt `details.dealers` aus Odoo (`src/app/[locale]/termine/[id]/page.tsx:220-256`). Der Link auf der Karte geht zur externen Shop-Adresse (`d.link_url`). Es gibt keinen Link zum App-Profil und kein "N Inserate". Der Hallenplan im selben Seitenkopf hat dagegen die App-Daten mit "Zum Shop in der App".
- Auswirkung: Zwei Listen auf einer Seite mit unterschiedlichem Inhalt; wer einen Händler in der Liste antippt, kommt zu Instagram, nicht in die App.
- Verbesserung: Karten in `EventDealers` per Standnummer mit App-Konto verknüpfen (Daten stehen schon in `standInfos`) und einen Knopf "Inserate in der App" ergänzen.
- Aufwand: M. Priorität: **C**.

**7. "Meine Inserate" ist für Händler unbrauchbar und enthält Sammlungskarten.**
- Beobachtung: `my_listings` liefert alle Zeilen des Besitzers ohne Filter, auch Status "Sammlung", "erledigt", "entfernt" (SQL `20261124160000_phase2_marktplatz.sql:552-557`). Die Seite listet sie ohne Suche, Filter, Mengenangabe, Seitenaufteilung und Bearbeiten-Knopf (`src/app/[locale]/meine-inserate/page.tsx:40-89`); jede Zeile führt nur zur Detailseite. Die Überschrift "Meine Inserate" enthält damit auch Karten, die gar nicht inseriert sind.
- Auswirkung: Ein Händler mit 200 Karten findet nichts; Sammlungskarten und erledigte Ware vermischen sich mit der aktiven Ware; Mengen (Stück) fehlen, obwohl Etiketten und Verkauf davon leben.
- Verbesserung: Reiter oder Filter "Aktiv / Reserviert / Erledigt / Sammlung", Suchfeld, Menge je Zeile, Knopf "Bearbeiten". Für Händler zusätzlich Summe (Anzahl Stück, Gesamtpreis).
- Aufwand: M (ohne SQL: Filter im Server; mit Seiten und Suche besser eigener RPC). Priorität: **B** (Filter und Suchfeld), Rest **C**.

### Block II. Inserate als Händlerwerkzeug

**8. Grenze von 30 neuen Inseraten pro 24 Stunden.**
- Beobachtung: Trigger `listings_before_insert` zählt neue Nicht-Sammlungszeilen der letzten 24 Stunden und bricht bei 30 ab (SQL `20261124160000_phase2_marktplatz.sql:134`, in `20261127200000_sammlung.sql:46-51` erneut). Der Fehler wird als `rate_limited` mit dem Text "Zu viele Versuche. Bitte warte kurz …" angezeigt (`Errors.rate_limited`, `src/lib/db-errors.ts`). Erstellen geht nur einzeln im Formular, es gibt kein Duplizieren, keinen Mengen-Import, keine Liste.
- Auswirkung: Ein Händler mit mehr als 30 Positionen kann seinen Bestand für die Messe nicht an einem Tag einstellen. Der Text "warte kurz" ist falsch (es sind bis zu 24 Stunden) und lässt ihn wiederholen. Als Umgehung funktioniert vermutlich "Karten in die Sammlung scannen (500/Tag), dann 'Schnell markieren'" (`quick_mark`, SQL `20261128050000_schnell_markieren.sql`), ob das so gewollt ist, ist **unklar** und steht nirgends für Händler erklärt.
- Verbesserung: (1) Meldung eigens: "Heute sind 30 neue Inserate erreicht. Morgen geht es weiter. Tipp: Sammle Karten in der Sammlung und markiere sie als 'Verkauf'." (2) für freigegebene Händler höhere Grenze (z. B. 300) im Trigger, oder Händlerrolle ausnehmen. (3) langfristig Mehrfach-Erfassung (Scanner direkt in "Verkaufen").
- Aufwand: S (Meldung), M (Händlergrenze, SQL). Priorität: **A**, wenn die Etiketten am 3.1. für Händler eingeschaltet werden (siehe Nr. 11); sonst **B**.

**9. Scan-Guthaben reicht nicht für einen Händlerbestand.**
- Beobachtung: Scanner für alle Mitglieder; Händler zählen als Mitglied und zahlen Guthaben: 50 zum Start, 30 je Monat, 100 je Check-in (`supabase/migrations/20261211120000_scan_guthaben.sql:7-15`), Team/Admin ausgenommen (`src/lib/auth.ts:122-124`).
- Auswirkung: Wer Bestand per Scanner erfassen will, ist nach rund 50 Karten leer (Check-in fehlt vor der Messe noch). Mangel bei Händlern, die den Scanner gerade für schnelle Erfassung brauchen.
- Verbesserung: Händler (freigegeben) wie Team ohne Guthaben, oder einmalig 300 zum Start nach Freigabe.
- Aufwand: S bis M (SQL-Anpassung). Priorität: **C**; Entscheidung des Auftraggebers nötig (Kosten der KI-Lesung laut `docs/SCANNER.md`).

**10. Händler sind im Marktplatz von Privatleuten nicht zu unterscheiden.**
- Beobachtung siehe Teil 1, Punkt 4. Zusätzlich: Händlerprofil heißt "Händler" (Abzeichen), der Verkäufer-Kasten sagt nur "Anbieter" (`Listing.seller`).
- Auswirkung: Besucher wissen nicht, ob sie mit einem Händler (Stand 13, kommt zur Messe) oder privat tauschen. Ein Händler kann am Stand seine Inserate nicht per Marktplatz-Filter zeigen ("nur dieser Händler" geht nur über sein Profil).
- Verbesserung: kleines Zeichen "🏪 Händler · Stand 13" im Verkäufer-Kasten und auf der Karte; dazu Link "Alle Inserate von X". Marktplatz-Filter "Nur Händler" später.
- Aufwand: S (nur Detailseite: Abzeichenabfrage liegt in `profile_badges`), M (Karte/Filter, SQL). Priorität: **B** (Detailseite), **C** (Karte, Filter).

**11. Etiketten, Verkauf, Verkaufsliste: Schalter ist nur Oberfläche, Zustand am 3.1. offen.**
- Beobachtung: `canUseStandTools` prüft nur `STAND_WERKZEUGE_FUER_ALLE` und die echte Rolle (`src/lib/auth.ts:109-114`). Die Datenbank erlaubt Etiketten, Abbuchen und Verkaufsliste jedem freigegebenen Händler (`_labels_allowed`, SQL `20261215120000_haendler_etiketten.sql:48-60`). Wer die Adresse kennt, wird auf den drei Seiten **ohne Erklärung** auf `/profil` zurückgeleitet (`src/app/[locale]/haendler/etiketten/page.tsx:19`, ebenso `verkauf/page.tsx:59`, `verkaeufe/page.tsx:93`). Das Team sieht die Werkzeuge in der Händler-Ansicht, echte Händler nur den Satz "Bald verfügbar" (`Labels.toolsSoon`, `src/components/dealer-profile.tsx:131`), also testet das Team nicht, was Händler sehen. Der Schalter steht weder in `wrangler.jsonc` noch in der Doku mit Datum; der Zustand ist **unklar**.
- Auswirkung: Am Messetag fragen Händler nach den Etiketten; das Team kann nicht erkennen, ob sie an oder aus sind. Wenn man sie einschaltet, trifft man auf Nr. 8, Nr. 12 und Nr. 13 gleichzeitig.
- Verbesserung: Entscheidung bis spätestens 24.12.: an oder aus. Ist es aus: auf den drei Seiten eine Seite "Bald verfügbar" statt Weiterleitung, und in der Team-Ansicht "als Händler" die Werkzeuge ausblenden (Text-Hinweis "Ansicht Händler: Werkzeuge noch nicht freigegeben"). Ist es an: Probe mit echtem Etikettendrucker und Händlerkonto (Datenbank-Test existiert, Gerätetest nicht), Grenze Nr. 8 beheben, kurze Anleitung ("Etiketten → kleben → am Stand scannen") im Reiter.
- Aufwand: S (Schalter/Text), M (Test mit Drucker). Priorität: **A** (Entscheidung), Rest **B**.

**12. Etikett und Inserat laufen auseinander.**
- Beobachtung: Das Etikett druckt Titel und Preis als Momentaufnahme (`src/components/labels/label-sheet.tsx:119-124`), der QR führt zur Live-Seite. Mehrere Stück haben dieselbe Nummer. Es werden nur Status "aktiv/reserviert" angeboten (`my_label_items`). Ein Inserat im Status "Sammlung" (z. B. nach Erfassung per Scanner) hat kein Etikett. Verkauf setzt bei Menge 0 den Status "erledigt" (SQL `label_sell`), der Verkauf wird in der Verkaufsliste zusammengefasst; ändert der Händler den Preis nach dem Druck, steht auf dem Papier der alte, beim Abbuchen "Verkauft ohne Betrag" gilt der **neue** Listenpreis (`sale-form.tsx`: Betrag leer = aktueller Preis × Menge).
- Auswirkung: Preisabweichung zwischen Papier und Abbuchung; Händler wundert sich über Summen. Mengenänderung per Hand im Inserat (Bearbeiten) und per Abbuchen können sich überschneiden (kein Hinweis).
- Verbesserung: Hinweis im Etikettenfenster "Preis wird beim Druck eingefroren" und im Abbuchenfenster "Preis laut Inserat jetzt: X"; optional Preis zum Zeitpunkt des Etiketts speichern.
- Aufwand: S (Hinweise), M (Preis speichern, SQL). Priorität: **B** (Hinweise), **C** (Rest).

**13. Händlerbestand ist an den öffentlichen Marktplatz gekoppelt.**
- Beobachtung: Etiketten und Abbuchen gibt es nur für öffentlich sichtbare Inserate. Wer seinen Standbestand nicht öffentlich zeigen will (Preise, Menge), kann keine Etiketten nutzen. `HAENDLERKONZEPT.md` kündigt einen später separat verkaufbaren Händler-Shop an; das widerspricht der heutigen Kopplung.
- Auswirkung: Händler könnten Bestandsangaben (Preis je Stück, 999 Stück) öffentlich ungewollt zeigen; der Konflikt zwischen "privater Bestandsliste" und "öffentlichem Inserat" ist nicht gelöst.
- Verbesserung: Produktentscheidung: Soll "Standware" ein eigener Status sein (nur über QR sichtbar, nicht im Marktplatz)? Wenn ja: neuer Status oder Kennzeichen am Inserat (SQL). Bis dahin im Etikettenfenster Hinweis "Etiketten gibt es nur für Inserate, die auch im Marktplatz stehen".
- Aufwand: L (Entscheidung, SQL, UI). Priorität: **C** (Hinweis: **B**).

**14. Unterschiedliche Anzahl "N Inserate" je nach Ort.**
- Beobachtung: Profil und Händler-Tab zählen aktiv + reserviert (`SQL profile`: `listing_count`, `20261125130000_feed_beitraege.sql:700`), Händlerleiste im Hallenplan und 3D-Rundgang zählen nur aktiv (`event_stand_infos`/`event_stand_shops`: `status = 'active'`, `20261220120000_haendlerportal.sql:325-327, 353-354`).
- Auswirkung: Händler mit reservierten Stücken sieht im Plan "9 Inserate", im Profil "12". Wirkt wie ein Fehler.
- Verbesserung: einheitlich (aktiv + reserviert) oder im Profil auch nur "aktiv" zählen.
- Aufwand: S (SQL-Zeile, später), Priorität: **C**.

### Block III. Sackgassen und Fehlerquellen für Händler

**15. Einladung zu einer Messe ohne Hallenplan führt auf eine 404-Seite.**
- Beobachtung: Nach dem Einlösen leitet `redeemDealerInvite` immer auf `/termine/<id>/haendler-challenge` (`src/lib/actions/dealer-accounts.ts:195-197`), ebenso der Knopf "Zur Händler-Challenge" (`src/app/[locale]/haendler/einladung/[code]/page.tsx:341`). Diese Seite ruft `notFound()`, wenn die Messe keinen Hallenplan hat (`src/app/[locale]/termine/[id]/haendler-challenge/page.tsx:27`). Ein Einladungslink funktioniert für jeden Termin (`dealer_invite_create` prüft nur, ob der Termin existiert).
- Auswirkung: Händler zu einer anderen Messe sieht nach "Einladung annehmen" eine Fehlerseite und denkt, es habe nicht geklappt, obwohl er freigegeben ist.
- Verbesserung: Ziel nur dann die Challenge, wenn der Termin einen Hallenplan hat (`hasDasKHallPlan`), sonst `/profil` (Reiter "Shop") oder `/termine/<id>`. Dasselbe bei Knopf `toChallenge`.
- Aufwand: S. Priorität: **B** (A, falls vor 3.1. andere Messen mit Einladung freigegeben werden).

**16. Einladungsseite verliert das Ziel bei der Anmeldung.**
- Beobachtung: Nicht angemeldet → Knopf "Anmelden" führt auf `/anmelden`/`/registrieren` ohne Rücksprungziel; der Text sagt "Öffne danach diesen Link noch einmal" (`DealerAccounts.inviteLogin`, `src/app/[locale]/haendler/einladung/[code]/page.tsx:316-326`). Für Mitbringen und Messepass gibt es dafür Cookies (`bring-login.ts`).
- Auswirkung: Händler muss den Link in WhatsApp wiederfinden; wer ihn per Zwischenablage bereits verloren hat, braucht einen neuen Link. Zusätzlich: Wurde ein falsches Konto angemeldet (Familie, Firma), ist der Link "benutzt" (`inviteUsed`), Team muss neu ausstellen, und die Oberfläche kennt keine Rücknahme (`src/app/[locale]/team/haendler/page.tsx:152-168`: Einladungen werden nur aufgelistet).
- Verbesserung: Cookie/Rücksprung nach `weiter` wie bei Mitbringen; im Team-Bereich "Einladung zurückziehen" bzw. "Neuer Link".
- Aufwand: S bis M. Priorität: **B** (Rücksprung), **C** (Rücknahme).

**17. Challenge-Anmeldung ändern setzt eine Freigabe zurück, ohne dass es gesagt wird.**
- Beobachtung: Speichert ein Händler die Anmeldung erneut, setzt die Datenbank den Status auf "pending", löscht Prüfer und deaktiviert die Station (`dealer_challenge_apply`, SQL `20261213120000_haendlerkonten.sql:261-269`). Die Seite zeigt über dem Formular nur "Angaben ändern" (`DealerChallenge.changeTitle`), keine Warnung. Ob die Station nach neuer Freigabe denselben QR-Code behält, ist aus dem Code nicht sicher lesbar: **unklar**. Zusätzlich: "Teilnahme zurückziehen" löscht ohne Rückfrage Eintrag und beide Bilder (`src/app/[locale]/termine/[id]/haendler-challenge/page.tsx:54-58`).
- Auswirkung: Händler korrigiert am Messetag einen Tippfehler im Namen und verschwindet aus Hallenplan und Challenge, bis das Team wieder freigibt; ausgedruckter QR kann ungültig werden. Versehentliches Zurückziehen löscht das Bild.
- Verbesserung: Warntext "Nach dem Speichern prüft das Team erneut, bis dahin bist du nicht sichtbar." mit Bestätigung; für reine Namensänderung Status behalten (SQL). "Zurückziehen" mit Rückfrage.
- Aufwand: S (Text und Rückfrage), M (SQL-Anpassung). Priorität: **A** für den Warntext (sonst Zwischenfälle am Messetag), Rest **C**.

**18. Stand-Auswahl in der Challenge erlaubt jeden Stand; Prüfung bleibt beim Team.**
- Beobachtung: Ohne feste Zuordnung (Odoo-Kontakt) sieht der Händler alle 46 Stände zur Auswahl (`src/app/[locale]/termine/[id]/haendler-challenge/apply-form.tsx:187-206`). `stand_taken` meldet nur, wenn ein anderer Händler schon **freigegeben** ist. Zwei offene Anträge für denselben Stand oder ein Antrag auf einen von einem Odoo-Händler belegten Stand, der die Challenge nicht nutzt, werden nicht erkannt. Von den 46 Planeinträgen haben 5 keinen Odoo-Kontakt (Reiskanzler, CardToon, Strongvision, TRACACON, Pascal Be.; `src/lib/event-floor-plan.ts`, `FLOOR_DEALERS`), diese Händler bekommen ihren Stand im Profil erst über die Challenge (`dealerStand`, `src/components/dealer-profile.tsx:15-20`).
- Auswirkung: Händler ohne Odoo-Zuordnung oder mit Einladung wählen irrtümlich einen falschen Stand; im Profil steht "Stand" nur nach Challenge-Freigabe; ein Fehler fällt dem Team erst bei der Prüfung auf.
- Verbesserung: Im Team-Bereich neben jedem Antrag anzeigen, ob der Stand schon einem Odoo-Händler gehört (Daten sind in `FLOOR_DEALERS`/`dealer_bookings` vorhanden); beim Händler eine Meldung, falls der gewählte Stand einem anderen Betrieb laut Plan gehört. Für die fünf Stände ohne Kontakt: vorab im Team prüfen.
- Aufwand: M. Priorität: **B**.

**19. Pflichtfelder und Rechnungsdaten im öffentlichen Gestalten-Formular.**
- Beobachtung: Beim Speichern sind Logo, Beschreibung und sechs Rechnungsfelder (Firma/Name, Straße, PLZ, Ort, Land, Telefon) Pflicht (`src/lib/actions/dealer-profile.ts:263-266`, `shop_bill_missing`). Die Rechnungsangaben stehen im selben Formular wie die öffentlichen Angaben, mit kleinem Hinweis. Logo wird schon beim Wählen in den Speicher hochgeladen; bricht der Händler ab, bleibt die Datei liegen (Aufräumen nur beim Speichern, Zeile 299-302).
- Auswirkung: Wer nur das Logo tauschen will, muss Telefon und Anschrift eingeben; Händler mit Portalverbindung bekommen die Rechnung aus Odoo, sehen das Formular nicht. Verwechslungsrisiko öffentlich/privat. Verwaiste Logos (klein).
- Verbesserung: Rechnungsangaben als eigener, eingeklappter Abschnitt "Nur für das Tracacon-Team" mit eigenem Speichern; Pflicht nur dort. Logo-Pflicht bleibt. Verwaiste Logos ignorieren oder per Aufräumlauf entfernen.
- Aufwand: M. Priorität: **C**.

**20. Bei aktivem Portal fehlen Eingabestellen für Beschreibung, Ort und Shop-Adresse.**
- Beobachtung: Ist ein Händler mit Odoo verbunden, zeigt `/haendler/profil` nur noch eine Leseseite (`src/app/[locale]/haendler/profil/page.tsx:191-211`), `saveDealerProfile` weigert sich (`src/lib/actions/dealer-profile.ts:254-256`). Die Datenbank liest für verbundene Händler aber weiterhin `about`, `city`, `shop_address` aus der App-Tabelle (`event_stand_infos` in `20261220120000_haendlerportal.sql:361-364`) und der Reiter zeigt `shop.about` (`dealer-profile.tsx:112`), die Texte sagen "Zusatztexte und Angebote bleiben in der App" (SQL-Kommentar). Es gibt also keine Stelle, an der ein verbundener Händler Beschreibung, Ort und Adresse pflegen kann. Auch der Knopf heißt weiter "Shop bearbeiten" und öffnet eine Seite mit dem Titel "Mein Händlerbereich".
- Auswirkung: Nach Einschalten des Portals sind die Angaben nicht mehr änderbar; der Knopf enttäuscht. Ob das Portal am 3.1. aktiv ist, ist **unklar** (Schalter im Cloudflare-Dashboard).
- Verbesserung: Kleines Formular für `about`, Ort, Adresse und Link auch im Portalmodus, mit eigener Speicherfunktion; Knopf in diesem Modus "Händlerbereich" nennen.
- Aufwand: M (SQL-Funktion + UI). Priorität: **A**, falls Portal vor dem 3.1. aktiv wird, sonst **C**.

**21. Profil mit Sichtbarkeit "nur Follower" macht den Händler unsichtbar.**
- Beobachtung: `event_stand_shops`, `event_stand_infos` und `profile_dealer_overview` filtern mit `can_view_profile` (SQL `20261220120000_haendlerportal.sql:330-333, 380-382, 429+`). Bei privatem Profil fehlt der Händler in Händlerleiste und Rundgang, ohne dass er einen Hinweis bekommt. In `src/app/[locale]/haendler/*` kommt "Sichtbarkeit" nirgends vor.
- Auswirkung: Händler, die privat eingestellt haben, bekommen im Hallenplan "Dieser Händler hat noch nichts über sich eingetragen" und merken nicht, warum.
- Verbesserung: Im Händlerprofil einen gelben Hinweis, wenn Profil privat ist ("Besucher sehen dein Händlerprofil nicht. Einstellungen → Privatsphäre"). Besser: Freigegebene Händler immer öffentlich für die Händler-Angaben.
- Aufwand: S (Hinweis). Priorität: **A** (Hinweis, 2 Stunden; sonst unsichtbare Händler am 3.1.).

**22. Rollenwahl "Händler" und Antrag sind zwei getrennte Schritte; Team sieht beides getrennt.**
- Beobachtung: Rolle "Händler" speichert nur einen Wunsch (`saveRole`, `src/lib/actions/roles.ts:14-26`); Rechte kommen erst über den Antrag auf `/haendler`. Das Team bearbeitet Wünsche unter `/team/rollen` (Knopf "Bestätigen" bewirkt für Händler nichts, `TeamRoles.dealerNote`) und Anträge unter `/team/haendler`.
- Auswirkung: Händler wählt die Rolle, wartet auf Bestätigung ("Deine Anfrage als Händler wartet …", `RoleChoice.pending`), reicht aber nie den Antrag ein. Team bestätigt den Wunsch ohne Wirkung. Zwei Stellen für dieselbe Sache.
- Verbesserung: Bei Wunsch "Händler" im Team-Bereich auf `/team/haendler` verweisen (tut es schon) und den Knopf "Bestätigen" dort ausblenden; in der Rollenwahl nach dem Speichern auf `/haendler` leiten (tut es) und im Reiter "Rolle" Status anzeigen "Antrag gestellt: ja/nein".
- Aufwand: S. Priorität: **C**.

**23. Zugang zum Händlerbereich nur über Umwege; Hub schickt Team in der Händler-Ansicht immer weg.**
- Beobachtung: Im Hub `/haendler` gilt: verbundener Händler → `/haendler/profil`; Händler mit Messe → `/profil` (Zeile 41); Team in der Händler-Ansicht hat Beispiel-Messen (`src/lib/dealer-demo.ts:45-49`) und wird deshalb immer nach `/profil` geleitet, kann das Antragsformular also nicht testen. Händler ohne Freigabe landen nach der Rollenwahl im Hub, sehen dort aber im Portalmodus nur die Ausnahme-Box ("Meine Buchung fehlt oder ist falsch") als eingeklapptes Element (`src/app/[locale]/haendler/page.tsx:88-93`).
- Auswirkung: Händler ohne automatische Freigabe finden den Antrag nicht. Das Team kann den Weg nicht vor der Messe durchspielen (nur mit Testkonto als Besucher).
- Verbesserung: Im Portalmodus das Ausnahme-Formular nicht einklappen, wenn kein Treffer; für Team eine Testansicht "Als Besucher" (gibt es: `besucher`-Ansicht, sie zeigt `/haendler` aber ebenfalls nur wenn kein Beispiel greift: **unklar**).
- Aufwand: S. Priorität: **B**.

**24. Stand und Tischzahl zeigen sich nur für die Hallenplan-Messe.**
- Beobachtung: `dealerStand` liefert nur etwas für Termine mit Hallenplan (`hasDasKHallPlan`); alle anderen Messen zeigen weder Stand, Challenge noch Rundgang; das Profil zeigt dort nur "Zum Event". Standdaten stehen fest im Code (`src/lib/event-floor-plan.ts`).
- Auswirkung: Für weitere Messen gibt es keinen Standweg; jede neue Messe braucht Programmieraufwand (kein Händler-/Planeditor).
- Verbesserung: Nur dokumentieren; eine datenbasierte Standtabelle wäre ein eigenes Projekt (L).
- Aufwand: L. Priorität: **C**.

### Block IV. Ansicht wechseln, Anmeldung, Sonstiges

**25. Team-Ansicht "Händler" zeigt, was echte Händler nicht sehen.**
- Beobachtung: In der Händler-Ansicht erscheinen die Stand-Werkzeuge (echte Rolle zählt), Beispiel-Messen und ein Beispielstand (Odoo-Kontakt 260) auch bei Messen, an denen das Team keinen Tisch hat (`src/lib/dealer-demo.ts`). Speichern schreibt echte Datensätze unter dem Konto des Teammitglieds (nur für das Konto sichtbar).
- Auswirkung: Abnahmen in dieser Ansicht sind irreführend (Etiketten da, bei Händlern "Bald verfügbar"). Zwei Teammitglieder können nicht gleichzeitig mit demselben Konto prüfen.
- Verbesserung: Neben "Händler" eine Option "Händler (wie echt)", die `STAND_WERKZEUGE_FUER_ALLE` simuliert, oder die Werkzeuge in der Händler-Ansicht nach Schalter statt nach Rolle zeigen. Mindestens im Banner: "Stand-Werkzeuge sind für echte Händler noch aus."
- Aufwand: S. Priorität: **B**.

**26. Mehrere Messen, ein Profil: Logo und Shop-Name gelten für alle.**
- Beobachtung: `dealer_profiles` hat eine Zeile je Konto; "Das bringe ich mit" ist je Messe; im Portalmodus kommt der öffentliche Name je Messe aus Odoo (kann je Messe verschieden sein; `profile_dealer_shop` nimmt die erste Messe, SQL `20261220120000_haendlerportal.sql:447-451`).
- Auswirkung: Bei zwei Messen mit anderen Namen/Logos zeigt das Profil die Angaben der ersten. Bei fehlender Einwilligung (`shop` null) verschwindet das öffentliche Profil ganz (`return null`). Wirkung auf Besucher: Händlerseite wirkt leer ("Privat", `DealerPortal.private`).
- Verbesserung: Bei fehlender Einwilligung wenigstens App-Angaben zeigen; Verhalten im Händlerbereich erklären.
- Aufwand: M (SQL). Priorität: **C**.

**27. Zeitfenster der Händlerrechte im Portalmodus sind eng, mit stillen Folgen.**
- Beobachtung: Rechte verfallen, wenn der Odoo-Abgleich älter als 24 Stunden ist oder die Messe vorbei (`_dealer_portal_candidates`, SQL `20261220120000_haendlerportal.sql:32-41`); Händler sehen die Folgen als "Abgleich nicht erreichbar" (`DealerPortal.offline`). Der Abgleich läuft nur beim Aufruf bestimmter Seiten (nach 15 Minuten) oder durch Teamklick (`docs/HAENDLERKONZEPT.md`).
- Auswirkung: Fällt der Odoo-Abgleich über das Wochenende aus (Messe 3.1. ist ein Sonntag), verlieren automatisch freigegebene Händler am Messetag Profil/Stand/Challenge; manuelle Freigaben bleiben. Der Hinweis erscheint bei den Händlern, nicht beim Team.
- Verbesserung: Vor dem 3.1. für alle Händler zusätzlich eine manuelle Freigabe setzen (Team → Händlerkonten) oder Abgleichintervall prüfen; im Team-Bereich Warnung bei Abgleichalter über 12 Stunden.
- Aufwand: S (Betriebsregel), M (Warnung). Priorität: **A** (Betriebsregel für den Messetag).

**28. Kasse: Händler haben keine, Begriff ist doppelt belegt.**
- Beobachtung: "Tageskasse" ist die Eintrittskasse des Teams (`docs/KASSE.md`, im Hallenplan ein Marker "Tageskasse"). Die Verkaufsliste des Händlers wehrt sich ausdrücklich: "keine Kasse" (`Labels.disclaimer`). Ein Händler-Zahlungsweg oder Belegfunktion existiert nicht.
- Auswirkung: Händler erwarten evtl. "Kasse" für Stand-Verkäufe; Team hat keine Antwort außer "Verkaufsliste (nur zur Übersicht)".
- Verbesserung: In Händlertexten nie "Kasse" für Verkaufsliste; bei Nachfrage klare Aussage "Die App ersetzt keine Kasse". Keine Entwicklung nötig.
- Aufwand: S. Priorität: **C**.

**29. Nachrichten haben keinen Händlerbezug.**
- Beobachtung: Chat startet nur im Inserat oder im Profil (`src/lib/actions/chat.ts`); keine Messe-/Standanfrage, keine Händler-Rundnachricht des Teams in der App (Rundmail/Vorlage per `bulk-outreach.tsx`), E-Mail bei neuen Nachrichten fehlt (`docs/UEBERGABE.md`, 7).
- Auswirkung: Händler, die die App nicht öffnen, verpassen Kaufanfragen am Messetag; es gibt keinen Weg, dem Team aus dem Händlerbereich zu schreiben (nur Kummerkasten, `Nav.feedback`).
- Verbesserung: Push-Einrichtung vor der Messe prüfen; im Händlerbereich Link "Fragen ans Team" (Kummerkasten) setzen.
- Aufwand: S. Priorität: **B**.

**30. Navigation: "Zurück" und Rücksprung nach Händler-Aktionen uneinheitlich.**
- Beobachtung: Formular `DealerShopForm` hat "Zurück zum Profil" (`/profil`) und dort Reiter "Shop" ist nicht vorgewählt; Händler mit Portal haben auf `/haendler/profil` einen Link nach `/profil` (`Zurück zum Profil`). Die Stand-Werkzeuge verlinken ebenfalls auf `/profil` ohne den Reiter.
- Auswirkung: Nach dem Speichern landet der Händler auf dem Beiträge-Reiter (bei Händlerprofil: auf "Shop", Standard für Händler laut `parseProfileTab`; also in Ordnung, nur für Team ohne Händlerabzeichen nicht). Gering.
- Verbesserung: `/profil?tab=haendler` ausdrücklich verlinken.
- Aufwand: S. Priorität: **C**.

---

## Teil 3: Was nach meiner Einschätzung vor dem 3.1. sicher gemacht werden sollte (Reihenfolge)

1. **Entscheidung und Betriebsregel**: Stand-Werkzeuge an/aus (Nr. 11), Portal an/aus (Nr. 20, 27), alle erwarteten Händler vorher manuell freigeben (Nr. 27).
2. **Kleine Textfixes (alle Händlerwege)**: Nr. 4 (Tischbuchung → Freigabe), Nr. 3, Nr. 1 (Wortliste), Nr. 17 (Warnhinweis), Nr. 21 (Hinweis privat), Nr. 8 (Meldung Limit).
3. **Fehlerwege schließen**: Nr. 15 (Einladung → 404), Nr. 16 (Rücksprung), Nr. 23 (Antrag finden).
4. **Händler-Auffindbarkeit**: Nr. 10 (Händlerzeichen im Inserat), Nr. 2 (Menü), Nr. 7 (Meine Inserate filtern).
5. **Nach der Messe**: Nr. 5, 6, 9, 12, 13, 14, 19, 22, 24, 26 (gebündelt als "Händler-Shop 2.0" mit Produktentscheidung).

## Teil 4: Offene Fragen an den Auftraggeber

- Sollen Etiketten/Verkauf am 3.1. für Händler an sein (Nr. 11)? Wenn ja: Wer prüft vorher mit echtem Drucker?
- Ist `TRACACON_DEALER_PORTAL` produktiv schon `active` (Nr. 20, 27)? Im Repo nicht erkennbar.
- Soll "Standware" öffentlich im Marktplatz stehen oder getrennt bleiben (Nr. 13)? Kommt ein bezahlter Händler-Shop (Konzept sagt ja, Code dafür fehlt)?
- Dürfen freigegebene Händler mehr als 30 Inserate pro Tag einstellen (Nr. 8) und kostenlos scannen (Nr. 9)?
- Begriffe: "Inserat" für Ware, "Händlerprofil" für Schaufenster, "Art" statt "Angebot" – einverstanden (Nr. 1)?

## Teil 5: Bezug zur Arbeit von "antigravity"

- **Gelesen**: 20 gemergte Pull Requests aus Zweigen `antigravity/…` (#229 bis #275): Rundgang-Bedienung, Sammlungswert (Pakete A bis C), Binder-Menü, Karte bearbeiten (#248, #250, #253, #255, #272), CardCodeFields (#260, #270). Der Remote-Zweig selbst existiert nicht mehr (`git branch -r` zeigt nur `origin/main`). Im Code/Doku keine Marker "antigravity" und keine offenen Issue-Hinweise; offene Punkte nur in `docs/SAMMLUNGSWERT.md` (Betriebsablauf der SQL-Dateien) und in `docs/SCANNER.md`.
- **Anschluss für diese Prüfung** (darauf kann aufgebaut werden):
  - "Karte bearbeiten" ist der Bearbeitungsweg für Händler-Inserate (Seite `/marktplatz/<id>/bearbeiten`, Titel "Karte bearbeiten" bei Sammlungskarten, "Inserat bearbeiten" sonst, `src/app/[locale]/marktplatz/[id]/bearbeiten/page.tsx:66`). Auch hier kommt "Karte" vs. "Inserat" je nach Status vor. Das passt zu Nr. 1 (Wortliste) und Nr. 7 (Meine Inserate zeigt Sammlung und Inserat gemischt).
  - Der private "Eigene Kartenwert" im Inserat-Formular (`Listing.estimatedValue`) ist ein weiterer Preisbegriff neben Verkaufspreis, Etikettenpreis und Cardmarket-Richtwert. Händler können die vier leicht verwechseln. Hinweis im Formular/Etikettenfenster sinnvoll (Nr. 12). Ob Standware, die per Etikett abgebucht wird (Status "erledigt"), im Sammlungswert-Verlauf weiter zählt, ist aus dem Code **unklar**.
  - #272 sichert, dass Mengen-/Preis-/Variantenänderungen die Kartenzuordnung nicht überschreiben. Das ist für Händler wichtig, weil Menge am Stand oft von Hand angepasst wird; die Abbuchung per Etikett (`label_sell`) ändert die Menge dagegen direkt in der Datenbank ohne diese Prüfung (Nr. 12: Überschneidung von Handänderung und Abbuchen).
  - Der Kontextwechsel Sammlung ↔ Inserat per "Schnell markieren" (vorhanden vor Antigravity, SQL `20261128050000`) ist der Weg, um das Tageslimit 30 zu umgehen (Nr. 8) und wird durch das neue Binder-Kartenmenü (#249/#252) bequemer erreichbar; Händlerhinweis fehlt.
  - Keine Antigravity-Änderung berührt Händlerkonten, Freigabe, Etiketten, Challenge oder Hallenplan; die Rundgang-PRs betreffen Bewegung und Kamera, nicht Händlerstände.


---

## Ergänzung 17.12. durch Antigravity (Befunde 31 bis 40)

Antigravity hat diese Prüfung gegen den neueren Stand von `main` abgeglichen. Alle Details, Dateistellen und Korrekturen: Zweig `antigravity/pruefung-anleitung-277`, Datei `docs/anleitung/pruefung-antigravity.md` ([Link](https://github.com/Tracacon/Claude/blob/antigravity/pruefung-anleitung-277/docs/anleitung/pruefung-antigravity.md)).

- **31 (A):** Nach dem Scan eines Challenge-QR zeigt `/stationen/<code>` die **interne** Standnummer (aus `event_stations.name`). Fix in der Oberfläche ohne SQL möglich.
- **32 (A):** Zwei Stellen heißen „Meine Inserate“ und zeigen Verschiedenes (`/profil?tab=inserate` gegenüber `/meine-inserate`).
- **33 (A):** „Profil bearbeiten“ (Mitgliedsprofil) und „Shop bearbeiten“ (Händlerprofil) liegen direkt untereinander und speichern getrennt. Händler pflegen oft nur das obere, der Hallenplan bleibt leer.
- **34 (A/B):** Preis bei Menge über 1: Etiketten rechnen pro Stück, Sammlungswert zählt den Preis als Gesamtpreis.
- **35 (A):** Wer schon für eine Messe freigegeben ist, kommt auf `/haendler` nicht mehr zum Antrag für die nächste Messe.
- **36 (B):** Hallenplan führt bei 0 Inseraten auf eine leere Inserate-Seite (3D-Rundgang macht es richtig).
- **37 (B):** Reiter „Inserate“ ohne Einträge: Sackgasse, kein „+ Neues Inserat“.
- **38 (B):** Das Odoo-Logo wird nicht vorbelegt, obwohl das Logo Pflicht ist.
- **39 (B):** „Registrieren“ auf `/haendler` verliert den Rücksprung.
- **40 (B/C):** Geteilte Hallenplan-Links enthalten die interne Standnummer.

**Korrekturen am Entwurf (verifiziert):** Scan-Guthaben pro Event-Check-in ist jetzt 25 (nicht 100), dazu 25 Extra-Scans bei vollständiger Händler-Challenge. Der Plan hat 45 Einträge (nicht 46). Die „260“ ist eine Odoo-Kontakt-ID, keine Standnummer. Bei Änderung der Challenge-Anmeldung bleibt der QR-Code gleich, nur „Zurückziehen“ erzeugt einen neuen. Verkaufte Ware (Status „erledigt“) zählt nicht mehr im aktuellen Sammlungswert.

**Wortliste, korrigiert:** „Art“ ist im Marktplatz schon für Einzelkarte, Slab, Sealed usw. vergeben. Darum nicht „Angebot“ in „Art“ umbenennen, sondern: Händlerprofil (Schaufenster), Inserat (Ware), Sortiment (Spiele und Warenarten), Kategorie oder Art (Einzelkarte/Slab/Sealed), Verkauf/Tausch/Verschenken bleibt als eigenes Feld, „Shop“ nur noch für den externen Online-Shop.
