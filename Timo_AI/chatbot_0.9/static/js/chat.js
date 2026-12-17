/* Chat-Oberfläche: Nachrichten anzeigen, Eingabe, Senden, Antwort streamen.
   Wie eine Frage beantwortet wird, ist austauschbar (setzeSender) –
   so kann der Spiel-Modus einen eigenen Ablauf einklinken. */

import { holeAntwort } from "./api.js";
import {
  zustand, bei, melde, aktiverChat, sichereAktivenChat, starteNeuenChat, speichereChats,
  setzeLaeuft, verlaufFuerKi
} from "./speicher.js";
import { aktualisiereProfil, zeigeExp, benutzername } from "./profil.js";
import { quizModusAktiv, starteQuiz, erstelleQuizZeile } from "./quizblock.js";
import { maskottchenLaeuft } from "./maskottchen.js";

export const chat = document.getElementById("chat");
export const feld = document.getElementById("frage");
const knopf = document.getElementById("senden");
const neu = document.getElementById("neu");
const leer = document.getElementById("leer");

const wikiAn = () => document.documentElement.dataset.wiki !== "aus";
let sender = sendeNormal;

/* Erweiterungspunkt ---------------------------------------------- */

// Eigenen Ablauf zum Beantworten einer Frage setzen (null = Standard).
// Der Ablauf bekommt den Chat; die Frage steht dort schon als letzte Nachricht.
export function setzeSender(fn) {
  sender = fn || sendeNormal;
}

/* Anzeige --------------------------------------------------------- */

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
  scrolleNachUnten();
  return d;
}

export function scrolleNachUnten() {
  chat.scrollTop = chat.scrollHeight;
}

// Kleine Quellenzeile unter einer Wikipedia-Antwort
function haengeQuellenAn(msg, quellen) {
  if (!quellen?.length) return;
  const zeile = document.createElement("span");
  zeile.className = "quellen";
  zeile.append("Quelle: ");
  quellen.forEach((q, i) => {
    if (i) zeile.append(", ");
    const a = document.createElement("a");
    a.href = q.url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = q.titel;
    zeile.appendChild(a);
  });
  msg.appendChild(zeile);
}

export function zeigeAntwort(text, quellen) {
  const d = zeige(text, "bot");
  haengeQuellenAn(d, quellen);
  return d;
}

function zeigeTippen() {
  const d = zeige("", "bot");
  d.classList.add("tippt");
  d.innerHTML = "<i></i><i></i><i></i>";
  d.setAttribute("aria-label", "Antwort wird geschrieben");
  return d;
}

function fehlertext(err) {
  return "Die Antwort konnte nicht geladen werden (" + ((err && err.message) || "unbekannter Fehler") + "). " +
    "Prüfe, ob der Flask-Server läuft und Ollama gestartet ist, und sende die Frage erneut.";
}

export function zeigeFehler(d, err) {
  d.classList.remove("tippt");
  d.removeAttribute("aria-label");
  d.classList.add("fehler");
  d.textContent = fehlertext(err);
}

/* Gesamten offenen Chat zeichnen ---------------------------------- */

function zeichneAktivenChat() {
  chat.querySelectorAll(".row").forEach(z => z.remove());
  const c = aktiverChat();
  const nachrichten = c?.messages || [];

  leer.hidden = nachrichten.length > 0;
  neu.hidden = nachrichten.length === 0;
  if (!leer.hidden) aktualisiereBegruessung();

  for (const n of nachrichten) {
    if (n.role === "user") zeige(n.content, "user");
    else if (n.role === "assistant") zeigeAntwort(n.content, n.quellen);
    else if (n.role === "error") zeige(n.content, "bot").classList.add("fehler");
    else if (n.role === "quiz") chat.appendChild(erstelleQuizZeile(n));
  }
  scrolleNachUnten();
}

function aktualisiereBegruessung() {
  const name = benutzername();
  document.getElementById("leer-titel").textContent = name ? `Hallo, ${name}!` : "Hallo!";
  document.getElementById("leer-text").textContent = wikiAn()
    ? "Stell eine Frage zu einem Thema, einer Person oder einem Ort."
    : "Frag mich, was du möchtest.";
}

/* Eingabe ---------------------------------------------------------- */

