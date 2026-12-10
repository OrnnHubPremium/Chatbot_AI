/* Seitenleiste: Chats, Ordner und das Chat-Menü (⋯).

   - ☰ im Kopf öffnet/schließt die Leiste (auch Escape oder Klick daneben)
   - Chat-Menü: umbenennen | in Ordner verschieben › | löschen (mit Nachfrage)
   - Ordner: auf-/zuklappen, umbenennen (✎), löschen (🗑, zweimal klicken); die Chats bleiben erhalten
   - Chats lassen sich auch per Maus in einen Ordner ziehen; Ziehen auf "Chats" nimmt sie wieder heraus */

import { bestaetige } from "./dialog.js";
import {
  zustand, bei, waehleChat, starteNeuenChat, loescheChat, verschiebeChat, benenneChatUm,
  legeOrdnerAn, benenneOrdnerUm, schalteOrdner, loescheOrdner, ordnerVonChat, MAX_CHAT_TITEL, MAX_ORDNER_NAME
} from "./speicher.js";

const leiste = document.getElementById("seitenleiste");
const leistenKnopf = document.getElementById("seitenleiste-knopf");
const neuerChatKnopf = document.getElementById("neuer-chat");
const chatListe = document.getElementById("chat-liste");
const ordnerListe = document.getElementById("ordner-liste");
const chatsBereich = document.getElementById("chats-bereich");
const neuerOrdnerKnopf = document.getElementById("neuer-ordner");
const ordnerFormular = document.getElementById("ordner-formular");
const ordnerNameFeld = document.getElementById("ordner-name");
const scrollBereich = leiste.querySelector(".seitenleiste-scroll");

let offenesMenue = null;   // { knopf, menue, chat } – das gerade offene Chat-Menü

function el(tag, klassen, text) {
  const e = document.createElement(tag);
  if (klassen) e.className = klassen;
  if (text !== undefined) e.textContent = text;
  return e;
}

/* Leiste auf/zu ---------------------------------------------------- */

export function setzeLeiste(offen) {
  leiste.classList.toggle("offen", offen);
  leiste.setAttribute("aria-hidden", String(!offen));
  leistenKnopf.setAttribute("aria-expanded", String(offen));
  leistenKnopf.setAttribute("aria-label", offen ? "Chatliste schließen" : "Chatliste öffnen");
}

const istOffen = () => leiste.classList.contains("offen");

/* Neuer Ordner ------------------------------------------------------ */

function setzeOrdnerFormular(offen) {
  ordnerFormular.hidden = !offen;
  neuerOrdnerKnopf.setAttribute("aria-expanded", String(offen));
  if (offen) { ordnerNameFeld.value = ""; ordnerNameFeld.focus(); }
}

/* Ziehen mit der Maus ----------------------------------------------- */

function machZiehbar(zeile, chat) {
  zeile.draggable = true;
  zeile.addEventListener("dragstart", e => {
    e.dataTransfer.setData("text/plain", chat.id);
    e.dataTransfer.effectAllowed = "move";
    zeile.classList.add("zieht");
  });
  zeile.addEventListener("dragend", () => zeile.classList.remove("zieht"));
}

function machAblageziel(element, zielOrdnerId) {
  element.addEventListener("dragover", e => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    element.classList.add("ablage");
  });
  element.addEventListener("dragleave", e => {
    if (!element.contains(e.relatedTarget)) element.classList.remove("ablage");
  });
  element.addEventListener("drop", e => {
    e.preventDefault();
    element.classList.remove("ablage");
    const chat = zustand.chats.find(c => c.id === e.dataTransfer.getData("text/plain"));
    if (chat) verschiebeChat(chat, zielOrdnerId);
  });
}

machAblageziel(chatsBereich, null);

/* Zeichnen ------------------------------------------------------------ */

function zeichne() {
  schliesseMenue();
  zeichneOrdner();
  chatListe.replaceChildren();

  const ohneOrdner = zustand.chats.filter(c => !ordnerVonChat(c));
  if (ohneOrdner.length === 0 && zustand.chats.length > 0) {
    chatListe.appendChild(el("p", "sl-leer", "Alle Chats liegen in Ordnern."));
  } else if (zustand.chats.length === 0) {
    chatListe.appendChild(el("p", "sl-leer", "Noch keine Chats."));
  }
  ohneOrdner.forEach(c => chatListe.appendChild(erstelleChatZeile(c)));
  neuerChatKnopf.disabled = zustand.laeuft;
}

