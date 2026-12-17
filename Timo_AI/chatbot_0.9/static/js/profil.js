/* Profil: Name, Rang, EXP, Inventar. Dazu die "+EXP"-Einblendung.
   Die Daten kommen vom Server (/api/profile, /api/stats). */

import { holeProfil, holeStats, waehleSkin } from "./api.js";

const knopf = document.getElementById("profil-knopf");
const fenster = document.getElementById("profil-fenster");
const startSeite = document.getElementById("profil-start");
const detail = document.getElementById("profil-detail");
const detailTitel = document.getElementById("profil-detail-titel");
const zurueck = document.getElementById("profil-zurueck");
const inventar = document.getElementById("inventar-inhalt");
const designBereich = document.getElementById("inventar-hintergruende");
const designListe = designBereich.querySelector(".inventar-liste");
const skinListe = document.querySelector("#inventar-skins .inventar-liste");

const nameEl = fenster.querySelector(".profil-name");
const rangEl = fenster.querySelector(".profil-rang");
const expEl = fenster.querySelector(".profil-exp");
const geldEl = fenster.querySelector(".profil-geld");
const naechsterEl = fenster.querySelector(".profil-naechster");
const balken = fenster.querySelector(".profil-balken i");

const MERKER_DESIGN = "simple-ki-active-background";
let profil = null;
let stats = null;
let letzterKnopf = null;
let designSetzen = () => {};   // wird von main.js gesetzt (Design wechseln)

export const benutzername = () => profil?.username || "";
export function setzeDesignFunktion(fn) { designSetzen = fn; }

const norm = t => String(t || "").trim().toLocaleLowerCase("de");

function berechneRang(exp, raenge) {
  const sortiert = [...raenge].sort((a, b) => a.ab - b.ab);
  const aktuell = [...sortiert].reverse().find(r => exp >= r.ab) || sortiert[0];
  const naechster = sortiert.find(r => r.ab > exp) || null;
  return { aktuell, naechster, bis: naechster ? naechster.ab - exp : 0 };
}

function zeigeProfil(p) {
  profil = p;
  const exp = Math.max(0, Number(p.exp) || 0);
  const rang = berechneRang(exp, stats?.ranks || []);
  const name = p.username || "Username";
  nameEl.textContent = name;
  knopf.textContent = Array.from(name.trim())[0]?.toLocaleUpperCase("de-DE") || "?";
  knopf.setAttribute("aria-label", `Profil von ${name} öffnen`);
  rangEl.textContent = rang.aktuell?.name || "Ohne Rang";
  expEl.textContent = `${exp.toLocaleString("de-DE")} EXP`;
  geldEl.textContent = `🪙 ${(Number(p.money) || 0).toLocaleString("de-DE")} Münzen`;
  naechsterEl.textContent = rang.naechster
    ? `${rang.bis.toLocaleString("de-DE")} bis Rang ${rang.naechster.name}`
    : "Höchster Rang erreicht";

  // Fortschrittsbalken bis zum nächsten Rang
  let anteil = 1;
  if (rang.naechster && rang.aktuell) anteil = (exp - rang.aktuell.ab) / (rang.naechster.ab - rang.aktuell.ab);
  balken.style.width = Math.round(Math.max(0, Math.min(1, anteil)) * 100) + "%";

  document.dispatchEvent(new CustomEvent("profil-geladen", { detail: { profil: p, stats } }));
}

// Inventar "Design": Einträge aus stats.json (items.background), die im Profil freigeschaltet sind.
// Jeder Eintrag verweist mit "theme" auf ein Design aus js/themes.js.
function zeigeDesigns() {
  const katalog = stats?.items?.background || [];
  const frei = new Set((profil?.inventory?.backgrounds?.unlocked || []).map(norm));
  const meine = katalog.filter(i => frei.has(norm(i.name)) || frei.has(norm(i.label)));
  const aktiv = document.documentElement.dataset.theme;

  designListe.replaceChildren();
  designBereich.hidden = meine.length === 0;
  for (const item of meine) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "inventar-option";
    b.textContent = item.label || item.name;
    b.dataset.design = item.theme || "";
    b.disabled = !item.theme;
    b.setAttribute("aria-pressed", String(item.theme === aktiv));
    b.addEventListener("click", () => {
      designSetzen(item.theme);
      designListe.querySelectorAll(".inventar-option").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
    });
    designListe.appendChild(b);
  }
}

