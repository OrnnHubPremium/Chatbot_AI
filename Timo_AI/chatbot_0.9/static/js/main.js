/* Einstiegspunkt: verdrahtet die Module. */

import { initChat } from "./chat.js";
import { initSeitenleiste } from "./seitenleiste.js";
import { initQuizblock } from "./quizblock.js";
import { initSpielModus } from "./spielmodus.js";
import { initThemeSwitcher, wechsle } from "./theme-switcher.js";
import { initAuswahl } from "./auswahl.js";
import { initShop } from "./shop.js";
import { initEinstellungen } from "./einstellungen.js";
import { initMaskottchen } from "./maskottchen.js";
import { setzeDesignFunktion } from "./profil.js";
import { FARBEN, BILDER, THEMEN } from "./themes.js";
import { SPIELE } from "./spiele.js";

/* Wikipedia-Modus: an = Antworten nur aus Wikipedia-Artikeln, aus = freie Antworten */
function initWikiModus(knopf) {
  const untertitel = document.getElementById("untertitel");
  const fusszeile = document.getElementById("fusszeile");

  function setze(an, speichern) {
    document.documentElement.dataset.wiki = an ? "an" : "aus";
    knopf.setAttribute("aria-pressed", String(an));
    untertitel.textContent = an ? "Antworten aus der deutschen Wikipedia" : "Freie Antworten des Modells";
    fusszeile.textContent = an
      ? "Der Bot antwortet nur anhand von Wikipedia-Artikeln und kann sich irren."
      : "Der Bot antwortet frei, ohne Wikipedia – das kann Fehler enthalten.";
    if (speichern) {
      try { localStorage.setItem("wikimodus", an ? "an" : "aus"); } catch (e) {}
      document.dispatchEvent(new CustomEvent("wiki-geaendert"));
    }
  }

  knopf.addEventListener("click", () => setze(knopf.getAttribute("aria-pressed") !== "true", true));
  setze(document.documentElement.dataset.wiki !== "aus", false);
}

// Reihenfolge: erst Quiz und Seitenleiste, dann der Chat (er zeichnet beim Start den ersten Chat)
initQuizblock();
initSeitenleiste();
initChat();
initMaskottchen();
initShop();
initEinstellungen();
initWikiModus(document.getElementById("wikimodus"));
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

// Inventar im Profil: ein Eintrag mit "theme" in daten/stats.json wechselt das Design
setzeDesignFunktion(id => { if (THEMEN.some(t => t.id === id)) wechsle(id); });
