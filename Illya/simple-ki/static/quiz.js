// Simple KI: Quiz aus dem aktuellen Chat erstellen, anzeigen und beantworten.
//
// Ablauf:
//   1. Klick auf "Quiz"      -> Quiz-Modus: "Quiz:" im Eingabefeld + Hinweis-Block im Chat
//   2. Wunsch eintippen      -> z. B. "5 Multiple-Choice-Fragen, mittel"
//   3. Absenden              -> der Server erstellt aus den Nachrichten DARUEBER ein Quiz
//   4. Im Chat beantworten   -> der Quiz-Block laesst sich auf- und zuklappen
//
// Ein Quiz wird als eigene Nachricht im Chat gespeichert:
//   { role: "quiz", status, wunsch, vorlageBis, daten, antworten, loesungen, expErhalten, offen, fehler }
//   status: "laedt" | "fertig" | "fehler"
//
// Punkte: Der Server schaetzt beim Erstellen die Schwierigkeit jeder Frage
// (einfach = 3, mittel = 5, schwer = 8 EXP, siehe daten/stats.json). Die richtigen Antworten
// bleiben auf dem Server – jede Antwort wird dort geprueft. EXP gibt es nur fuer den ersten
// Versuch und nur einmal pro Frage ("Nochmal spielen" bringt keine neuen Punkte).
//
// WICHTIG: Diese Datei wird VOR chat.js geladen. Funktionen aus chat.js
// (holeAktivenChat, speichereChats, verlaufFuerKi, setzeAntwortLaeuft, ...)
// werden hier nur INNERHALB von Funktionen benutzt, also erst wenn alles geladen ist.

const quizKnopf = document.getElementById("btn-quiz");
const quizPraefix = document.getElementById("quiz-prefix");
const quizEingabe = document.getElementById("input-chat");

let quizModusAktiv = false;
let quizHinweis = null;   // Hinweis-Block im Chat, solange der Quiz-Modus an ist

// ---- Kleiner Helfer: HTML-Element erzeugen (Text immer sicher als textContent) ----
function quizElement(tag, klassen, text) {
  const element = document.createElement(tag);
  if (klassen) element.className = klassen;
  if (text !== undefined) element.textContent = text;
  return element;
}

// =============================================================================
// 1. Quiz-Modus an/aus
// =============================================================================
function setzeQuizModus(aktiv) {
  quizModusAktiv = aktiv;
  quizPraefix.hidden = !aktiv;
  quizEingabe.classList.toggle("quiz-mode", aktiv);
  quizEingabe.placeholder = aktiv
    ? "Wie soll dein Quiz aussehen? z. B. 5 Multiple-Choice-Fragen, mittel"
    : "Nachricht schreiben …";

  quizHinweis?.remove();
  quizHinweis = null;

  if (aktiv) {
    quizHinweis = erstelleQuizHinweis();
    document.getElementById("chat").appendChild(quizHinweis);
    quizHinweis.scrollIntoView({ block: "end" });
    quizEingabe.focus();
  }
}

// Hinweis-Block, der zeigt: "Hier entsteht gleich ein Quiz"
function erstelleQuizHinweis() {
  const aktiverChat = holeAktivenChat();
  const anzahl = aktiverChat ? verlaufFuerKi(aktiverChat.messages).length : 0;

  const block = quizElement("div", "quiz-block quiz-blockD quiz-pending");
  const kopf = quizElement("div", "quiz-head quiz-headD");
  kopf.appendChild(quizElement("span", "quiz-label quiz-labelD", "Quiz:"));
  kopf.appendChild(quizElement("span", "quiz-title", "Neues Quiz"));
  block.appendChild(kopf);

  const inhalt = quizElement("div", "quiz-body");
  inhalt.appendChild(quizElement("p", "quiz-meta quiz-metaD", `Vorlage: die ${anzahl} Nachrichten darüber`));
  inhalt.appendChild(quizElement("p", "quiz-hint quiz-hintD",
    "Beschreibe unten im Eingabefeld, wie dein Quiz aussehen soll – z. B. " +
    "„5 Multiple-Choice-Fragen, mittel“ oder „10 Wahr/Falsch-Fragen zu den Fachbegriffen“."));
  block.appendChild(inhalt);
  return block;
}

quizKnopf.addEventListener("click", () => {
  setzeQuizModus(!quizModusAktiv);
});

quizPraefix.addEventListener("click", () => {
  setzeQuizModus(false);
  quizEingabe.focus();
});

