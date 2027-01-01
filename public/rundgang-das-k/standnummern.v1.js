// Fortlaufende Standnummern des Hallenplans (Weg vom Eingang durch die Halle).
// Intern bleibt jeder Stand unter seiner Buchungsnummer; auf Schildern, Karte und Infofenstern erscheint label(nr).
// Dieselbe Reihenfolge wie FLOOR_DEALERS in src/lib/event-floor-plan.ts, ein Test vergleicht beide.
(function (root) {
  const ORDER = [33,7,18,11,19,34,31,2,9,40,35,47,6,4,17,43,5,3,37,10,24,21,27,12,8,36,30,42,25,14,29,13,45,44,15,16,23,26,28,32,38,39,41,20,22,46];
  const labels = new Map(ORDER.map((nr, i) => [nr, i + 1]));
  root.StandNr = { order: ORDER, label: nr => labels.get(nr) ?? nr };
})(globalThis);
