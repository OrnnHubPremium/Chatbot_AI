/* Quiz-Block: Aus dem aktuellen Chat ein Quiz erstellen lassen, anzeigen und beantworten.
   (Nicht zu verwechseln mit quiz.js – das ist das Quiz als Wartespiel im Spiel-Modus.)

   Ablauf:
     1. Klick auf "Quiz"   -> Quiz-Modus: "Quiz:" im Eingabefeld + Hinweis-Block im Chat
     2. Wunsch eintippen   -> z. B. "5 Multiple-Choice-Fragen, mittel"
     3. Absenden           -> der Server erstellt aus den Nachrichten DARÜBER ein Quiz
     4. Das fertige Quiz öffnet sich im Vordergrund, der Chat dahinter ist unscharf.
        "Minimieren" legt es als schmale Leiste in den Chat; dort öffnet man es wieder.

   Ein Quiz wird als eigene Nachricht im Chat gespeichert:
     { role: "quiz", status, wunsch, vorlageBis, daten, antworten, loesungen, expErhalten, offen, fehler }
     status: "laedt" | "fertig" | "fehler"

   EXP: Der Server schätzt beim Erstellen die Schwierigkeit jeder Frage (einfach 3, mittel 5,
   schwer 8 EXP, siehe daten/stats.json). Die richtigen Antworten bleiben auf dem Server –
   jede Antwort wird dort geprüft. EXP gibt es nur für den ersten Versuch und nur einmal pro Frage. */

import { erstelleQuiz, pruefeQuizAntwort } from "./api.js";
import {
  zustand, bei, aktiverChat, speichereChats, setzeLaeuft, verlaufFuerKi
} from "./speicher.js";
import { zeigeExp, aktualisiereProfil } from "./profil.js";
import { maskottchenLaeuft } from "./maskottchen.js";

const chatEl = document.getElementById("chat");
const knopf = document.getElementById("quiz-knopf");
const praefix = document.getElementById("quiz-praefix");
const feld = document.getElementById("frage");
const NORMALER_PLATZHALTER = feld.placeholder;

let modusAktiv = false;
let hinweis = null;   // Hinweis-Zeile im Chat, solange der Quiz-Modus an ist

export const quizModusAktiv = () => modusAktiv;

function el(tag, klassen, text) {
  const e = document.createElement(tag);
  if (klassen) e.className = klassen;
  if (text !== undefined) e.textContent = text;
  return e;
}

/* 1. Quiz-Modus an/aus ----------------------------------------------- */

export function setzeQuizModus(aktiv) {
  modusAktiv = aktiv;
  praefix.hidden = !aktiv;
  knopf.setAttribute("aria-pressed", String(aktiv));
  feld.placeholder = aktiv ? "Wie soll dein Quiz aussehen? z. B. 5 Multiple-Choice-Fragen, mittel" : NORMALER_PLATZHALTER;

  hinweis?.remove();
  hinweis = null;

  if (aktiv) {
    hinweis = el("div", "row quiz");
    hinweis.appendChild(erstelleHinweisBlock());
    chatEl.appendChild(hinweis);
    hinweis.scrollIntoView({ block: "end" });
    feld.focus();
  }
}

// Block, der zeigt: "Hier entsteht gleich ein Quiz"
function erstelleHinweisBlock() {
  const c = aktiverChat();
  const anzahl = c ? verlaufFuerKi(c.messages).length : 0;

  const block = el("div", "quiz-block wartend");
  const kopf = el("div", "quiz-kopf");
  kopf.append(el("span", "quiz-label", "Quiz:"), el("span", "quiz-titel", "Neues Quiz"));
  block.appendChild(kopf);

  const inhalt = el("div", "quiz-inhalt");
  inhalt.appendChild(el("p", "quiz-meta", `Vorlage: die ${anzahl} Nachrichten darüber`));
  inhalt.appendChild(el("p", "quiz-hinweis",
    "Beschreibe unten im Eingabefeld, wie dein Quiz aussehen soll – z. B. " +
    "„5 Multiple-Choice-Fragen, mittel“ oder „10 Wahr/Falsch-Fragen zu den Fachbegriffen“."));
  block.appendChild(inhalt);
  return block;
}

