/* Chat-Oberfläche: Nachrichten anzeigen, Eingabe, Senden, "Neuer Chat".
   Wie eine Frage beantwortet wird, ist austauschbar (setzeSender) –
   so kann z. B. der Spiel-Modus einen eigenen Ablauf einklinken. */

import { holeAntwort } from "./api.js";

export const chat = document.getElementById("chat");
export const feld = document.getElementById("frage");
const knopf = document.getElementById("senden");
const neu = document.getElementById("neu");
const leer = document.getElementById("leer");

export const verlauf = [];
export let sitzung = 0; // wird bei "Neuer Chat" erhöht, damit späte Antworten verworfen werden

let laeuft = false;
let sender = sendeNormal;
const resetHaken = [];

/* Erweiterungspunkte ------------------------------------------ */

// Eigenen Ablauf zum Beantworten einer Frage setzen (null = Standard)
export function setzeSender(fn) {
  sender = fn || sendeNormal;
}

// Funktion aufrufen lassen, wenn "Neuer Chat" gedrückt wird
export function beiZuruecksetzen(fn) {
  resetHaken.push(fn);
}

/* Anzeige ------------------------------------------------------ */

export function zeige(text, klasse) {
  const zeile = document.createElement("div");
  zeile.className = "row " + klasse;

  if (klasse === "bot") {
    const avatar = document.createElement("div");
    avatar.className = "avatar";
    avatar.setAttribute("aria-hidden", "true");
    avatar.textContent = "W";
    zeile.appendChild(avatar);
  }

  const d = document.createElement("div");
  d.className = "msg";
  d.textContent = text;
  zeile.appendChild(d);

  chat.appendChild(zeile);
  chat.scrollTop = chat.scrollHeight;
  return d;
}

export function scrolleNachUnten() {
  chat.scrollTop = chat.scrollHeight;
}

function zeigeTippen() {
  const d = zeige("", "bot");
  d.classList.add("tippt");
  d.innerHTML = "<i></i><i></i><i></i>";
  d.setAttribute("aria-label", "Antwort wird geschrieben");
  return d;
}

export function zeigeFehler(d, err) {
  d.classList.remove("tippt");
  d.removeAttribute("aria-label");
  d.classList.add("fehler");
  d.textContent =
    "Die Antwort konnte nicht geladen werden (" + ((err && err.message) || "unbekannter Fehler") + "). " +
    "Prüfe, ob der Flask-Server läuft und Ollama gestartet ist, und sende die Frage erneut.";
}

function aktualisiereEingabe() {
  feld.style.height = "auto";
  feld.style.height = Math.min(feld.scrollHeight, 160) + "px";
  knopf.disabled = laeuft || !feld.value.trim();
}

// Eingabe wieder freigeben, wenn eine Antwort fertig ist
export function fertig() {
  laeuft = false;
  feld.disabled = false;
  aktualisiereEingabe();
  scrolleNachUnten();
  feld.focus();
}

/* Standard-Ablauf: Frage senden, Antwort direkt zeigen -------- */

async function sendeNormal(frage) {
  const meine = sitzung;
  const warte = zeigeTippen();
  try {
    const antwort = await holeAntwort(frage, verlauf);
    if (meine !== sitzung) return;
    warte.classList.remove("tippt");
    warte.removeAttribute("aria-label");
    warte.textContent = antwort;
    verlauf.push({ role: "user", content: frage },
                 { role: "assistant", content: antwort });
  } catch (err) {
    if (meine !== sitzung) return;
    zeigeFehler(warte, err);
  } finally {
    if (meine === sitzung) fertig();
  }
}

/* Senden / Zurücksetzen --------------------------------------- */

async function senden(text) {
  const frage = (text ?? feld.value).trim();
  if (!frage || laeuft) return;

  laeuft = true;
  feld.value = "";
  aktualisiereEingabe();
  leer.hidden = true;
  neu.hidden = false;

  zeige(frage, "user");
  await sender(frage);
}

function zuruecksetzen() {
  sitzung++;
  resetHaken.forEach(fn => fn());
  verlauf.length = 0;
  chat.querySelectorAll(".row").forEach(z => z.remove());
  leer.hidden = false;
  neu.hidden = true;
  fertig();
}

export function initChat() {
  knopf.addEventListener("click", () => senden());
  neu.addEventListener("click", zuruecksetzen);
  feld.addEventListener("input", aktualisiereEingabe);
  feld.addEventListener("keydown", e => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      senden();
    }
  });

  document.querySelectorAll(".vorschlaege button").forEach(b =>
    b.addEventListener("click", () => senden(b.textContent))
  );

  aktualisiereEingabe();
}
