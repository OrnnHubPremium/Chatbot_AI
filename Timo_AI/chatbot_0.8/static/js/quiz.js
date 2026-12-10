/* Quiz-Wartespiel: eine zufällige Frage. Richtig = geschafft,
   falsch = nach kurzer Pause kommt eine neue Frage. */

import { FRAGEN } from "./quiz-fragen.js";

function mischen(liste) {
  for (let i = liste.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [liste[i], liste[j]] = [liste[j], liste[i]];
  }
  return liste;
}

export function starteQuiz(buehne, ziel, cb) {
  let letzte = -1, timer = 0, gestoppt = false, gesperrt = false;

  const box = document.createElement("div");
  box.className = "quiz";
  const frageEl = document.createElement("p");
  frageEl.className = "quiz-frage";
  // Die Antwort-Buttons liegen in .vorschlaege, damit jedes Design sie passend gestaltet
  const liste = document.createElement("div");
  liste.className = "vorschlaege quiz-antworten";
  const rueck = document.createElement("p");
  rueck.className = "quiz-rueckmeldung";
  rueck.setAttribute("aria-live", "polite");
  box.append(frageEl, liste, rueck);
  buehne.appendChild(box);

  function neueFrage() {
    let i;
    do { i = Math.floor(Math.random() * FRAGEN.length); } while (FRAGEN.length > 1 && i === letzte);
    letzte = i;
    const f = FRAGEN[i];

    frageEl.textContent = f.frage;
    rueck.textContent = "";
    liste.replaceChildren();
    gesperrt = false;

    const eintraege = mischen(f.antworten.map((text, idx) => ({ text, richtig: idx === f.richtig })));
    for (const e of eintraege) {
      e.knopf = document.createElement("button");
      e.knopf.type = "button";
      e.knopf.textContent = e.text;
      e.knopf.addEventListener("click", () => antworte(e, eintraege));
      liste.appendChild(e.knopf);
    }
  }

  function antworte(gewaehlt, eintraege) {
    if (gesperrt || gestoppt) return;
    gesperrt = true;
    eintraege.forEach(e => { e.knopf.disabled = true; });

    if (gewaehlt.richtig) {
      gewaehlt.knopf.classList.add("richtig");
      rueck.textContent = "Richtig!";
      cb.onScore(1);
      timer = setTimeout(() => { if (!gestoppt) cb.onGoal(); }, 700);
    } else {
      gewaehlt.knopf.classList.add("falsch");
      eintraege.find(e => e.richtig).knopf.classList.add("richtig");
      rueck.textContent = "Leider falsch – gleich kommt eine neue Frage.";
      timer = setTimeout(() => { if (!gestoppt) neueFrage(); }, 1800);
    }
  }

  cb.onScore(0);
  neueFrage();

  return {
    stop() {
      gestoppt = true;
      clearTimeout(timer);
    }
  };
}