// Quiz geht nur, wenn es eine Vorlage gibt und gerade nichts läuft
function aktualisiereKnopf() {
  const c = aktiverChat();
  knopf.disabled = zustand.laeuft || !c || verlaufFuerKi(c.messages).length === 0;
}

/* 2. Quiz erstellen lassen (wird von chat.js beim Absenden im Quiz-Modus aufgerufen) --- */

export async function starteQuiz(wunsch) {
  const c = aktiverChat();
  if (!c || zustand.laeuft) return;

  setzeQuizModus(false);

  const quiz = {
    role: "quiz",
    status: "laedt",
    wunsch,
    vorlageBis: c.messages.length,   // alles bis hierher ist die Vorlage
    daten: null,
    antworten: [],
    offen: true,
    fehler: ""
  };
  c.messages.push(quiz);
  speichereChats();

  const zeile = erstelleQuizZeile(quiz);
  chatEl.appendChild(zeile);
  zeile.scrollIntoView({ block: "end" });

  await ladeQuiz(quiz, c);
}

async function ladeQuiz(quiz, c) {
  quiz.status = "laedt";
  quiz.fehler = "";
  zeichneQuizNeu(quiz);
  setzeLaeuft(true);
  maskottchenLaeuft(true);

  try {
    const daten = await erstelleQuiz(verlaufFuerKi(c.messages.slice(0, quiz.vorlageBis)), quiz.wunsch);
    quiz.daten = daten;
    quiz.antworten = [];
    quiz.loesungen = [];     // kommen erst vom Server, wenn eine Frage beantwortet wurde
    quiz.expErhalten = [];   // erhaltene EXP pro Frage (erster Versuch)
    quiz.status = "fertig";
  } catch (fehler) {
    quiz.status = "fehler";
    quiz.fehler = fehler.message;
  }

  speichereChats();
  maskottchenLaeuft(false);
  setzeLaeuft(false);
  zeichneQuizNeu(quiz);
  if (quiz.status === "fertig" && hatAntwortmoeglichkeiten(quiz)) oeffneQuiz(quiz);
  else feld.focus();
}

/* Vordergrund-Fenster (Overlay) ------------------------------------------- */

const overlay = el("div", "quiz-overlay");
const fenster = el("div", "quiz-fenster");
fenster.setAttribute("role", "dialog");
fenster.setAttribute("aria-modal", "true");
fenster.setAttribute("aria-label", "Quiz");
overlay.hidden = true;
overlay.appendChild(fenster);
document.body.appendChild(overlay);

let offenesQuiz = null;   // welches Quiz gerade im Vordergrund ist
// Alles hinter dem Quiz wird "inert": nicht anklickbar und nicht per Tab erreichbar
const HINTERGRUND = [".app", "#seitenleiste", "#shop"];
const setzeInert = an => HINTERGRUND.forEach(sel => { const e = document.querySelector(sel); if (e) e.inert = an; });

export function oeffneQuiz(quiz) {
  offenesQuiz = quiz;
  fenster.replaceChildren(erstelleQuizElement(quiz));
  overlay.hidden = false;
  setzeInert(true);
  fenster.scrollTop = 0;
  fenster.querySelector(".quiz-minimieren")?.focus();
}

export function minimiereQuiz() {
  if (!offenesQuiz) return;
  const quiz = offenesQuiz;
  offenesQuiz = null;
  overlay.hidden = true;
  fenster.replaceChildren();
  setzeInert(false);
  zeichneQuizNeu(quiz);                                   // Leiste im Chat auf den neuen Stand bringen
  quizLeisten.get(quiz)?.querySelector(".quiz-oeffnen")?.focus();
}

// Klick auf den unscharfen Hintergrund oder Escape = minimieren
overlay.addEventListener("click", e => { if (e.target === overlay) minimiereQuiz(); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && offenesQuiz) minimiereQuiz(); });

/* 3. Quiz-Block zeichnen (auch beim Neuladen der Seite aus dem gespeicherten Chat) --- */

// Welches Element gehört gerade zu welchem Quiz? (Block im Vordergrund / Leiste im Chat)
const quizBloecke = new WeakMap();
const quizLeisten = new WeakMap();
// Fragen, deren Antwort gerade beim Server geprüft wird, und Fehler pro Frage (nur im Speicher)
const quizWartet = new WeakMap();
const quizFrageFehler = new WeakMap();