// Ruecktaste/Entf ganz vorne im Feld entfernt das "Quiz:" – der Text bleibt stehen.
// Escape beendet den Quiz-Modus ebenfalls.
quizEingabe.addEventListener("keydown", (event) => {
  if (!quizModusAktiv) return;
  const amAnfang = quizEingabe.selectionStart === 0 && quizEingabe.selectionEnd === 0;
  if ((amAnfang && event.key === "Backspace") || event.key === "Escape") {
    event.preventDefault();
    setzeQuizModus(false);
  }
});

// =============================================================================
// 2. Quiz erstellen lassen (wird von chat.js beim Absenden im Quiz-Modus aufgerufen)
// =============================================================================
async function starteQuiz(wunsch) {
  const aktiverChat = holeAktivenChat();
  if (!aktiverChat || antwortLaeuft) return;

  setzeQuizModus(false);
  quizEingabe.value = "";

  const quiz = {
    role: "quiz",
    status: "laedt",
    wunsch,
    vorlageBis: aktiverChat.messages.length,   // alles bis hierher ist die Vorlage
    daten: null,
    antworten: [],
    offen: true,
    fehler: "",
  };
  aktiverChat.messages.push(quiz);
  speichereChats();

  const block = erstelleQuizElement(quiz);
  document.getElementById("chat").appendChild(block);
  block.scrollIntoView({ block: "end" });

  await ladeQuiz(quiz, aktiverChat, block);
}

async function ladeQuiz(quiz, zugehoerigerChat, block) {
  quiz.status = "laedt";
  quiz.fehler = "";
  block = ersetzeQuizElement(block, quiz);
  setzeAntwortLaeuft(true);

  try {
    const antwort = await fetch("/api/quiz", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        verlauf: verlaufFuerKi(zugehoerigerChat.messages.slice(0, quiz.vorlageBis)),
        wunsch: quiz.wunsch,
      }),
    });
    const daten = await antwort.json().catch(() => ({}));
    if (!antwort.ok) throw new Error(daten.error || "Das Quiz konnte nicht erstellt werden.");

    quiz.daten = daten;
    quiz.antworten = [];
    quiz.loesungen = [];      // kommen erst vom Server, wenn eine Frage beantwortet wurde
    quiz.expErhalten = [];    // erhaltene EXP pro Frage (erster Versuch)
    quiz.status = "fertig";
  } catch (fehler) {
    quiz.status = "fehler";
    quiz.fehler = fehler.message;
  }

  speichereChats();
  setzeAntwortLaeuft(false);
  block = ersetzeQuizElement(block, quiz);
  block.scrollIntoView({ block: "nearest" });
  quizEingabe.focus();
}

// Altes Element durch eine frisch gezeichnete Version ersetzen
function ersetzeQuizElement(altesElement, quiz) {
  const neuesElement = erstelleQuizElement(quiz);
  altesElement.replaceWith(neuesElement);
  return neuesElement;
}

// =============================================================================
// 3. Quiz-Block zeichnen (auch beim Neuladen der Seite aus dem gespeicherten Chat)
// =============================================================================
// Zum Neuzeichnen: welches Element gehoert gerade zu welchem Quiz?
const quizBloecke = new WeakMap();
// Fragen, deren Antwort gerade beim Server geprueft wird, und Fehler pro Frage (nur im Speicher)
const quizWartet = new WeakMap();
const quizFrageFehler = new WeakMap();

function zeichneQuizNeu(quiz) {
  const aktuell = quizBloecke.get(quiz);
  if (aktuell?.isConnected) ersetzeQuizElement(aktuell, quiz);
}

// Loesung einer Frage: vom Server (neue Quizze) oder direkt aus den Daten (aeltere Quizze)
function loesung(quiz, index) {
  const vomServer = quiz.loesungen?.[index];
  if (vomServer) return vomServer;
  const frage = quiz.daten?.fragen?.[index];
  if (frage && Number.isInteger(frage.richtig)) {
    return { richtig: frage.richtig, erklaerung: frage.erklaerung || "" };
  }
  return null;
}

// Neue Quizze haben eine Kennung vom Server – nur dann gibt es EXP
function gibtExp(quiz) {
  return Boolean(quiz.daten?.id);
}

function zaehleRichtige(quiz) {
  if (!quiz.daten) return 0;
  return quiz.daten.fragen.filter((_, i) => {
    const l = loesung(quiz, i);
    return istBeantwortet(quiz, i) && l && quiz.antworten[i] === l.richtig;
  }).length;
}

function summeExp(quiz) {
  return (quiz.expErhalten || []).reduce((summe, wert) => summe + (wert || 0), 0);
}

