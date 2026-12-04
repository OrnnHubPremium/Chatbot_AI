/* =============================================================
   Register der Wartespiele (Spiel-Modus).

   Neues Spiel hinzufügen:
   1. js/<name>.js anlegen mit  starte(buehne, ziel, cb)  →  { stop() }
      - buehne = Element, in das das Spiel gezeichnet wird
      - ziel   = Zielpunkte (aus der Fragen-Komplexität)
      - cb.onScore(punkte) meldet den Stand, cb.onGoal() = geschafft
   2. unten einen Eintrag ergänzen. Das Dropdown "Spiel" füllt sich automatisch.

   zielFuer (optional) = eigenes Ziel statt der Komplexitäts-Punkte
   ============================================================= */

import { starteFlappy } from "./flappy.js";
import { starteSnake } from "./snake.js";
import { starteQuiz } from "./quiz.js";

// Für Spiele, die auf ein <canvas> zeichnen
function mitCanvas(start, beschreibung) {
  return (buehne, ziel, cb) => {
    const canvas = document.createElement("canvas");
    canvas.className = "spiel-canvas";
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", beschreibung);
    buehne.appendChild(canvas);
    return start(canvas, ziel, cb);
  };
}

export const SPIELE = [
  {
    id: "flappy",
    name: "Flappy Bird",
    hinweis: (ziel, schwer) =>
      "Erreiche <b>" + ziel + " Punkte</b> in einem Durchlauf (" + schwer + "). Stirbst du, geht es wieder bei 0 los.",
    starte: mitCanvas(starteFlappy, "Flappy-Spiel: Tippen oder Leertaste zum Flattern")
  },
  {
    id: "snake",
    name: "Snake",
    hinweis: (ziel, schwer) =>
      "Sammle <b>" + ziel + " Äpfel</b> in einem Durchlauf (" + schwer + "). Stößt du an, geht es wieder bei 0 los.",
    starte: mitCanvas(starteSnake, "Snake-Spiel: Pfeiltasten oder Wischen zum Lenken")
  },
  {
    id: "quiz",
    name: "Quiz",
    zielFuer: () => 1,
    hinweis: () => "Beantworte eine Frage richtig, dann bekommst du die Antwort.",
    starte: starteQuiz
  }
];