function zeichneQuizNeu(quiz) {
  if (offenesQuiz === quiz) {
    const aktuell = quizBloecke.get(quiz);
    if (aktuell?.isConnected) aktuell.replaceWith(erstelleQuizElement(quiz));
  }
  const leiste = quizLeisten.get(quiz);
  if (leiste?.isConnected) leiste.replaceWith(erstelleQuizLeiste(quiz));
}

// Lösung einer Frage: vom Server (neue Quizze) oder direkt aus den Daten (ältere Quizze)
function loesung(quiz, index) {
  const vomServer = quiz.loesungen?.[index];
  if (vomServer) return vomServer;
  const frage = quiz.daten?.fragen?.[index];
  if (frage && Number.isInteger(frage.richtig)) return { richtig: frage.richtig, erklaerung: frage.erklaerung || "" };
  return null;
}

// Neue Quizze haben eine Kennung vom Server – nur dann gibt es EXP
const gibtExp = quiz => Boolean(quiz.daten?.id);
const istBeantwortet = (quiz, i) => quiz.antworten[i] !== undefined && quiz.antworten[i] !== null;
const summeExp = quiz => (quiz.expErhalten || []).reduce((s, w) => s + (w || 0), 0);

function zaehleRichtige(quiz) {
  if (!quiz.daten) return 0;
  return quiz.daten.fragen.filter((_, i) => {
    const l = loesung(quiz, i);
    return istBeantwortet(quiz, i) && l && quiz.antworten[i] === l.richtig;
  }).length;
}

// Eine Antwort wählen. Neue Quizze fragen den Server, Wiederholungen und alte Quizze prüfen lokal.
async function beantworte(quiz, frageNr, antwortNr) {
  const wartet = quizWartet.get(quiz) || new Set();
  if (wartet.has(frageNr)) return;

  if (loesung(quiz, frageNr) || !gibtExp(quiz)) {
    quiz.antworten[frageNr] = antwortNr;
    speichereChats();
    zeichneQuizNeu(quiz);
    return;
  }

  wartet.add(frageNr);
  quizWartet.set(quiz, wartet);
  const fehler = quizFrageFehler.get(quiz) || {};
  delete fehler[frageNr];
  quizFrageFehler.set(quiz, fehler);
  zeichneQuizNeu(quiz);

  try {
    const antwort = await pruefeQuizAntwort(quiz.daten.id, frageNr, antwortNr);
    quiz.loesungen = quiz.loesungen || [];
    quiz.expErhalten = quiz.expErhalten || [];
    quiz.loesungen[frageNr] = { richtig: antwort.richtig, erklaerung: antwort.erklaerung || "" };
    quiz.expErhalten[frageNr] = antwort.exp || 0;
    quiz.antworten[frageNr] = antwortNr;

    if (antwort.exp > 0) {
      zeigeExp({ awardedExp: antwort.exp, questionExp: antwort.exp, firstQuestionBonusExp: 0 });
      aktualisiereProfil().catch(f => console.error("Profil konnte nicht aktualisiert werden:", f));
    }
  } catch (f) {
    fehler[frageNr] = f.message;
  } finally {
    wartet.delete(frageNr);
    speichereChats();
    zeichneQuizNeu(quiz);
  }
}

// Abzeichen an jeder Frage: vorher "einfach · +3 EXP", danach "+3 EXP erhalten" bzw. "0 EXP"
function expAbzeichen(quiz, index) {
  const frage = quiz.daten.fragen[index];
  if (!gibtExp(quiz) || !Number.isInteger(frage.exp)) return null;

  const erhalten = quiz.expErhalten?.[index];
  if (erhalten !== undefined && erhalten !== null) {
    return erhalten > 0
      ? el("span", "quiz-exp erhalten", `+${erhalten} EXP erhalten`)
      : el("span", "quiz-exp verpasst", "0 EXP");
  }
  const stufe = frage.schwierigkeit ? `${frage.schwierigkeit} · ` : "";
  const a = el("span", `quiz-exp ${frage.schwierigkeit || "mittel"}`, `${stufe}+${frage.exp} EXP`);
  a.title = "So viele EXP gibt es für eine richtige Antwort im ersten Versuch";
  return a;
}

