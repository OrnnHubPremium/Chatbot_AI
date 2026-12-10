/* Design-Dropdown: füllt die Auswahl, lädt die CSS-Datei des gewählten
   Designs und merkt sich die Wahl. */

import { THEMEN, STANDARD } from "./themes.js";

const wurzel = document.documentElement;
let zaehler = 0; // verwirft späte Ladevorgänge, falls schnell hintereinander gewechselt wird

function finde(id) {
  return THEMEN.find(t => t.id === id);
}

export function aktuellePalette() {
  const th = finde(wurzel.dataset.theme) || finde(STANDARD);
  const dunkel = window.matchMedia("(prefers-color-scheme: dark)").matches;
  let p = dunkel && th.paletteDunkel ? { ...th.palette, ...th.paletteDunkel } : th.palette;

  // Standard-Design: Spiel-Farben folgen der gewählten Farbe
  if (th.id === STANDARD) {
    const cs = getComputedStyle(wurzel);
    const v = n => cs.getPropertyValue(n).trim();
    const a = v("--accent");
    if (a) p = { ...p, pipe: a, groundTop: a, pipeEdge: "rgba(0,0,0,0.3)",
                 sky: [v("--accent-soft"), v("--surface")], ground: v("--line") };
  }
  return p;
}

function speichere(id) {
  try { localStorage.setItem("theme", id); } catch (e) {}
}

export function wechsle(id, select = document.getElementById("design")) {
  const meine = ++zaehler;
  const alt = document.getElementById("theme-css");
  const neu = document.createElement("link");
  neu.rel = "stylesheet";
  neu.href = "themes/" + id + ".css";

  // Erst wenn die neue CSS-Datei da ist, tauschen – so gibt es kein Flackern.
  neu.onload = () => {
    if (meine !== zaehler) { neu.remove(); return; }
    wurzel.dataset.theme = id;
    document.dispatchEvent(new CustomEvent("design-geaendert", { detail: id }));
    if (alt) alt.remove();
    neu.id = "theme-css";
    select.value = id;
    speichere(id);
  };
  neu.onerror = () => {
    neu.remove();
    if (meine === zaehler) select.value = wurzel.dataset.theme;
  };
  document.head.appendChild(neu);
}

export function initThemeSwitcher(select) {
  for (const t of THEMEN) {
    const o = document.createElement("option");
    o.value = t.id;
    o.textContent = t.name;
    select.appendChild(o);
  }

  const aktuell = wurzel.dataset.theme;
  if (finde(aktuell)) select.value = aktuell;
  else wechsle(STANDARD, select); // gespeichertes Design gibt es nicht mehr

  select.addEventListener("change", () => wechsle(select.value, select));
}
