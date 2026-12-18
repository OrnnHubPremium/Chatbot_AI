/* Kommunikation mit dem Flask-Backend. */

async function jsonOderFehler(res, standardText) {
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.error || standardText + " (HTTP " + res.status + ")");
  return d;
}

/* Antwort holen. Der Server streamt Zeilen (JSON):
     {"quellen": [...]}  {"delta": "Text"}  {"done": true, "belohnung": {...}}  {"error": "..."}
   onDelta(text) wird für jedes Stück aufgerufen (kann weggelassen werden – dann wird still gesammelt).
   Ergebnis: { antwort, quellen, belohnung }. Bei einem Abbruch mitten in der Antwort
   hängt am Fehler das, was schon da war (fehler.teilantwort). */
export async function holeAntwort(verlauf, { wiki = true, onDelta } = {}) {
  const res = await fetch("/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ verlauf, wiki })
  });
  if (!res.ok) {
    const d = await res.json().catch(() => ({}));
    throw new Error(d.error || "HTTP " + res.status);
  }
  if (!res.body) throw new Error("Der Browser unterstützt das Antwort-Streaming nicht.");

  const erg = { antwort: "", quellen: [], belohnung: null };
  let streamFehler = null;

  const verarbeite = zeile => {
    if (!zeile.trim()) return;
    const d = JSON.parse(zeile);
    if (d.quellen) erg.quellen = d.quellen;
    if (d.delta) { erg.antwort += d.delta; onDelta?.(d.delta, erg.antwort); }
    if (d.error) streamFehler = d.error;
    if (d.belohnung) erg.belohnung = d.belohnung;
  };

  const leser = res.body.getReader();
  const dekoder = new TextDecoder();
  let rest = "";
  while (true) {
    const { value, done } = await leser.read();
    rest += dekoder.decode(value || new Uint8Array(), { stream: !done });
    const zeilen = rest.split("\n");
    rest = zeilen.pop() || "";
    zeilen.forEach(verarbeite);
    if (done) break;
  }
  if (rest.trim()) verarbeite(rest);

  if (streamFehler) {
    const f = new Error(streamFehler);
    f.teilantwort = erg.antwort;
    f.quellen = erg.quellen;
    throw f;
  }
  if (!erg.antwort) throw new Error("Der Assistent hat eine leere Antwort gesendet.");
  return erg;
}

/* Profil und Statistik */
export const holeStats = () => fetch("/api/stats").then(r => jsonOderFehler(r, "Statistik konnte nicht geladen werden"));
export const holeProfil = () => fetch("/api/profile").then(r => jsonOderFehler(r, "Profil konnte nicht geladen werden"));

/* Quiz */
export function erstelleQuiz(verlauf, wunsch) {
  return fetch("/api/quiz", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ verlauf, wunsch })
  }).then(r => jsonOderFehler(r, "Das Quiz konnte nicht erstellt werden"));
}

export function pruefeQuizAntwort(id, frage, antwort) {
  return fetch("/api/quiz/antwort", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, frage, antwort })
  }).then(r => jsonOderFehler(r, "Die Antwort konnte nicht geprüft werden"));
}

/* Shop und Inventar (der Server prüft Preis, Guthaben und Besitz) */
function postProfil(url, id) {
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id })
  }).then(r => jsonOderFehler(r, "Die Aktion hat nicht geklappt"));
}
export const kaufeSkin = id => postProfil("/api/shop/kaufen", id);
export const waehleSkin = id => postProfil("/api/inventar/skin", id);

export const gibGeld = betrag => fetch("/api/geld/geben", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ betrag })
}).then(r => jsonOderFehler(r, "Das Geld konnte nicht gutgeschrieben werden"));
