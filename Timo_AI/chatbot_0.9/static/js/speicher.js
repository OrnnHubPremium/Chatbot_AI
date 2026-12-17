/* Zentraler Zustand: Chats und Ordner (im Browser gespeichert) plus kleine Ereignisse,
   damit Seitenleiste, Chat und Quiz sich gegenseitig nicht direkt kennen müssen.

   Ereignisse (bus):
     "liste"       Chats oder Ordner haben sich geändert  -> Seitenleiste neu zeichnen
     "aktiv"       ein anderer Chat ist offen              -> Chatfenster neu zeichnen
     "nachrichten" im offenen Chat kam etwas dazu          -> z. B. Quiz-Knopf prüfen
     "laeuft"      eine Antwort/ein Quiz wird gerade erzeugt

   Die Schlüssel heißen noch "simple-ki-…", damit vorhandene Chats und Ordner aus
   simple-ki (gleiche Adresse localhost:5000) einfach weiterleben. */

const CHATS_SCHLUESSEL = "simple-ki-chats";
const ORDNER_SCHLUESSEL = "simple-ki-folders";
export const MAX_CHAT_TITEL = 60;
export const MAX_ORDNER_NAME = 40;

export const bus = new EventTarget();
export const melde = name => bus.dispatchEvent(new Event(name));
export const bei = (name, fn) => bus.addEventListener(name, fn);

/* Laden / Speichern --------------------------------------------- */

function ladeChats() {
  try {
    const roh = JSON.parse(localStorage.getItem(CHATS_SCHLUESSEL) || "[]");
    if (!Array.isArray(roh)) return [];
    const chats = roh.filter(c => c && typeof c.id === "string" && Array.isArray(c.messages) && c.messages.length > 0);
    // Ein Quiz, das beim Schließen der Seite noch erstellt wurde, als unterbrochen markieren
    for (const c of chats) {
      for (const n of c.messages) {
        if (n.role === "quiz" && n.status === "laedt") { n.status = "fehler"; n.fehler = "Unterbrochen."; }
      }
    }
    return chats;
  } catch {
    return [];
  }
}

function ladeOrdner() {
  try {
    const roh = JSON.parse(localStorage.getItem(ORDNER_SCHLUESSEL) || "[]");
    if (!Array.isArray(roh)) return [];
    return roh
      .filter(o => o && typeof o.id === "string" && typeof o.name === "string")
      .map(o => ({ id: o.id, name: o.name.slice(0, MAX_ORDNER_NAME), offen: o.offen !== false }));
  } catch {
    return [];
  }
}

export const zustand = {
  chats: ladeChats(),
  ordner: ladeOrdner(),
  aktivId: null,      // null = der noch leere "Entwurf" ist offen
  entwurf: null,
  laeuft: false       // true, solange die KI antwortet oder ein Quiz erstellt wird
};
zustand.aktivId = zustand.chats[0]?.id || null;

export function speichereChats() {
  try { localStorage.setItem(CHATS_SCHLUESSEL, JSON.stringify(zustand.chats)); }
  catch (e) { console.warn("Chats konnten nicht lokal gespeichert werden.", e); }
}

export function speichereOrdner() {
  try { localStorage.setItem(ORDNER_SCHLUESSEL, JSON.stringify(zustand.ordner)); }
  catch (e) { console.warn("Ordner konnten nicht lokal gespeichert werden.", e); }
}

export function neueId() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/* Chats ---------------------------------------------------------- */

export function aktiverChat() {
  if (zustand.aktivId === null) return zustand.entwurf;
  return zustand.chats.find(c => c.id === zustand.aktivId) || null;
}

export function starteNeuenChat() {
  if (zustand.laeuft) return;
  zustand.entwurf = { id: null, title: "Neuer Chat", messages: [] };
  zustand.aktivId = null;
  melde("aktiv");
  melde("liste");
}

export function waehleChat(id) {
  if (zustand.laeuft) return;
  zustand.aktivId = id;
  melde("aktiv");
  melde("liste");
}

// Beim ersten Absenden wird aus dem Entwurf ein echter, gespeicherter Chat
export function sichereAktivenChat() {
  const chat = aktiverChat();
  if (chat && zustand.aktivId === null) {
    chat.id = neueId();
    zustand.aktivId = chat.id;
    zustand.chats.unshift(chat);
    zustand.entwurf = null;
  }
  return chat;
}

export function loescheChat(chat) {
  if (zustand.laeuft && chat.id === zustand.aktivId) return;
  zustand.chats = zustand.chats.filter(c => c !== chat);
  speichereChats();
  if (chat.id === zustand.aktivId) starteNeuenChat();
  else melde("liste");
}

export function setzeLaeuft(laeuft) {
  zustand.laeuft = laeuft;
  melde("laeuft");
  melde("liste");   // Einträge in der Seitenleiste sperren/entsperren
}

// Verlauf fürs Modell: nur Fragen und Antworten.
// Weggelassen werden Fehlermeldungen, Quiz-Blöcke und Fragen, auf die nur ein Fehler kam
// (sonst stünden zwei Fragen ohne Antwort hintereinander).
export function verlaufFuerKi(nachrichten) {
  return nachrichten
    .filter((n, i) => {
      if (n.role !== "user" && n.role !== "assistant") return false;
      return !(n.role === "user" && nachrichten[i + 1]?.role === "error");
    })
    .map(n => ({ role: n.role, content: n.content }));
}

/* Ordner --------------------------------------------------------- */

export const findeOrdner = id => zustand.ordner.find(o => o.id === id) || null;
export const ordnerVonChat = chat => findeOrdner(chat.folderId);

export function legeOrdnerAn(name) {
  const sauber = name.trim().slice(0, MAX_ORDNER_NAME);
  if (!sauber) return false;
  zustand.ordner.push({ id: neueId(), name: sauber, offen: true });
  speichereOrdner();
  melde("liste");
  return true;
}

export function benenneOrdnerUm(ordner, name) {
  const sauber = name.trim().slice(0, MAX_ORDNER_NAME);
  if (sauber) { ordner.name = sauber; speichereOrdner(); }
  melde("liste");
}

export function schalteOrdner(ordner) {
  ordner.offen = !ordner.offen;
  speichereOrdner();
  melde("liste");
}

// Beim Löschen eines Ordners bleiben seine Chats erhalten
export function loescheOrdner(ordner) {
  for (const c of zustand.chats) if (c.folderId === ordner.id) delete c.folderId;
  zustand.ordner = zustand.ordner.filter(o => o !== ordner);
  speichereOrdner();
  speichereChats();
  melde("liste");
}

export function verschiebeChat(chat, zielOrdnerId) {
  const ziel = zielOrdnerId && findeOrdner(zielOrdnerId);
  if (ziel) {
    chat.folderId = ziel.id;
    ziel.offen = true;   // Ziel aufklappen, damit man den Chat sieht
    speichereOrdner();
  } else {
    delete chat.folderId;
  }
  speichereChats();
  melde("liste");
}

export function benenneChatUm(chat, titel) {
  const sauber = titel.trim().slice(0, MAX_CHAT_TITEL);
  if (sauber) { chat.title = sauber; speichereChats(); }
  melde("liste");
}
