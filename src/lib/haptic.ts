/**
 * Kurzes „Klicken“ zum Fühlen (wie bei Instagram beim Wechseln zwischen Bereichen).
 * Android: Vibration von 8 Millisekunden. iPhone: Safari kennt keine Vibration, aber ab iOS 18
 * erzeugt das Umschalten eines Schalters ein feines Klicken – den nutzen wir unsichtbar.
 * Muss direkt aus einer Berührung heraus aufgerufen werden.
 */
export function tick() {
  try {
    if (typeof navigator !== "undefined" && "vibrate" in navigator && navigator.vibrate(8)) return;
  } catch {
    // weiter mit dem iPhone-Weg
  }
  flipSwitch();
}

/** Spürbare Vibration (Millisekunden oder Muster). iPhone: nur das feine Klicken, und auch das nicht auf jedem Gerät */
export function buzz(pattern: number | number[]) {
  try {
    if ("vibrate" in navigator && navigator.vibrate(pattern)) return;
  } catch {
    // weiter mit dem iPhone-Weg
  }
  flipSwitch();
}

function flipSwitch() {
  try {
    const label = document.createElement("label");
    label.ariaHidden = "true";
    label.style.cssText = "position:fixed;left:-100px;top:0;width:1px;height:1px;opacity:0;pointer-events:none";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("switch", "");
    input.tabIndex = -1;
    label.appendChild(input);
    document.body.appendChild(label);
    label.click();
    label.remove();
  } catch {
    // kein Klicken möglich
  }
}
