/* Spiel-Modus: Nach jeder Frage muss ein Wartespiel (Flappy, Snake, Quiz)
   geschafft werden, während die Antwort im Hintergrund schon geschrieben wird.
   Erst wenn beides fertig ist, erscheint die Antwort (und die EXP dafür).
   Die Spiele stehen in js/spiele.js. */

import { holeAntwort } from "./api.js";
import {
  chat, feld, zeigeAntwort, zeige, zeigeFehler, fertig, scrolleNachUnten,
  antwortAbschliessen, fehlerAbschliessen, setzeSender
} from "./chat.js";
import { verlaufFuerKi } from "./speicher.js";
import { SPIELE } from "./spiele.js";

let aktiv = null; // laufendes Spiel: { ueberspringen(), abbrechen() }

// Wie schwer ist die Frage? Ergibt die Zielpunkte (mindestens 3, höchstens 12).
function komplexitaet(frage) {
  const woerter = frage.trim().split(/\s+/).length;
  let punkte = 3 + Math.floor(woerter / 5);
  if (/(erkl[aä]r|warum|weshalb|wieso|wie funktioniert|vergleich|unterschied|ursache|geschichte|auswirkung|bedeutung|zusammenhang|entwickl|folgen)/i.test(frage)) punkte += 2;
  if ((frage.match(/\?/g) || []).length > 1) punkte += 1;
  return Math.max(3, Math.min(punkte, 12));
}

function schwierigkeit(ziel) {
  if (ziel <= 3) return "leichte Frage";
  if (ziel <= 6) return "mittelschwere Frage";
  return "schwierige Frage";
}

// Spiel wählen: das im Dropdown eingestellte, sonst zufällig
function waehleSpiel() {
  const id = document.documentElement.dataset.spiel;
  return SPIELE.find(s => s.id === id) || SPIELE[Math.floor(Math.random() * SPIELE.length)];
}

function baueSpielKarte(ziel, spiel) {
  const zeile = document.createElement("div");
  zeile.className = "row bot spiel";

  const avatar = document.createElement("div");
  avatar.className = "avatar";
  avatar.setAttribute("aria-hidden", "true");
  avatar.textContent = "W";
  zeile.appendChild(avatar);

  const karte = document.createElement("div");
  karte.className = "spielkarte";
  karte.innerHTML =
    '<div class="spiel-kopf"><strong>Spiel-Modus: ' + spiel.name + '</strong><span class="spiel-punkte">0 / ' + ziel + '</span></div>' +
    '<p class="spiel-hinweis">' + spiel.hinweis(ziel, schwierigkeit(ziel)) + '</p>' +
    '<div class="spiel-buehne"></div>' +
    '<p class="spiel-status"></p>';
  zeile.appendChild(karte);

  chat.appendChild(zeile);
  scrolleNachUnten();
  return {
    zeile,
    buehne: karte.querySelector(".spiel-buehne"),
    punkte: karte.querySelector(".spiel-punkte"),
    status: karte.querySelector(".spiel-status")
  };
}

function sendeMitSpiel(c) {
  const frage = c.messages[c.messages.length - 1].content;
  const spielDef = waehleSpiel();
  const punkte = komplexitaet(frage);
  const ziel = spielDef.zielFuer ? spielDef.zielFuer(punkte) : punkte;

  feld.disabled = true;
  feld.blur();

  const karte = baueSpielKarte(ziel, spielDef);
  let erg = null, fehler = null, geladen = false, geschafft = false, beendet = false;

  const spiel = spielDef.starte(karte.buehne, ziel, {
    onScore: s => { karte.punkte.textContent = s + " / " + ziel; },
    onGoal: () => { geschafft = true; pruefe(); }
  });

  function status() {
    karte.status.classList.toggle("bereit", geladen);
    if (geschafft && !geladen) karte.status.textContent = "Geschafft! Die Antwort wird noch fertig geschrieben …";
    else if (geladen) karte.status.textContent = "Die Antwort ist fertig. Schaffe das Spiel, dann bekommst du sie sofort.";
    else karte.status.textContent = "Die Antwort wird im Hintergrund schon geschrieben …";
  }

  function zeigeErgebnis() {
    if (beendet) return;
    beendet = true;
    spiel.stop();
    karte.zeile.remove();
    aktiv = null;
    if (fehler) {
      if (fehler.teilantwort) zeigeAntwort(fehler.teilantwort, fehler.quellen);
      zeigeFehler(zeige("", "bot"), fehler);
      fehlerAbschliessen(c, fehler);
    } else {
      zeigeAntwort(erg.antwort, erg.quellen);
      antwortAbschliessen(c, erg);
    }
    fertig();
  }

  function pruefe() {
    if (fehler || (geladen && geschafft)) zeigeErgebnis();
    else status();
  }

  aktiv = {
    ueberspringen() { geschafft = true; pruefe(); },
    abbrechen() { spiel.stop(); }
  };

  status();
  // Die Antwort wird still gesammelt (kein onDelta) und erst nach dem Spiel gezeigt
  holeAntwort(verlaufFuerKi(c.messages), { wiki: document.documentElement.dataset.wiki !== "aus" })
    .then(a => { erg = a; geladen = true; pruefe(); })
    .catch(e => { fehler = e; pruefe(); });
}

/* Schalter im Header ------------------------------------------ */

export function initSpielModus(knopf) {
  let an = false;

  function setze(neu) {
    an = neu;
    knopf.setAttribute("aria-pressed", String(an));
    try { localStorage.setItem("spielmodus", an ? "an" : "aus"); } catch (e) {}
    setzeSender(an ? sendeMitSpiel : null);
    // Wird der Modus mitten im Spiel ausgeschaltet, gibt es die Antwort sofort
    if (!an && aktiv) aktiv.ueberspringen();
  }

  knopf.addEventListener("click", () => setze(!an));
  try { setze(localStorage.getItem("spielmodus") === "an"); } catch (e) { setze(false); }
}