function aktualisiereEingabe() {
  feld.style.height = "auto";
  feld.style.height = Math.min(feld.scrollHeight, 160) + "px";
  knopf.disabled = zustand.laeuft || !feld.value.trim();
}

// Eingabe wieder freigeben, wenn eine Antwort fertig ist
export function fertig() {
  setzeLaeuft(false);
  feld.disabled = false;
  aktualisiereEingabe();
  scrolleNachUnten();
  feld.focus();
}

/* Antwort abschließen: speichern, EXP zeigen -------------------------- */

export function antwortAbschliessen(c, erg) {
  const nachricht = { role: "assistant", content: erg.antwort };
  if (erg.quellen?.length) nachricht.quellen = erg.quellen;
  c.messages.push(nachricht);
  speichereChats();
  melde("nachrichten");
  if (erg.belohnung) {
    zeigeExp(erg.belohnung);
    aktualisiereProfil().catch(f => console.error("Profil konnte nicht aktualisiert werden:", f));
  }
}

// Fehler merken (mit dem Teil der Antwort, der schon da war)
export function fehlerAbschliessen(c, err) {
  if (err?.teilantwort) {
    c.messages.push({ role: "assistant", content: err.teilantwort, ...(err.quellen?.length ? { quellen: err.quellen } : {}) });
  }
  c.messages.push({ role: "error", content: fehlertext(err) });
  speichereChats();
  melde("nachrichten");
}

/* Standard-Ablauf: Antwort erscheint live, während sie geschrieben wird --- */

async function sendeNormal(c) {
  const msg = zeigeTippen();
  maskottchenLaeuft(true);   // Maskottchen läuft und redet, solange die Antwort entsteht
  let begonnen = false;
  try {
    const erg = await holeAntwort(verlaufFuerKi(c.messages), {
      wiki: wikiAn(),
      onDelta: (_, gesamt) => {
        if (!begonnen) {
          begonnen = true;
          msg.classList.remove("tippt");
          msg.removeAttribute("aria-label");
        }
        msg.textContent = gesamt;
        scrolleNachUnten();
      }
    });
    haengeQuellenAn(msg, erg.quellen);
    antwortAbschliessen(c, erg);
  } catch (err) {
    if (err?.teilantwort) {
      // Ein Stück Antwort ist da: stehen lassen und den Fehler darunter zeigen
      zeigeFehler(zeige("", "bot"), err);
    } else {
      zeigeFehler(msg, err);
    }
    fehlerAbschliessen(c, err);
  } finally {
    maskottchenLaeuft(false);
    fertig();
  }
}

/* Senden --------------------------------------------------------------- */

async function senden(text) {
  const frage = (text ?? feld.value).trim();
  if (!frage || zustand.laeuft) return;

  // Im Quiz-Modus ist die Eingabe der Wunsch für das Quiz (siehe quizblock.js)
  if (quizModusAktiv()) {
    feld.value = "";
    aktualisiereEingabe();
    starteQuiz(frage);
    return;
  }

  const c = sichereAktivenChat();
  if (!c) return;

  c.messages.push({ role: "user", content: frage });
  if (c.title === "Neuer Chat") c.title = frage.length > 36 ? `${frage.slice(0, 36).trim()}…` : frage;
  speichereChats();

  setzeLaeuft(true);
  feld.value = "";
  aktualisiereEingabe();
  leer.hidden = true;
  neu.hidden = false;
  melde("nachrichten");

  zeige(frage, "user");
  await sender(c);
}

export function initChat() {
  knopf.addEventListener("click", () => senden());
  neu.addEventListener("click", () => starteNeuenChat());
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

  // Chatwechsel / neuer Chat: Fenster neu zeichnen
  bei("aktiv", () => { zeichneAktivenChat(); aktualisiereEingabe(); feld.focus(); });
  bei("laeuft", () => {
    neu.disabled = zustand.laeuft;
    aktualisiereEingabe();
  });
  // Wikipedia an/aus und das geladene Profil ändern den Begrüßungstext
  document.addEventListener("wiki-geaendert", () => { if (!leer.hidden) aktualisiereBegruessung(); });
  document.addEventListener("profil-geladen", () => { if (!leer.hidden) aktualisiereBegruessung(); });

  if (zustand.chats.length === 0) starteNeuenChat();
  else zeichneAktivenChat();
  aktualisiereEingabe();
}