// Eine Antwort waehlen. Neue Quizze fragen den Server, Wiederholungen und alte Quizze pruefen lokal.
async function beantworteQuizfrage(quiz, frageNr, antwortNr) {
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
  const fehlerListe = quizFrageFehler.get(quiz) || {};
  delete fehlerListe[frageNr];
  quizFrageFehler.set(quiz, fehlerListe);
  zeichneQuizNeu(quiz);

  try {
    const antwort = await fetch("/api/quiz/antwort", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: quiz.daten.id, frage: frageNr, antwort: antwortNr }),
    });
    const daten = await antwort.json().catch(() => ({}));
    if (!antwort.ok) throw new Error(daten.error || "Die Antwort konnte nicht geprüft werden.");

    quiz.loesungen = quiz.loesungen || [];
    quiz.expErhalten = quiz.expErhalten || [];
    quiz.loesungen[frageNr] = { richtig: daten.richtig, erklaerung: daten.erklaerung || "" };
    quiz.expErhalten[frageNr] = daten.exp || 0;
    quiz.antworten[frageNr] = antwortNr;

    if (daten.exp > 0) {
      zeigeExpAnimation({ awardedExp: daten.exp, questionExp: daten.exp, firstQuestionBonusExp: 0 });   // aus chat.js
      window.refreshProfileStats?.().catch((fehler) => console.error("Profil konnte nicht aktualisiert werden:", fehler));
    }
  } catch (fehler) {
    fehlerListe[frageNr] = fehler.message;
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
      ? quizElement("span", "quiz-exp-badge quiz-exp-badgeD is-earned", `+${erhalten} EXP erhalten`)
      : quizElement("span", "quiz-exp-badge quiz-exp-badgeD is-missed", "0 EXP");
  }
  const stufe = frage.schwierigkeit ? `${frage.schwierigkeit} · ` : "";
  const abzeichen = quizElement("span", `quiz-exp-badge quiz-exp-badgeD is-${frage.schwierigkeit || "mittel"}`,
    `${stufe}+${frage.exp} EXP`);
  abzeichen.title = "So viele EXP gibt es für eine richtige Antwort im ersten Versuch";
  return abzeichen;
}

function istBeantwortet(quiz, index) {
  return quiz.antworten[index] !== undefined && quiz.antworten[index] !== null;
}

function erstelleQuizElement(quiz) {
  // <details> kann man von Haus aus auf- und zuklappen
  const block = quizElement("details", "quiz-block quiz-blockD");
  quizBloecke.set(quiz, block);
  block.open = quiz.offen !== false;
  block.addEventListener("toggle", () => {
    quiz.offen = block.open;
    speichereChats();
  });

  // Kopfzeile (Klick darauf klappt auf/zu)
  const kopf = quizElement("summary", "quiz-head quiz-headD");
  kopf.appendChild(quizElement("span", "quiz-label quiz-labelD", "Quiz:"));
  kopf.appendChild(quizElement("span", "quiz-title", quiz.daten?.titel || quiz.wunsch));
  if (quiz.status === "fertig" && hatAntwortmoeglichkeiten(quiz)) {
    kopf.appendChild(quizElement("span", "quiz-score quiz-scoreD",
      `${zaehleRichtige(quiz)}/${quiz.daten.fragen.length}`));
  }
  block.appendChild(kopf);

  const inhalt = quizElement("div", "quiz-body");
  inhalt.appendChild(quizElement("p", "quiz-meta quiz-metaD", `Wunsch: ${quiz.wunsch}`));
  if (quiz.status === "fertig" && !gibtExp(quiz)) {
    inhalt.appendChild(quizElement("p", "quiz-meta quiz-metaD", "Für dieses ältere Quiz gibt es keine EXP."));
  }

  if (quiz.status === "laedt") {
    inhalt.appendChild(quizElement("p", "quiz-loading quiz-loadingD", "Das Quiz wird erstellt und geprüft …"));
  }

  if (quiz.status === "fehler") {
    inhalt.appendChild(quizElement("p", "quiz-error quiz-errorD", `Fehler: ${quiz.fehler}`));
    const nochmal = quizElement("button", "quiz-action quiz-actionD", "Nochmal versuchen");
    nochmal.type = "button";
    nochmal.addEventListener("click", () => {
      if (antwortLaeuft) return;
      const zugehoerigerChat = chats.find((eintrag) => eintrag.messages.includes(quiz));
      if (zugehoerigerChat) ladeQuiz(quiz, zugehoerigerChat, block);
    });
    inhalt.appendChild(nochmal);
  }

  if (quiz.status === "fertig" && !hatAntwortmoeglichkeiten(quiz)) {
    // Aeltere Quizze (vor der Korrektur gespeichert) koennen Fragen ohne Antworten enthalten
    inhalt.appendChild(quizElement("p", "quiz-error quiz-errorD",
      "Bei diesem Quiz fehlen Antwortmöglichkeiten. Erstelle es bitte neu."));
    const neu = quizElement("button", "quiz-action quiz-actionD", "Neu erstellen");
    neu.type = "button";
    neu.addEventListener("click", () => {
      if (antwortLaeuft) return;
      const zugehoerigerChat = chats.find((eintrag) => eintrag.messages.includes(quiz));
      if (zugehoerigerChat) ladeQuiz(quiz, zugehoerigerChat, block);
    });
    inhalt.appendChild(neu);
  } else if (quiz.status === "fertig") {
    zeichneQuizFragen(quiz, inhalt);
  }

  block.appendChild(inhalt);
  return block;
}

