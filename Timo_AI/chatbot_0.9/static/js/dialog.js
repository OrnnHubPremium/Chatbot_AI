/* Bestätigungs-Fenster in der Bildschirmmitte.
   Benutzung:  const ja = await bestaetige({ titel, text, okText, gefahr });
   -> true bei "Löschen", false bei "Abbrechen", Escape oder Klick daneben */

const fenster = document.getElementById("bestaetigung");
const titelEl = document.getElementById("bestaetigung-titel");
const textEl = document.getElementById("bestaetigung-text");
const okKnopf = document.getElementById("bestaetigung-ok");
const abbrechenKnopf = document.getElementById("bestaetigung-abbrechen");
let antwortFn = null;   // löst das Promise auf

export function bestaetige({ titel, text, okText = "Löschen", gefahr = true }) {
  antwortFn?.(false);   // falls noch ein Fenster offen ist: als "Abbrechen" werten
  titelEl.textContent = titel;
  textEl.textContent = text;
  okKnopf.textContent = okText;
  okKnopf.classList.toggle("gefahr", gefahr);   // rot nur bei Löschen o. ä.
  return new Promise(aufloesen => {
    antwortFn = aufloesen;
    fenster.showModal();
    abbrechenKnopf.focus();   // sicherer Standard: Enter bricht ab
  });
}

function schliesse(ergebnis) {
  if (!antwortFn) return;
  const fn = antwortFn;
  antwortFn = null;
  fenster.close();
  fn(ergebnis);
}

okKnopf.addEventListener("click", () => schliesse(true));
abbrechenKnopf.addEventListener("click", () => schliesse(false));

// Escape: der Browser schließt <dialog> von selbst – wir werten es als "Abbrechen"
fenster.addEventListener("cancel", e => { e.preventDefault(); schliesse(false); });

// Escape soll nur das Fenster schließen, nicht zusätzlich die Seitenleiste
fenster.addEventListener("keydown", e => { if (e.key === "Escape") e.stopPropagation(); });

fenster.addEventListener("click", e => {
  // Klick auf den abgedunkelten Hintergrund bricht ab (auch der Innenrand gehört zum <dialog>)
  const r = fenster.getBoundingClientRect();
  const ausserhalb = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  if (e.target === fenster && ausserhalb) schliesse(false);
  e.stopPropagation();   // Klicks im Fenster sollen die Seitenleiste nicht schließen
});