// Eine Zeile: Chat-Titel + ⋯-Knopf für das Chat-Menü
function erstelleChatZeile(chat) {
  const zeile = el("div", "chat-zeile");
  zeile.dataset.chatId = chat.id;

  const titel = chat.title || "Neuer Chat";
  const eintrag = el("button", "chat-eintrag", titel);
  eintrag.type = "button";
  eintrag.title = titel;
  const aktiv = chat.id === zustand.aktivId;
  eintrag.classList.toggle("aktiv", aktiv);
  eintrag.setAttribute("aria-current", aktiv ? "page" : "false");
  eintrag.disabled = zustand.laeuft;
  eintrag.addEventListener("click", () => {
    waehleChat(chat.id);
    setzeLeiste(false);
  });
  zeile.appendChild(eintrag);

  const menueKnopf = el("button", "chat-menue-knopf", "⋯");
  menueKnopf.type = "button";
  menueKnopf.title = "Optionen";
  menueKnopf.setAttribute("aria-label", `Optionen für „${titel}“`);
  menueKnopf.setAttribute("aria-haspopup", "menu");
  menueKnopf.setAttribute("aria-expanded", "false");
  menueKnopf.addEventListener("click", () => oeffneMenue(chat, menueKnopf));
  zeile.appendChild(menueKnopf);

  machZiehbar(zeile, chat);
  return zeile;
}

function zeichneOrdner() {
  ordnerListe.replaceChildren();
  if (zustand.ordner.length === 0) {
    ordnerListe.appendChild(el("p", "sl-leer", "Noch keine Ordner."));
    return;
  }
  zustand.ordner.forEach(o => ordnerListe.appendChild(erstelleOrdner(o)));
}

function erstelleOrdner(o) {
  const imOrdner = zustand.chats.filter(c => c.folderId === o.id);

  const block = el("div", "ordner");
  block.dataset.ordnerId = o.id;
  block.classList.toggle("offen", o.offen);
  machAblageziel(block, o.id);

  const kopf = el("div", "ordner-kopf");

  const umschalter = el("button", "ordner-umschalter");
  umschalter.type = "button";
  umschalter.setAttribute("aria-expanded", String(o.offen));
  umschalter.append(el("span", "ordner-pfeil", "▸"), el("span", "ordner-symbol", "📁"),
    el("span", "ordner-name", o.name), el("span", "ordner-zahl", String(imOrdner.length)));
  umschalter.addEventListener("click", () => {
    schalteOrdner(o);
    ordnerListe.querySelector(`[data-ordner-id="${o.id}"] .ordner-umschalter`)?.focus();
  });
  kopf.appendChild(umschalter);

  const umbenennen = el("button", "ordner-aktion", "✎");
  umbenennen.type = "button";
  umbenennen.title = "Ordner umbenennen";
  umbenennen.setAttribute("aria-label", `Ordner „${o.name}“ umbenennen`);
  umbenennen.addEventListener("click", () => starteOrdnerUmbenennen(o, umschalter));
  kopf.appendChild(umbenennen);

  // Löschen mit zwei Klicks: erst 🗑, dann "Löschen?"
  const loeschen = el("button", "ordner-aktion", "🗑");
  loeschen.type = "button";
  loeschen.title = "Ordner löschen (Chats bleiben erhalten)";
  loeschen.setAttribute("aria-label", `Ordner „${o.name}“ löschen`);
  let timer = null;
  loeschen.addEventListener("click", () => {
    if (loeschen.classList.contains("bestaetigen")) {
      clearTimeout(timer);
      loescheOrdner(o);
      neuerOrdnerKnopf.focus();
      return;
    }
    loeschen.classList.add("bestaetigen");
    loeschen.textContent = "Löschen?";
    timer = setTimeout(() => {
      loeschen.classList.remove("bestaetigen");
      loeschen.textContent = "🗑";
    }, 2500);
  });
  kopf.appendChild(loeschen);
  block.appendChild(kopf);

  const inhalt = el("div", "ordner-chats");
  inhalt.hidden = !o.offen;
  if (imOrdner.length === 0) {
    inhalt.appendChild(el("p", "sl-leer", "Leer – Chats über ⋯ oder per Ziehen hierher verschieben."));
  } else {
    imOrdner.forEach(c => inhalt.appendChild(erstelleChatZeile(c)));
  }
  block.appendChild(inhalt);
  return block;
}

function starteOrdnerUmbenennen(o, umschalter) {
  const feld = el("input", "sl-eingabe ordner-umbenennen");
  feld.type = "text";
  feld.value = o.name;
  feld.maxLength = MAX_ORDNER_NAME;
  feld.setAttribute("aria-label", "Neuer Name des Ordners");
  umschalter.replaceWith(feld);
  feld.focus();
  feld.select();

  let fertig = false;
  const beenden = speichern => {
    if (fertig) return;
    fertig = true;
    if (speichern) benenneOrdnerUm(o, feld.value);
    else zeichne();
    ordnerListe.querySelector(`[data-ordner-id="${o.id}"] .ordner-umschalter`)?.focus();
  };
  feld.addEventListener("keydown", e => {
    if (e.key === "Enter") { e.preventDefault(); beenden(true); }
    else if (e.key === "Escape") { e.stopPropagation(); beenden(false); }
  });
  feld.addEventListener("blur", () => beenden(true));
}

