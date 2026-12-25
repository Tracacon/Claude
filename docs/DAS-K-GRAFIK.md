# DAS K – visueller Feinschliff
Daniel möchte nach TRACACON WORLD die bestehende DAS-K-Map hochwertiger haben, insbesondere Trade Area und Restaurant.

**Umfang:** vorhandene Grundrisse, Stände, Türen, Wege, Kollisionsgrenzen, Kamerasteuerung, Charaktere, Mehrspieler und Händler-Challenge unverändert. Kein SQL, keine neuen öffentlichen Räume. Die Detaillierung folgt den bereits ausgewerteten Restaurantaufnahmen (17.12., #309). Beschilderung, Kartenmuster, Geschirr und Hintergrundgrün sind dekorative Event-/Spielobjekte, keine Aussage über reale Catering-Menüs, Warenbestände oder neue Gebäude.

- Trade Area: standortbezogene TRACACON-Wegweiser, Tischoberflächen, Spielmatten mit generischen Karten/Binder-Details, geschwungene Stühle, Verfeinerung von Licht und Boden.
- Restaurant: abgerundete Holzoberflächen und gepolsterte Möbel, geschlossene Banquetten, Tischdeko, detaillierter Tresen mit Fugen und Lichtleiste, Kaffeemaschine, Gruppen von Tassen/Gläsern und gläserne Vitrine; vollere Pflanzen, sichtbare Deckenleuchten und Pendelleuchten.
- Chill Area: bestehende Sitzbank und Sitzsack mit weicheren Silhouetten, zusätzliche neutrale Hintergrundfläche gegen einen abgeschnittenen Horizont.
- Papierübersicht: gleiche Branding-Akzente und Tischdetails, ohne Grundriss zu ändern.
- Die bestehenden Hallen-/Avatar-Shader bleiben auf ihrem alten Materialpfad; Hospitality-Oberflächen haben einen eigenen Materialpfad, Beschriftungen eine kleine statische Atlastextur. Auf „Flüssig“ weniger aufwendige Oberflächeneffekte. Hospitality-Mobiliar wird außerhalb großzügiger Sichtdistanz nicht gezeichnet. Statische Geometrie bleibt unter 8 MB (WebGL-Test).
- Tests: `npm run check`, zusätzlicher lokaler WebGL-Browsertest `tests/walkthrough/restaurant_visual.py` (Desktop und schmale Handy-Viewport-Nachbildung, echter Startbildschirm, Kamera, acht Blickpunkte je Größe, Wege Trade/Restaurant/Chill, GL-Fehler, Geometriebudget). Keine echte Raumverbindung. Physische iOS-/Android-GPU und tatsächliche FPS sind noch vor Ort zu testen.

Der aktuelle private Filderhalle-Entwurf wird nicht geändert.
