/* Einstellungen: ein Fenster unter dem Kopf mit allen Schaltern und Auswahlfeldern
   (Wikipedia, Spiel-Modus, Spiel, Design, Farbe, Seitenbild).
   Die Felder selbst werden in main.js, spielmodus.js usw. verdrahtet – dieses Modul
   öffnet und schließt nur das Fenster. */

import { setzeProfilFenster } from "./profil.js";

const knopf = document.getElementById("einstellungen-knopf");
const fenster = document.getElementById("einstellungen-fenster");

const istOffen = () => !fenster.hidden;

export function setzeEinstellungen(offen) {
  if (offen) setzeProfilFenster(false);
  fenster.hidden = !offen;
  knopf.setAttribute("aria-expanded", String(offen));
}

export function initEinstellungen() {
  knopf.addEventListener("click", () => setzeEinstellungen(!istOffen()));

  // Klick daneben schließt (Klicks im Fenster und auf den Knopf nicht)
  document.addEventListener("click", e => {
    const pfad = e.composedPath();
    if (istOffen() && !pfad.includes(fenster) && !pfad.includes(knopf)) setzeEinstellungen(false);
  });

  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && istOffen()) { setzeEinstellungen(false); knopf.focus(); }
  });
}