/* Chat-Menü (⋯) -------------------------------------------------------- */

function schliesseMenue() {
  if (!offenesMenue) return;
  offenesMenue.knopf.setAttribute("aria-expanded", "false");
  offenesMenue.menue.remove();
  offenesMenue = null;
}

function menuePunkt(text, klassen = "") {
  const p = el("button", ("menue-punkt " + klassen).trim(), text);
  p.type = "button";
  p.setAttribute("role", "menuitem");
  return p;
}

function trenner() {
  const t = el("div", "menue-trenner");
  t.setAttribute("role", "separator");
  return t;
}

function oeffneMenue(chat, knopf) {
  const warOffen = offenesMenue?.knopf === knopf;
  schliesseMenue();
  if (warOffen) return;

  const menue = el("div", "chat-menue");
  menue.setAttribute("role", "menu");
  menue.setAttribute("aria-label", `Optionen für „${chat.title || "Neuer Chat"}“`);
  knopf.setAttribute("aria-expanded", "true");
  knopf.closest(".chat-zeile").appendChild(menue);
  offenesMenue = { knopf, menue, chat };

  zeigeHauptmenue();
  richteMenueAus(menue);

  // Pfeiltasten, Escape und "zurück" per Tastatur
  menue.addEventListener("keydown", e => {
    const punkte = [...menue.querySelectorAll(".menue-punkt:not(:disabled)")];
    const i = punkte.indexOf(document.activeElement);
    if (e.key === "ArrowDown") { e.preventDefault(); punkte[(i + 1) % punkte.length]?.focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); punkte[(i - 1 + punkte.length) % punkte.length]?.focus(); }
    else if (e.key === "ArrowLeft" && menue.dataset.ebene === "ordner") { e.preventDefault(); zeigeHauptmenue(); }
    else if (e.key === "Escape") {
      e.stopPropagation();   // sonst schließt Escape die ganze Seitenleiste
      if (menue.dataset.ebene === "ordner") zeigeHauptmenue();
      else { schliesseMenue(); knopf.focus(); }
    }
  });
}

// Ebene 1: die drei Optionen
function zeigeHauptmenue() {
  const { menue, chat, knopf } = offenesMenue;
  menue.dataset.ebene = "haupt";
  menue.replaceChildren();

  const umbenennen = menuePunkt("✎  Chat umbenennen");
  umbenennen.addEventListener("click", () => {
    const zeile = knopf.closest(".chat-zeile");
    schliesseMenue();
    starteChatUmbenennen(chat, zeile);
  });
  menue.appendChild(umbenennen);

  const verschieben = menuePunkt("📁  In Ordner verschieben", "hat-untermenue");
  verschieben.setAttribute("aria-haspopup", "menu");
  verschieben.addEventListener("click", zeigeOrdnerAuswahl);
  verschieben.addEventListener("keydown", e => {
    if (e.key === "ArrowRight") { e.preventDefault(); zeigeOrdnerAuswahl(); }
  });
  menue.appendChild(verschieben);
  menue.appendChild(trenner());

  const loeschen = menuePunkt("🗑  Chat löschen", "gefahr");
  if (zustand.laeuft && chat.id === zustand.aktivId) {
    loeschen.disabled = true;
    loeschen.title = "Geht erst, wenn die Antwort fertig ist";
  }
  loeschen.addEventListener("click", () => { schliesseMenue(); frageUndLoesche(chat); });
  menue.appendChild(loeschen);

  menue.querySelector(".menue-punkt:not(:disabled)")?.focus();
}

// Ebene 2: in welchen Ordner?
function zeigeOrdnerAuswahl() {
  const { menue, chat } = offenesMenue;
  menue.dataset.ebene = "ordner";
  menue.replaceChildren();

  const zurueck = menuePunkt("‹  In Ordner verschieben", "menue-zurueck");
  zurueck.setAttribute("aria-label", "Zurück");
  zurueck.addEventListener("click", zeigeHauptmenue);
  menue.appendChild(zurueck);

  const aktuell = ordnerVonChat(chat)?.id || null;
  const ziele = [...zustand.ordner.map(o => ({ id: o.id, name: `📁  ${o.name}` })), { id: null, name: "Ohne Ordner" }];
  for (const ziel of ziele) {
    const p = menuePunkt(ziel.name);
    if (ziel.id === aktuell) { p.classList.add("aktuell"); p.setAttribute("aria-current", "true"); }
    p.addEventListener("click", () => verschiebeChat(chat, ziel.id));
    menue.appendChild(p);
  }
  menue.appendChild(trenner());

  const neuerOrdner = menuePunkt("＋  Neuer Ordner");
  neuerOrdner.addEventListener("click", () => { schliesseMenue(); setzeOrdnerFormular(true); });
  menue.appendChild(neuerOrdner);

  richteMenueAus(menue);
  (menue.querySelector(".menue-punkt.aktuell") || menue.querySelectorAll(".menue-punkt")[1])?.focus();
}

