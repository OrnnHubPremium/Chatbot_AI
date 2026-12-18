/* Shop: öffnet sich rechts neben dem Chat. Hier werden Maskottchen-Skins gekauft;
   ausgewählt werden sie danach im Inventar (Profil). Kaufen prüft der Server. */

import { kaufeSkin, gibGeld } from "./api.js";
import { bestaetige } from "./dialog.js";
import { profilDaten, uebernehmeProfil, setzeProfilFenster } from "./profil.js";

const leiste = document.getElementById("shop");
const oeffnenKnopf = document.getElementById("shop-oeffnen");
const zuKnopf = document.getElementById("shop-zu");
const geldEl = document.getElementById("shop-geld");
const raster = document.getElementById("shop-skins");
const meldung = document.getElementById("shop-meldung");
const geldKnopf = document.getElementById("shop-geld-geben");
const GELD_BETRAG = 100;   // so viele Münzen gibt der Knopf pro Klick

const istOffen = () => leiste.classList.contains("offen");
let zuletztGekauft = null;

function el(tag, klassen, text) {
  const e = document.createElement(tag);
  if (klassen) e.className = klassen;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function setzeShop(offen) {
  leiste.classList.toggle("offen", offen);
  leiste.setAttribute("aria-hidden", String(!offen));
  oeffnenKnopf.setAttribute("aria-expanded", String(offen));
  if (offen) { zeichne(); meldung.textContent = ""; zuKnopf.focus(); }
}

function zeigeMeldung(text, fehler = false) {
  meldung.textContent = text;
  meldung.classList.toggle("fehler", fehler);
}

function zeichne() {
  const { profil, stats } = profilDaten();
  const katalog = stats?.items?.skin || [];
  const besitz = new Set(profil?.inventory?.skins?.unlocked || []);
  const geld = Number(profil?.money) || 0;

  geldEl.querySelector("b").textContent = geld.toLocaleString("de-DE");
  raster.replaceChildren();

  // Erst das, was man noch nicht hat (billigstes zuerst), dann der Besitz
  const sortiert = [...katalog].sort((a, b) =>
    (besitz.has(a.id) - besitz.has(b.id)) || (a.cost - b.cost));

  for (const skin of sortiert) {
    const imBesitz = besitz.has(skin.id);
    const karte = el("article", "shop-karte" + (imBesitz ? " besitz" : ""));
    if (skin.id === zuletztGekauft) karte.classList.add("neu");

    const bildFeld = el("div", "shop-bild");
    const img = new Image();
    img.src = skin.bild;
    img.alt = `Maskottchen im Skin „${skin.name}“`;
    img.loading = "lazy";
    img.draggable = false;
    bildFeld.appendChild(img);
    karte.appendChild(bildFeld);

    karte.appendChild(el("h4", "shop-name", skin.name));

    const fuss = el("div", "shop-fuss");
    if (imBesitz) {
      fuss.appendChild(el("span", "shop-besitz", "✓ Im Besitz"));
    } else {
      fuss.appendChild(el("span", "shop-preis", `🪙 ${skin.cost.toLocaleString("de-DE")}`));
      const kaufen = el("button", "pille shop-kaufen", "Kaufen");
      kaufen.type = "button";
      if (geld < skin.cost) {
        kaufen.disabled = true;
        kaufen.title = `Dir fehlen ${(skin.cost - geld).toLocaleString("de-DE")} Münzen`;
      }
      kaufen.addEventListener("click", () => kaufe(skin, geld));
      fuss.appendChild(kaufen);
    }
    karte.appendChild(fuss);
    raster.appendChild(karte);
  }
}

async function kaufe(skin, geld) {
  const ja = await bestaetige({
    titel: "Skin kaufen?",
    text: `„${skin.name}“ kostet ${skin.cost} Münzen. Danach hast du noch ${geld - skin.cost}.`,
    okText: "Kaufen",
    gefahr: false
  });
  if (!ja) return;
  try {
    uebernehmeProfil(await kaufeSkin(skin.id));
    zuletztGekauft = skin.id;
    zeichne();
    zeigeMeldung(`„${skin.name}“ gehört dir! Wähle ihn im Profil unter Inventar aus.`);
  } catch (fehler) {
    zeigeMeldung(fehler.message, true);
    zeichne();
  }
}

export function initShop() {
  oeffnenKnopf.addEventListener("click", () => {
    setzeProfilFenster(false);
    setzeShop(!istOffen());
  });
  zuKnopf.addEventListener("click", () => { setzeShop(false); oeffnenKnopf.focus(); });

  // Münzen gutschreiben lassen
  geldKnopf.textContent = `＋${GELD_BETRAG} 🪙`;
  geldKnopf.title = `${GELD_BETRAG} Münzen gutschreiben`;
  geldKnopf.addEventListener("click", async () => {
    try {
      uebernehmeProfil(await gibGeld(GELD_BETRAG));
      zeigeMeldung(`${GELD_BETRAG} Münzen gutgeschrieben.`);
    } catch (fehler) {
      zeigeMeldung(fehler.message, true);
    }
  });

  // Klick daneben oder Escape schließt den Shop
  document.addEventListener("click", e => {
    const pfad = e.composedPath();
    if (istOffen() && !pfad.includes(leiste) && !pfad.includes(oeffnenKnopf)
        && !pfad.includes(document.getElementById("bestaetigung"))) setzeShop(false);
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && istOffen()) { setzeShop(false); oeffnenKnopf.focus(); }
  });

  // Guthaben/Besitz ändern sich (z. B. nach dem Kaufen): offenen Shop neu zeichnen
  document.addEventListener("profil-geladen", () => { if (istOffen()) zeichne(); });
}
