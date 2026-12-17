/* Maskottchen (Axolotl) mit dem gewählten Skin.

   - Ruhig: sitzt neben dem Chat (Platz nötig, sonst erscheint es im Begrüßungsbildschirm).
   - Antwort wird erstellt (maskottchenLaeuft(true)): läuft über dem Eingabefeld hin und her,
     wippt und "redet" – dabei wechselt das Bild zwischen geschlossenem und offenem Mund.
     Skins ohne Bild mit offenem Mund ("sprechen" in daten/stats.json) wippen und quetschen
     sich stattdessen leicht im Sprechtakt.
   Größe und Platz stehen in css/shop.css (--mask = 22 % der Chatbreite). */

const BILDER = "art/maskottchen/";
const STANDARD = {
  id: "hoodie",
  bild: BILDER + "02_axolotl_hoodie_zunge.png",
  sprechen: BILDER + "01_axolotl_hoodie_mund_offen.png"
};

let aktiv = STANDARD;
const bilder = new Set();   // alle Maskottchen-Bilder auf der Seite
let laeuferBild = null;     // das Bild des laufenden Maskottchens
let sprechTimer = null;

const adresse = img =>
  img.dataset.zustand === "sprechen" ? (aktiv.sprechen || aktiv.bild) : aktiv.bild;

function el(tag, klassen) {
  const e = document.createElement(tag);
  if (klassen) e.className = klassen;
  return e;
}

// Neues Maskottchen-Bild
export function maskottchenBild(klasse = "") {
  const img = new Image();
  img.className = ("mask-bild " + klasse).trim();
  img.alt = "";
  img.decoding = "async";
  img.draggable = false;
  img.dataset.zustand = "ruhig";
  img.src = adresse(img);
  bilder.add(img);
  return img;
}

// Mund auf (an = true) oder zu
export function setzeSprechen(img, an) {
  if (!img) return;
  img.dataset.zustand = an ? "sprechen" : "ruhig";
  img.src = adresse(img);
}

function aktualisiereAlle() {
  if (aktiv.sprechen) new Image().src = aktiv.sprechen;   // vorladen, damit nichts flackert
  for (const img of bilder) img.src = adresse(img);
}

/* Laufen und Reden ---------------------------------------------------------- */

function redeTakt(mundOffen) {
  if (aktiv.sprechen) setzeSprechen(laeuferBild, mundOffen);
  else laeuferBild.classList.toggle("klappt", mundOffen);
  // unregelmäßiger Takt, damit es nach Sprechen aussieht
  sprechTimer = setTimeout(() => redeTakt(!mundOffen), 130 + Math.random() * 140);
}

// an = true: Maskottchen läuft und redet (Antwort wird erstellt). an = false: setzt sich wieder an die Seite.
export function maskottchenLaeuft(an) {
  document.documentElement.dataset.mask = an ? "lauf" : "ruhig";
  clearTimeout(sprechTimer);
  sprechTimer = null;
  if (an) {
    redeTakt(true);
  } else if (laeuferBild) {
    setzeSprechen(laeuferBild, false);
    laeuferBild.classList.remove("klappt");
  }
  // Der Chat bekommt unten Platz für das Maskottchen: ganz nach unten scrollen
  requestAnimationFrame(() => {
    const chat = document.getElementById("chat");
    if (chat) chat.scrollTop = chat.scrollHeight;
  });
}

/* Aufbau ------------------------------------------------------------------------ */

function kurzSprechen(img) {
  setzeSprechen(img, true);
  setTimeout(() => setzeSprechen(img, false), 1200);
}

export function initMaskottchen() {
  // 1. Sitzt neben dem Chat
  const seite = el("div", "mask-seite");
  const seitenBild = maskottchenBild();
  seitenBild.title = "Hallo!";
  seitenBild.addEventListener("click", () => kurzSprechen(seitenBild));
  seite.appendChild(seitenBild);
  document.body.appendChild(seite);

  // 2. Läuft über dem Eingabefeld (der Streifen hängt oben am Fußbereich)
  const footer = document.querySelector(".app footer");
  const lauf = el("div", "mask-lauf");
  lauf.setAttribute("aria-hidden", "true");
  const laeufer = el("div", "mask-laeufer");
  const huepf = el("div", "mask-huepf");
  laeuferBild = maskottchenBild();
  huepf.appendChild(laeuferBild);
  laeufer.appendChild(huepf);
  lauf.appendChild(laeufer);
  footer.appendChild(lauf);

  // 3. Begrüßungsbildschirm: nur sichtbar, wenn neben dem Chat kein Platz ist
  const platz = document.getElementById("leer-maskottchen");
  if (platz) {
    const gross = maskottchenBild("gross");
    gross.title = "Hallo!";
    gross.addEventListener("click", () => kurzSprechen(gross));
    platz.appendChild(gross);
  }

  // Gewählten Skin übernehmen, sobald das Profil geladen ist oder sich ändert
  document.addEventListener("profil-geladen", e => {
    const { profil, stats } = e.detail || {};
    const id = profil?.inventory?.skins?.active;
    const skin = (stats?.items?.skin || []).find(s => s.id === id);
    aktiv = skin ? { id: skin.id, bild: skin.bild, sprechen: skin.sprechen } : STANDARD;
    aktualisiereAlle();
  });
  aktualisiereAlle();
}