// Hat jede Frage mindestens zwei echte Antworten (nicht nur "A", "B", ...)?
function hatAntwortmoeglichkeiten(quiz) {
  const nurBuchstabe = /^\s*[a-f]\s*[).:]?\s*$/i;
  return Array.isArray(quiz.daten?.fragen) && quiz.daten.fragen.length > 0 &&
    quiz.daten.fragen.every(f =>
      Array.isArray(f.optionen) &&
      f.optionen.filter(o => String(o).trim() && !nurBuchstabe.test(String(o))).length >= 2);
}

function neuLadenKnopf(quiz, text) {
  const b = el("button", "pille", text);
  b.type = "button";
  b.addEventListener("click", () => {
    if (zustand.laeuft) return;
    const c = zustand.chats.find(x => x.messages.includes(quiz));
    if (c) ladeQuiz(quiz, c);
  });
  return b;
}

// Schmale Leiste im Chat: zeigt Titel, Stand und öffnet das Quiz im Vordergrund
function erstelleQuizLeiste(quiz) {
  const leiste = el("div", "quiz-block quiz-leiste");
  quizLeisten.set(quiz, leiste);

  const kopf = el("div", "quiz-kopf");
  kopf.append(el("span", "quiz-label", "Quiz:"), el("span", "quiz-titel", quiz.daten?.titel || quiz.wunsch));

  const brauchbar = quiz.status === "fertig" && hatAntwortmoeglichkeiten(quiz);
  if (brauchbar) {
    kopf.appendChild(el("span", "quiz-punkte", `${zaehleRichtige(quiz)}/${quiz.daten.fragen.length}`));
    const fertigGespielt = quiz.daten.fragen.every((_, i) => istBeantwortet(quiz, i));
    const oeffnen = el("button", "pille quiz-oeffnen", fertigGespielt ? "Ergebnis ansehen" : "Quiz öffnen");
    oeffnen.type = "button";
    oeffnen.addEventListener("click", () => oeffneQuiz(quiz));
    kopf.appendChild(oeffnen);
  }
  leiste.appendChild(kopf);

  if (quiz.status === "laedt") {
    leiste.appendChild(el("p", "quiz-laedt", "Das Quiz wird erstellt und geprüft …"));
  } else if (quiz.status === "fehler") {
    leiste.appendChild(el("p", "quiz-fehler", `Fehler: ${quiz.fehler}`));
    leiste.appendChild(neuLadenKnopf(quiz, "Nochmal versuchen"));
  } else if (!brauchbar) {
    // Ältere Quizze (vor der Korrektur gespeichert) können Fragen ohne Antworten enthalten
    leiste.appendChild(el("p", "quiz-fehler", "Bei diesem Quiz fehlen Antwortmöglichkeiten. Erstelle es bitte neu."));
    leiste.appendChild(neuLadenKnopf(quiz, "Neu erstellen"));
  }
  return leiste;
}

// Das ganze Quiz (kommt in das Vordergrund-Fenster)
function erstelleQuizElement(quiz) {
  const block = el("div", "quiz-block");
  quizBloecke.set(quiz, block);

  const kopf = el("div", "quiz-kopf");
  kopf.append(el("span", "quiz-label", "Quiz:"), el("span", "quiz-titel", quiz.daten?.titel || quiz.wunsch));
  kopf.appendChild(el("span", "quiz-punkte", `${zaehleRichtige(quiz)}/${quiz.daten.fragen.length}`));
  const minimieren = el("button", "pille quiz-minimieren", "Minimieren");
  minimieren.type = "button";
  minimieren.title = "Quiz minimieren (Esc)";
  minimieren.addEventListener("click", minimiereQuiz);
  kopf.appendChild(minimieren);
  block.appendChild(kopf);

  const inhalt = el("div", "quiz-inhalt");
  inhalt.appendChild(el("p", "quiz-meta", `Wunsch: ${quiz.wunsch}`));
  if (!gibtExp(quiz)) inhalt.appendChild(el("p", "quiz-meta", "Für dieses ältere Quiz gibt es keine EXP."));
  zeichneFragen(quiz, inhalt);
  block.appendChild(inhalt);
  return block;
}