// Inventar "Maskottchen": alle gekauften Skins, einer davon ist aktiv
function zeigeSkins() {
  const katalog = stats?.items?.skin || [];
  const frei = new Set(profil?.inventory?.skins?.unlocked || []);
  const aktiv = profil?.inventory?.skins?.active;

  skinListe.replaceChildren();
  for (const skin of katalog.filter(k => frei.has(k.id))) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "skin-option";
    b.setAttribute("aria-pressed", String(skin.id === aktiv));
    b.title = skin.name;
    const img = new Image();
    img.src = skin.bild;
    img.alt = "";
    img.draggable = false;
    const name = document.createElement("span");
    name.textContent = skin.name;
    b.append(img, name);
    b.addEventListener("click", async () => {
      if (skin.id === profil?.inventory?.skins?.active) return;
      try { uebernehmeProfil(await waehleSkin(skin.id)); }
      catch (fehler) { console.error("Skin konnte nicht gewählt werden:", fehler); }
    });
    skinListe.appendChild(b);
  }
}

// Neuen Profilstand (z. B. Antwort vom Server nach Kauf/Auswahl) übernehmen und alles neu zeichnen
export function uebernehmeProfil(p) {
  zeigeProfil(p);
  zeigeDesigns();
  zeigeSkins();
}

export const profilDaten = () => ({ profil, stats });

export async function aktualisiereProfil() {
  if (!stats) return;
  uebernehmeProfil(await holeProfil());
}

/* Fenster auf/zu ------------------------------------------------- */

function zeigeStart() {
  detail.hidden = true;
  startSeite.hidden = false;
  fenster.setAttribute("aria-label", "Profil");
}

export function setzeProfilFenster(offen) {
  fenster.hidden = !offen;
  knopf.setAttribute("aria-expanded", String(offen));
  if (offen) { zeigeStart(); zeigeDesigns(); zeigeSkins(); }
}

knopf.addEventListener("click", () => {
  if (fenster.hidden) setzeProfilFenster(true);
  else if (!detail.hidden) zeigeStart();
  else setzeProfilFenster(false);
});

startSeite.addEventListener("click", e => {
  const b = e.target.closest("[data-seite]");
  if (!b) return;
  letzterKnopf = b;
  detailTitel.textContent = b.textContent.trim();
  startSeite.hidden = true;
  detail.hidden = false;
  inventar.hidden = false;
  fenster.setAttribute("aria-label", detailTitel.textContent);
  zurueck.focus();
});

zurueck.addEventListener("click", () => { zeigeStart(); letzterKnopf?.focus(); });

document.addEventListener("click", e => {
  const pfad = e.composedPath();
  if (!fenster.hidden && !pfad.includes(knopf) && !pfad.includes(fenster)) setzeProfilFenster(false);
});

document.addEventListener("keydown", e => {
  if (e.key === "Escape" && !fenster.hidden) { setzeProfilFenster(false); knopf.focus(); }
});

/* "+EXP"-Einblendung --------------------------------------------- */

export function zeigeExp(belohnung) {
  if (!belohnung?.awardedExp) return;
  const box = document.createElement("div");
  box.className = "exp-gewinn";
  box.setAttribute("role", "status");
  box.setAttribute("aria-live", "polite");

  const summe = document.createElement("strong");
  summe.textContent = `+${belohnung.awardedExp} EXP`;
  box.appendChild(summe);

  if (belohnung.firstQuestionBonusExp > 0) {
    const bonus = document.createElement("span");
    bonus.textContent = `inkl. ${belohnung.questionExp} Frage + ${belohnung.firstQuestionBonusExp} Tagesbonus`;
    box.appendChild(bonus);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 2200);
}

/* Start ---------------------------------------------------------- */

export const profilBereit = (async () => {
  try {
    [stats, profil] = await Promise.all([holeStats(), holeProfil()]);
    uebernehmeProfil(profil);
  } catch (fehler) {
    console.error("Profil konnte nicht geladen werden:", fehler);
  }
})();

