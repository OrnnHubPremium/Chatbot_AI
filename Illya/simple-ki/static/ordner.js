// Simple KI: Ordner in der Seitenleiste.
//
// - "＋" neben "Ordner" legt einen neuen Ordner an
// - Ordner lassen sich auf-/zuklappen, umbenennen (✎) und loeschen (🗑, zweimal klicken)
// - Chats kommen ueber das ⋯-Menue am Chat ("In Ordner verschieben") in einen Ordner –
//   oder per Ziehen mit der Maus
// - Beim Loeschen eines Ordners gehen seine Chats NICHT verloren, sie landen wieder unter "Chats"
//
// Gespeichert wird im Browser:
//   Ordner:  localStorage "simple-ki-folders" -> [{ id, name, offen }]
//   Chats:   jeder Chat merkt sich seinen Ordner in "folderId"
//
// WICHTIG: Diese Datei wird VOR chat.js geladen. Funktionen und Variablen aus chat.js
// (chats, speichereChats, zeichneChatListe, erstelleChatZeile, schliesseChatMenue)
// werden hier nur INNERHALB von Funktionen benutzt, also erst wenn alles geladen ist.

const ordnerSpeicherSchluessel = "simple-ki-folders";
const ordnerListeElement = document.getElementById("folder-list");
const neuerOrdnerKnopf = document.getElementById("new-folder");
const ordnerFormular = document.getElementById("folder-form");
const ordnerNameEingabe = document.getElementById("folder-name");
const ohneOrdnerBereich = document.getElementById("chats-section");
const MAX_ORDNER_NAME = 40;

function ladeOrdner() {
  try {
    const gespeichert = JSON.parse(localStorage.getItem(ordnerSpeicherSchluessel) || "[]");
    if (!Array.isArray(gespeichert)) return [];
    return gespeichert
      .filter((o) => o && typeof o.id === "string" && typeof o.name === "string")
      .map((o) => ({ id: o.id, name: o.name.slice(0, MAX_ORDNER_NAME), offen: o.offen !== false }));
  } catch {
    return [];
  }
}

let ordner = ladeOrdner();

function speichereOrdner() {
  try {
    localStorage.setItem(ordnerSpeicherSchluessel, JSON.stringify(ordner));
  } catch (fehler) {
    console.warn("Ordner konnten nicht lokal gespeichert werden.", fehler);
  }
}

function neueOrdnerId() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function findeOrdner(id) {
  return ordner.find((o) => o.id === id) || null;
}

// Alle Ordner (fuer das Menue "In Ordner verschieben" in chat.js)
function alleOrdner() {
  return ordner;
}

// Liegt der Chat in einem Ordner, den es (noch) gibt?
function ordnerVonChat(chatEintrag) {
  return findeOrdner(chatEintrag.folderId);
}

// Kleiner Helfer: HTML-Element erzeugen (Text immer sicher als textContent)
function ordnerElement(tag, klassen, text) {
  const element = document.createElement(tag);
  if (klassen) element.className = klassen;
  if (text !== undefined) element.textContent = text;
  return element;
}

// =============================================================================
// Neuen Ordner anlegen
// =============================================================================
function setzeOrdnerFormular(offen) {
  ordnerFormular.hidden = !offen;
  neuerOrdnerKnopf.setAttribute("aria-expanded", String(offen));
  if (offen) {
    ordnerNameEingabe.value = "";
    ordnerNameEingabe.focus();
  }
}

neuerOrdnerKnopf.addEventListener("click", () => {
  setzeOrdnerFormular(ordnerFormular.hidden);
});

ordnerFormular.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = ordnerNameEingabe.value.trim().slice(0, MAX_ORDNER_NAME);
  if (!name) {
    ordnerNameEingabe.focus();
    return;
  }
  ordner.push({ id: neueOrdnerId(), name, offen: true });
  speichereOrdner();
  setzeOrdnerFormular(false);
  zeichneChatListe();
  neuerOrdnerKnopf.focus();
});

ordnerNameEingabe.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.stopPropagation();   // sonst schliesst Escape die ganze Seitenleiste
    setzeOrdnerFormular(false);
    neuerOrdnerKnopf.focus();
  }
});

// =============================================================================
// Chats verschieben
// =============================================================================
function verschiebeChat(chatEintrag, zielOrdnerId) {
  if (zielOrdnerId && findeOrdner(zielOrdnerId)) {
    chatEintrag.folderId = zielOrdnerId;
    findeOrdner(zielOrdnerId).offen = true;   // Ziel aufklappen, damit man den Chat sieht
    speichereOrdner();
  } else {
    delete chatEintrag.folderId;
  }
  speichereChats();
  schliesseChatMenue();   // aus chat.js
  zeichneChatListe();
}

// =============================================================================
// Ziehen mit der Maus (Drag & Drop)
// =============================================================================
function machZiehbar(zeile, chatEintrag) {
  zeile.draggable = true;
  zeile.addEventListener("dragstart", (event) => {
    event.dataTransfer.setData("text/plain", chatEintrag.id);
    event.dataTransfer.effectAllowed = "move";
    zeile.classList.add("is-dragging");
  });
  zeile.addEventListener("dragend", () => zeile.classList.remove("is-dragging"));
}

function machAblageziel(element, zielOrdnerId) {
  element.addEventListener("dragover", (event) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    element.classList.add("is-drop-target");
  });
  element.addEventListener("dragleave", (event) => {
    if (!element.contains(event.relatedTarget)) element.classList.remove("is-drop-target");
  });
  element.addEventListener("drop", (event) => {
    event.preventDefault();
    element.classList.remove("is-drop-target");
    const chatEintrag = chats.find((c) => c.id === event.dataTransfer.getData("text/plain"));
    if (chatEintrag) verschiebeChat(chatEintrag, zielOrdnerId);
  });
}