export function erstelleQuizZeile(quiz) {
  const zeile = el("div", "row quiz");
  zeile.appendChild(erstelleQuizLeiste(quiz));
  return zeile;
}

function zeichneFragen(quiz, inhalt) {
  const fragen = quiz.daten.fragen;
  const wartet = quizWartet.get(quiz) || new Set();
  const fehler = quizFrageFehler.get(quiz) || {};

  fragen.forEach((frage, i) => {
    const karte = el("div", "quiz-frage");

    const kopf = el("div", "quiz-frage-kopf");
    kopf.appendChild(el("p", "quiz-frage-text", `${i + 1}. ${frage.frage}`));
    const abzeichen = expAbzeichen(quiz, i);
    if (abzeichen) kopf.appendChild(abzeichen);
    karte.appendChild(kopf);

    const beantwortet = istBeantwortet(quiz, i);
    const gewaehlt = quiz.antworten[i];
    const l = beantwortet ? loesung(quiz, i) : null;
    const wirdGeprueft = wartet.has(i);

    frage.optionen.forEach((option, j) => {
      const b = el("button", "quiz-option", option);
      b.type = "button";
      if (beantwortet && l) {
        b.disabled = true;
        if (j === l.richtig) b.classList.add("richtig");
        else if (j === gewaehlt) b.classList.add("falsch");
      } else if (wirdGeprueft) {
        b.disabled = true;
      } else {
        b.addEventListener("click", () => beantworte(quiz, i, j));
      }
      karte.appendChild(b);
    });

    if (wirdGeprueft) karte.appendChild(el("p", "quiz-laedt", "Antwort wird geprüft …"));
    if (fehler[i]) karte.appendChild(el("p", "quiz-fehler", `Fehler: ${fehler[i]} Klicke erneut auf eine Antwort.`));
    if (beantwortet && l) {
      const richtig = gewaehlt === l.richtig;
      karte.appendChild(el("p", `quiz-erklaerung ${richtig ? "richtig" : "falsch"}`,
        `${richtig ? "✔ Richtig!" : "✘ Leider falsch."} ${l.erklaerung}`.trim()));
    }
    inhalt.appendChild(karte);
  });

  // Alles beantwortet? -> Ergebnis (mit EXP) + "Nochmal spielen"
  if (fragen.every((_, i) => istBeantwortet(quiz, i))) {
    const ergebnis = el("div", "quiz-ergebnis");
    const exp = gibtExp(quiz) ? ` · +${summeExp(quiz)} EXP erhalten` : "";
    ergebnis.appendChild(el("span", "", `Ergebnis: ${zaehleRichtige(quiz)} von ${fragen.length} richtig${exp}`));
    const nochmal = el("button", "pille", "Nochmal spielen");
    nochmal.type = "button";
    nochmal.title = "Zum Üben – EXP gibt es nur beim ersten Durchgang";
    nochmal.addEventListener("click", () => {
      quiz.antworten = [];
      speichereChats();
      zeichneQuizNeu(quiz);
    });
    ergebnis.appendChild(nochmal);
    inhalt.appendChild(ergebnis);
  }
}

/* Verdrahten ------------------------------------------------------------ */

export function initQuizblock() {
  knopf.addEventListener("click", () => setzeQuizModus(!modusAktiv));
  praefix.addEventListener("click", () => { setzeQuizModus(false); feld.focus(); });

  // Rücktaste ganz vorne im Feld entfernt das "Quiz:" – der Text bleibt stehen.
  // Escape beendet den Quiz-Modus ebenfalls.
  feld.addEventListener("keydown", e => {
    if (!modusAktiv) return;
    const amAnfang = feld.selectionStart === 0 && feld.selectionEnd === 0;
    if ((amAnfang && e.key === "Backspace") || e.key === "Escape") {
      e.preventDefault();
      setzeQuizModus(false);
    }
  });

  // Chat gewechselt: Quiz-Modus aus (der Hinweis-Block gehört zum alten Chat)
  bei("aktiv", () => { minimiereQuiz(); setzeQuizModus(false); aktualisiereKnopf(); });
  bei("laeuft", aktualisiereKnopf);
  bei("nachrichten", aktualisiereKnopf);
  aktualisiereKnopf();
}
