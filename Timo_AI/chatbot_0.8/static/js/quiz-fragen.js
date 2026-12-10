/* Fragen für das Quiz-Wartespiel (provisorisch, jederzeit erweiterbar).
   antworten = Antwortmöglichkeiten (werden beim Anzeigen gemischt)
   richtig   = Position der richtigen Antwort in "antworten" (0 = erste) */

export const FRAGEN = [
  { frage: "Wie heißt die Hauptstadt von Australien?",
    antworten: ["Canberra", "Sydney", "Melbourne", "Perth"], richtig: 0 },
  { frage: "Welcher Planet ist der Sonne am nächsten?",
    antworten: ["Merkur", "Venus", "Mars", "Erde"], richtig: 0 },
  { frage: "Wie viele Bundesländer hat Deutschland?",
    antworten: ["16", "12", "14", "18"], richtig: 0 },
  { frage: "Wer schrieb das Drama „Faust“?",
    antworten: ["Johann Wolfgang von Goethe", "Friedrich Schiller", "Thomas Mann", "Bertolt Brecht"], richtig: 0 },
  { frage: "Welches chemische Symbol hat Gold?",
    antworten: ["Au", "Ag", "Go", "Gd"], richtig: 0 }
];
