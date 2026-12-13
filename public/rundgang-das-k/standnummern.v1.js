// Fortlaufende Standnummern des Hallenplans (Weg vom Eingang durch die Halle).
// Intern bleibt jeder Stand unter seiner Buchungsnummer; auf Schildern, Karte und Infofenstern erscheint label(nr).
// Dieselbe Reihenfolge wie FLOOR_DEALERS in src/lib/event-floor-plan.ts, ein Test vergleicht beide.
(function (root) {
  const ORDER = [33,19,35,34,2,7,18,31,9,40,6,17,4,5,3,24,10,37,21,27,12,8,11,14,13,29,25,30,36,15,16,23,26,28,39,32,38,41,20,22,44,42,43];
  const labels = new Map(ORDER.map((nr, i) => [nr, i + 1]));
  root.StandNr = { order: ORDER, label: nr => labels.get(nr) ?? nr };
})(globalThis);