// Wenn unten kein Platz ist, klappt das Menü nach oben auf
function richteMenueAus(menue) {
  menue.classList.remove("nach-oben");
  const bereich = scrollBereich.getBoundingClientRect();
  if (menue.getBoundingClientRect().bottom > bereich.bottom) menue.classList.add("nach-oben");
}

document.addEventListener("click", e => {
  if (!offenesMenue) return;
  const pfad = e.composedPath();
  if (!pfad.includes(offenesMenue.menue) && !pfad.includes(offenesMenue.knopf)) schliesseMenue();
});

// Chat umbenennen: der Titel wird zum Eingabefeld (Enter = speichern, Escape = abbrechen)
function starteChatUmbenennen(chat, zeile) {
  const titelKnopf = zeile.querySelector(".chat-eintrag");
  const feld = el("input", "sl-eingabe chat-umbenennen");
  feld.type = "text";
  feld.value = chat.title || "";
  feld.maxLength = MAX_CHAT_TITEL;
  feld.setAttribute("aria-label", "Neuer Name des Chats");
  titelKnopf.replaceWith(feld);
  zeile.draggable = false;   // sonst lässt sich im Feld kein Text markieren
  feld.focus();
  feld.select();

  let fertig = false;
  const beenden = speichern => {
    if (fertig) return;
    fertig = true;
    if (speichern) benenneChatUm(chat, feld.value);
    else zeichne();
    leiste.querySelector(`[data-chat-id="${chat.id}"] .chat-menue-knopf`)?.focus();
  };
  feld.addEventListener("keydown", e => {
    if (e.key === "Enter") { e.preventDefault(); beenden(true); }
    else if (e.key === "Escape") { e.stopPropagation(); beenden(false); }
  });
  feld.addEventListener("blur", () => beenden(true));
}

// Erst nachfragen, dann löschen. Bei "Abbrechen" kommt der Fokus zurück auf ⋯.
async function frageUndLoesche(chat) {
  const ja = await bestaetige({
    titel: "Chat löschen?",
    text: `„${chat.title || "Neuer Chat"}“ wird endgültig gelöscht. Das lässt sich nicht rückgängig machen.`,
    okText: "Löschen"
  });
  if (ja) {
    loescheChat(chat);
    neuerChatKnopf.focus();
  } else {
    leiste.querySelector(`[data-chat-id="${chat.id}"] .chat-menue-knopf`)?.focus();
  }
}

/* Verdrahten ------------------------------------------------------------- */

export function initSeitenleiste() {
  leistenKnopf.addEventListener("click", () => setzeLeiste(!istOffen()));

  neuerChatKnopf.addEventListener("click", () => {
    if (zustand.laeuft) return;
    setzeLeiste(false);
    // Ein noch leerer Entwurf wird einfach weiterverwendet
    if (zustand.aktivId === null && zustand.entwurf?.messages.length === 0) {
      document.getElementById("frage").focus();
      return;
    }
    starteNeuenChat();
  });

  neuerOrdnerKnopf.addEventListener("click", () => setzeOrdnerFormular(ordnerFormular.hidden));
  ordnerFormular.addEventListener("submit", e => {
    e.preventDefault();
    if (!legeOrdnerAn(ordnerNameFeld.value)) { ordnerNameFeld.focus(); return; }
    setzeOrdnerFormular(false);
    neuerOrdnerKnopf.focus();
  });
  ordnerNameFeld.addEventListener("keydown", e => {
    if (e.key === "Escape") {
      e.stopPropagation();   // sonst schließt Escape die ganze Seitenleiste
      setzeOrdnerFormular(false);
      neuerOrdnerKnopf.focus();
    }
  });

  // Klick außerhalb schließt die Leiste. composedPath() merkt sich, WO geklickt wurde –
  // auch wenn das angeklickte Element danach neu gezeichnet wurde (z. B. beim Aufklappen eines Ordners).
  document.addEventListener("click", e => {
    const pfad = e.composedPath();
    if (istOffen() && !pfad.includes(leiste) && !pfad.includes(leistenKnopf)) setzeLeiste(false);
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && istOffen()) { setzeLeiste(false); leistenKnopf.focus(); }
  });

  bei("liste", zeichne);
  zeichne();
}
