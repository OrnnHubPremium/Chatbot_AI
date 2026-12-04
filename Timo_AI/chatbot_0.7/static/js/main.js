/* Einstiegspunkt: verdrahtet die Module. */

import { initChat } from "./chat.js";
import { initSpielModus } from "./spielmodus.js";
import { initThemeSwitcher } from "./theme-switcher.js";
import { initAuswahl } from "./auswahl.js";
import { FARBEN, BILDER } from "./themes.js";
import { SPIELE } from "./spiele.js";

initChat();
initSpielModus(document.getElementById("spielmodus"));
initThemeSwitcher(document.getElementById("design"));
initAuswahl(document.getElementById("spiel"),
            [{ id: "zufall", name: "Spiel: zufällig" },
             ...SPIELE.map(s => ({ id: s.id, name: "Spiel: " + s.name }))],
            { schluessel: "spiel", attribut: "spiel", standard: "zufall" });
initAuswahl(document.getElementById("farbe"), FARBEN,
            { schluessel: "farbe", attribut: "farbe", standard: "blau" });
initAuswahl(document.getElementById("bild"), BILDER,
            { schluessel: "bild", attribut: "bild", standard: "auto" });