machAblageziel(ohneOrdnerBereich, null);

// =============================================================================
// Ordner zeichnen (wird von zeichneChatListe in chat.js aufgerufen)
// =============================================================================
function zeichneOrdnerListe() {
  schliesseChatMenue();   // aus chat.js
  ordnerListeElement.replaceChildren();

  if (ordner.length === 0) {
    ordnerListeElement.appendChild(ordnerElement("p", "sidebar-empty sidebar-emptyD", "Noch keine Ordner."));
    return;
  }

  ordner.forEach((o) => ordnerListeElement.appendChild(erstelleOrdnerElement(o)));
}

function erstelleOrdnerElement(o) {
  const chatsImOrdner = chats.filter((c) => c.folderId === o.id);
  const offen = o.offen;

  const block = ordnerElement("div", "folder folderD");
  block.classList.toggle("is-open", offen);
  machAblageziel(block, o.id);

  // --- Kopfzeile: Aufklappen | Umbenennen | Loeschen
  const kopf = ordnerElement("div", "folder-head folder-headD");

  const umschalter = ordnerElement("button", "folder-toggle folder-toggleD");
  umschalter.type = "button";
  umschalter.setAttribute("aria-expanded", String(offen));
  umschalter.appendChild(ordnerElement("span", "folder-arrow", "▸"));
  umschalter.appendChild(ordnerElement("span", "folder-icon", "📁"));
  const name = ordnerElement("span", "folder-name", o.name);
  umschalter.appendChild(name);
  umschalter.appendChild(ordnerElement("span", "folder-count folder-countD", String(chatsImOrdner.length)));
  umschalter.addEventListener("click", () => {
    o.offen = !offen;
    speichereOrdner();
    zeichneChatListe();
    ordnerListeElement.querySelector(`[data-folder-id="${o.id}"] .folder-toggle`)?.focus();
  });
  kopf.appendChild(umschalter);

  const umbenennen = ordnerElement("button", "folder-action folder-actionD", "✎");
  umbenennen.type = "button";
  umbenennen.title = "Ordner umbenennen";
  umbenennen.setAttribute("aria-label", `Ordner „${o.name}“ umbenennen`);
  umbenennen.addEventListener("click", () => starteUmbenennen(o, kopf, umschalter));
  kopf.appendChild(umbenennen);

  // Loeschen mit zwei Klicks: erst 🗑, dann "Löschen?"
  const loeschen = ordnerElement("button", "folder-action folder-delete folder-actionD", "🗑");
  loeschen.type = "button";
  loeschen.title = "Ordner löschen (Chats bleiben erhalten)";
  loeschen.setAttribute("aria-label", `Ordner „${o.name}“ löschen`);
  let loeschTimer = null;
  loeschen.addEventListener("click", () => {
    if (loeschen.classList.contains("is-confirm")) {
      clearTimeout(loeschTimer);
      loescheOrdner(o);
      return;
    }
    loeschen.classList.add("is-confirm");
    loeschen.textContent = "Löschen?";
    loeschTimer = setTimeout(() => {
      loeschen.classList.remove("is-confirm");
      loeschen.textContent = "🗑";
    }, 2500);
  });
  kopf.appendChild(loeschen);

  block.dataset.folderId = o.id;
  block.appendChild(kopf);

  // --- Inhalt: die Chats im Ordner
  const inhalt = ordnerElement("div", "folder-chats");
  inhalt.hidden = !offen;
  if (chatsImOrdner.length === 0) {
    inhalt.appendChild(ordnerElement("p", "sidebar-empty sidebar-emptyD", "Leer – Chats über ⋯ oder per Ziehen hierher verschieben."));
  } else {
    chatsImOrdner.forEach((c) => inhalt.appendChild(erstelleChatZeile(c)));   // aus chat.js
  }
  block.appendChild(inhalt);
  return block;
}

function starteUmbenennen(o, kopf, umschalter) {
  const eingabe = ordnerElement("input", "folder-rename folder-renameD");
  eingabe.type = "text";
  eingabe.value = o.name;
  eingabe.maxLength = MAX_ORDNER_NAME;
  eingabe.setAttribute("aria-label", "Neuer Name des Ordners");
  umschalter.replaceWith(eingabe);
  eingabe.focus();
  eingabe.select();

  let fertig = false;
  const beenden = (speichern) => {
    if (fertig) return;
    fertig = true;
    const neuerName = eingabe.value.trim().slice(0, MAX_ORDNER_NAME);
    if (speichern && neuerName) {
      o.name = neuerName;
      speichereOrdner();
    }
    zeichneChatListe();
    ordnerListeElement.querySelector(`[data-folder-id="${o.id}"] .folder-toggle`)?.focus();
  };

  eingabe.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      beenden(true);
    } else if (event.key === "Escape") {
      event.stopPropagation();
      beenden(false);
    }
  });
  eingabe.addEventListener("blur", () => beenden(true));
}

function loescheOrdner(o) {
  chats.forEach((c) => {
    if (c.folderId === o.id) delete c.folderId;
  });
  ordner = ordner.filter((eintrag) => eintrag.id !== o.id);
  speichereOrdner();
  speichereChats();
  zeichneChatListe();
  neuerOrdnerKnopf.focus();
}