// Hat jede Frage mindestens zwei echte Antworten (nicht nur "A", "B", ...)?
function hatAntwortmoeglichkeiten(quiz) {
  const nurBuchstabe = /^\s*[a-f]\s*[).:]?\s*$/i;
  return Array.isArray(quiz.daten?.fragen) && quiz.daten.fragen.length > 0 &&
    quiz.daten.fragen.every((frage) =>
      Array.isArray(frage.optionen) &&
      frage.optionen.filter((o) => String(o).trim() && !nurBuchstabe.test(String(o))).length >= 2);
}

function zeichneQuizFragen(quiz, inhalt) {
  const fragen = quiz.daten.fragen;
  const wartet = quizWartet.get(quiz) || new Set();
  const fehlerListe = quizFrageFehler.get(quiz) || {};

  fragen.forEach((frage, i) => {
    const karte = quizElement("div", "quiz-question quiz-questionD");

    // Kopf der Frage: Text + EXP-Abzeichen
    const kopf = quizElement("div", "quiz-question-head");
    kopf.appendChild(quizElement("p", "quiz-question-text quiz-question-textD", `${i + 1}. ${frage.frage}`));
    const abzeichen = expAbzeichen(quiz, i);
    if (abzeichen) kopf.appendChild(abzeichen);
    karte.appendChild(kopf);

    const beantwortet = istBeantwortet(quiz, i);
    const gewaehlt = quiz.antworten[i];
    const l = beantwortet ? loesung(quiz, i) : null;
    const wirdGeprueft = wartet.has(i);

    frage.optionen.forEach((option, j) => {
      const knopf = quizElement("button", "quiz-option quiz-optionD", option);
      knopf.type = "button";
      if (beantwortet && l) {
        knopf.disabled = true;
        if (j === l.richtig) knopf.classList.add("is-correct");
        else if (j === gewaehlt) knopf.classList.add("is-wrong");
      } else if (wirdGeprueft) {
        knopf.disabled = true;
      } else {
        knopf.addEventListener("click", () => beantworteQuizfrage(quiz, i, j));
      }
      karte.appendChild(knopf);
    });

    if (wirdGeprueft) {
      karte.appendChild(quizElement("p", "quiz-loading quiz-loadingD", "Antwort wird geprüft …"));
    }
    if (fehlerListe[i]) {
      karte.appendChild(quizElement("p", "quiz-error quiz-errorD", `Fehler: ${fehlerListe[i]} Klicke erneut auf eine Antwort.`));
    }
    if (beantwortet && l) {
      const richtig = gewaehlt === l.richtig;
      karte.appendChild(quizElement(
        "p",
        `quiz-explanation quiz-explanationD ${richtig ? "is-correct" : "is-wrong"}`,
        `${richtig ? "✔ Richtig!" : "✘ Leider falsch."} ${l.erklaerung}`.trim(),
      ));
    }
    inhalt.appendChild(karte);
  });

  // Alles beantwortet? -> Ergebnis (mit EXP) + "Nochmal spielen"
  if (fragen.every((_, i) => istBeantwortet(quiz, i))) {
    const ergebnis = quizElement("div", "quiz-result quiz-resultD");
    const exp = gibtExp(quiz) ? ` · +${summeExp(quiz)} EXP erhalten` : "";
    ergebnis.appendChild(quizElement("span", "", `Ergebnis: ${zaehleRichtige(quiz)} von ${fragen.length} richtig${exp}`));
    const nochmal = quizElement("button", "quiz-action quiz-actionD", "Nochmal spielen");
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
