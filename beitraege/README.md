# Beiträge des Kontos „tracacon.de“

Jeder Ordner ist ein Beitrag im Feed der Tracacon App: `text.md` (Beschreibung) und 1 bis 10 Bilder (`1.jpg`, `2.jpg` …).
Veröffentlicht wird über den GitHub-Ablauf **Beitrag** (`.github/workflows/beitrag.yml`, Skript `scripts/beitrag/index.ts`):
erst `auftrag=probe`, dann `auftrag=beitrag`, jeweils mit `ordner=beitraege/<name>`. Derselbe Text wird nie doppelt gepostet.
