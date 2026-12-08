// Simple KI: Chat-Sitzungen und Nachrichten im Browser verwalten.
// Das Quiz steht in quiz.js, die Ordner in ordner.js (beide werden vor dieser Datei geladen).

const chat = document.getElementById("chat");
const formular = document.getElementById("formular");
const eingabe = document.getElementById("input-chat");
const knopf = document.getElementById("btn-send");
const chatListe = document.getElementById("chat-list");
const neuerChatKnopf = document.getElementById("new-chat");
const seitenleisteNeuerChat = document.getElementById("chat-sidebar");
const seitenleistenTasteNeuerChat = document.getElementById("chat-sidebar-toggle");
const chatSpeicherSchluessel = "simple-ki-chats";

// true, solange die KI antwortet oder ein Quiz erstellt wird. Dann sind Senden,
// Quiz, Chatwechsel und "Neuer Chat" gesperrt, damit nichts im falschen Chat landet.
// (Steht bewusst ganz oben: Variablen muessen angelegt sein, bevor sie benutzt werden.)
let antwortLaeuft = false;

// Chat-Menue (⋯) in der Seitenleiste
const MAX_CHAT_TITEL = 60;
let offenesChatMenue = null;   // { knopf, menue, chatEintrag } – das gerade offene Menue

function holeUsername() {
  return document.querySelector(".profile-name")?.textContent.trim() || "Username";
}

function ladeChats() {
  try {
    const gespeicherteChats = JSON.parse(localStorage.getItem(chatSpeicherSchluessel) || "[]");
    if (!Array.isArray(gespeicherteChats)) return [];
    const gueltigeChats = gespeicherteChats.filter((eintrag) => eintrag && typeof eintrag.id === "string" && Array.isArray(eintrag.messages) && eintrag.messages.length > 0);

    // Ein Quiz, das beim Schliessen der Seite noch erstellt wurde, als unterbrochen markieren
    gueltigeChats.forEach((eintrag) => {
      eintrag.messages.forEach((nachricht) => {
        if (nachricht.role === "quiz" && nachricht.status === "laedt") {
          nachricht.status = "fehler";
          nachricht.fehler = "Unterbrochen.";
        }
      });
    });
    return gueltigeChats;
  } catch {
    return [];
  }
}

let chats = ladeChats();
let aktiverChatId = chats[0]?.id || null;
let entwurfsChat = null;

function speichereChats() {
  try {
    localStorage.setItem(chatSpeicherSchluessel, JSON.stringify(chats));
  } catch (fehler) {
    console.warn("Chats konnten nicht lokal gespeichert werden.", fehler);
  }
}

function starteNeuenChat() {
  setzeQuizModus(false);
  entwurfsChat = {
    id: null,
    title: "Neuer Chat",
    messages: [],
  };
  aktiverChatId = null;
  zeichneChatListe();
  zeichneAktivenChat();
  eingabe.focus();
}

function holeAktivenChat() {
  if (aktiverChatId === null) return entwurfsChat;
  return chats.find((eintrag) => eintrag.id === aktiverChatId);
}

// Seitenleiste neu zeichnen: oben die Ordner (aus ordner.js), darunter die Chats ohne Ordner
function zeichneChatListe() {
  zeichneOrdnerListe();   // aus ordner.js
  chatListe.replaceChildren();

  const ohneOrdner = chats.filter((eintrag) => !ordnerVonChat(eintrag));
  if (ohneOrdner.length === 0 && chats.length > 0) {
    const hinweis = document.createElement("p");
    hinweis.className = "sidebar-empty sidebar-emptyD";
    hinweis.textContent = "Alle Chats liegen in Ordnern.";
    chatListe.appendChild(hinweis);
  }
  ohneOrdner.forEach((eintrag) => chatListe.appendChild(erstelleChatZeile(eintrag)));
}

// Eine Zeile in der Seitenleiste: Chat-Titel + ⋯-Knopf fuer das Chat-Menue
function erstelleChatZeile(eintrag) {
  const zeile = document.createElement("div");
  zeile.className = "chat-list-row";
  zeile.dataset.chatId = eintrag.id;

  const listenEintrag = document.createElement("button");
  listenEintrag.type = "button";
  listenEintrag.className = "chat-list-item";
  listenEintrag.textContent = eintrag.title || "Neuer Chat";
  listenEintrag.title = eintrag.title || "Neuer Chat";
  listenEintrag.setAttribute("aria-current", eintrag.id === aktiverChatId ? "page" : "false");
  listenEintrag.classList.toggle("is-active", eintrag.id === aktiverChatId);
  listenEintrag.disabled = antwortLaeuft;
  listenEintrag.addEventListener("click", () => {
    if (antwortLaeuft) return;
    setzeQuizModus(false);
    aktiverChatId = eintrag.id;
    zeichneChatListe();
    zeichneAktivenChat();
    eingabe.focus();
  });
  zeile.appendChild(listenEintrag);

  const menueKnopf = document.createElement("button");
  menueKnopf.type = "button";
  menueKnopf.className = "chat-menu-btn chat-menu-btnD";
  menueKnopf.textContent = "⋯";
  menueKnopf.title = "Optionen";
  menueKnopf.setAttribute("aria-label", `Optionen für „${eintrag.title || "Neuer Chat"}“`);
  menueKnopf.setAttribute("aria-haspopup", "menu");
  menueKnopf.setAttribute("aria-expanded", "false");
  menueKnopf.addEventListener("click", () => oeffneChatMenue(eintrag, menueKnopf));
  zeile.appendChild(menueKnopf);

  machZiehbar(zeile, eintrag);   // aus ordner.js
  return zeile;
}

// =============================================================================
// Chat-Menue (⋯): Umbenennen | In Ordner verschieben › | Chat loeschen
// =============================================================================
function schliesseChatMenue() {
  if (!offenesChatMenue) return;
  offenesChatMenue.knopf.setAttribute("aria-expanded", "false");
  offenesChatMenue.menue.remove();
  offenesChatMenue = null;
}

function menuePunkt(text, klassen = "") {
  const punkt = document.createElement("button");
  punkt.type = "button";
  punkt.className = `chat-menu-item chat-menu-itemD ${klassen}`.trim();
  punkt.setAttribute("role", "menuitem");
  punkt.textContent = text;
  return punkt;
}

function oeffneChatMenue(chatEintrag, knopf) {
  const warSchonOffen = offenesChatMenue?.knopf === knopf;
  schliesseChatMenue();
  if (warSchonOffen) return;

  const menue = document.createElement("div");
  menue.className = "chat-menu chat-menuD";
  menue.setAttribute("role", "menu");
  menue.setAttribute("aria-label", `Optionen für „${chatEintrag.title || "Neuer Chat"}“`);

  knopf.setAttribute("aria-expanded", "true");
  knopf.closest(".chat-list-row").appendChild(menue);
  offenesChatMenue = { knopf, menue, chatEintrag };

  zeigeHauptmenue();
  richteMenueAus(menue);

  // Pfeiltasten, Escape und "zurueck" per Tastatur
  menue.addEventListener("keydown", (event) => {
    const punkte = [...menue.querySelectorAll(".chat-menu-item:not(:disabled)")];
    const index = punkte.indexOf(document.activeElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      punkte[(index + 1) % punkte.length]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      punkte[(index - 1 + punkte.length) % punkte.length]?.focus();
    } else if (event.key === "ArrowLeft" && menue.dataset.ebene === "ordner") {
      event.preventDefault();
      zeigeHauptmenue();
    } else if (event.key === "Escape") {
      event.stopPropagation();   // sonst schliesst Escape die ganze Seitenleiste
      if (menue.dataset.ebene === "ordner") {
        zeigeHauptmenue();
      } else {
        schliesseChatMenue();
        knopf.focus();
      }
    }
  });
}

// Ebene 1: die drei Optionen
function zeigeHauptmenue() {
  const { menue, chatEintrag, knopf } = offenesChatMenue;
  menue.dataset.ebene = "haupt";
  menue.replaceChildren();

  const umbenennen = menuePunkt("✎  Chat umbenennen");
  umbenennen.addEventListener("click", () => {
    schliesseChatMenue();
    starteChatUmbenennen(chatEintrag, knopf.closest(".chat-list-row"));
  });
  menue.appendChild(umbenennen);

  const verschieben = menuePunkt("📁  In Ordner verschieben", "has-submenu");
  verschieben.setAttribute("aria-haspopup", "menu");
  verschieben.addEventListener("click", zeigeOrdnerAuswahl);
  verschieben.addEventListener("keydown", (event) => {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      zeigeOrdnerAuswahl();
    }
  });
  menue.appendChild(verschieben);

  const trenner = document.createElement("div");
  trenner.className = "chat-menu-sep chat-menu-sepD";
  trenner.setAttribute("role", "separator");
  menue.appendChild(trenner);

  // Loeschen: erst nachfragen (Fenster in der Bildschirmmitte, siehe script.js)
  const loeschen = menuePunkt("🗑  Chat löschen", "is-danger");
  const gesperrt = antwortLaeuft && chatEintrag.id === aktiverChatId;
  if (gesperrt) {
    loeschen.disabled = true;
    loeschen.title = "Geht erst, wenn die Antwort fertig ist";
  }
  loeschen.addEventListener("click", () => {
    schliesseChatMenue();
    frageUndLoescheChat(chatEintrag);
  });
  menue.appendChild(loeschen);

  menue.querySelector(".chat-menu-item:not(:disabled)")?.focus();
}

// Ebene 2: in welchen Ordner?
function zeigeOrdnerAuswahl() {
  const { menue, chatEintrag } = offenesChatMenue;
  menue.dataset.ebene = "ordner";
  menue.replaceChildren();

  const zurueck = menuePunkt("‹  In Ordner verschieben", "chat-menu-back");
  zurueck.setAttribute("aria-label", "Zurück");
  zurueck.addEventListener("click", zeigeHauptmenue);
  menue.appendChild(zurueck);

  const aktuellerOrdner = ordnerVonChat(chatEintrag)?.id || null;   // aus ordner.js
  const ziele = [
    ...alleOrdner().map((o) => ({ id: o.id, name: `📁  ${o.name}` })),   // aus ordner.js
    { id: null, name: "Ohne Ordner" },
  ];
  ziele.forEach((ziel) => {
    const punkt = menuePunkt(ziel.name);
    if (ziel.id === aktuellerOrdner) {
      punkt.classList.add("is-current");
      punkt.setAttribute("aria-current", "true");
    }
    punkt.addEventListener("click", () => verschiebeChat(chatEintrag, ziel.id));   // aus ordner.js
    menue.appendChild(punkt);
  });

  const trenner = document.createElement("div");
  trenner.className = "chat-menu-sep chat-menu-sepD";
  trenner.setAttribute("role", "separator");
  menue.appendChild(trenner);

  const neu = menuePunkt("＋  Neuer Ordner");
  neu.addEventListener("click", () => {
    schliesseChatMenue();
    setzeOrdnerFormular(true);   // aus ordner.js
  });
  menue.appendChild(neu);

  richteMenueAus(menue);
  (menue.querySelector(".chat-menu-item.is-current") || menue.querySelectorAll(".chat-menu-item")[1])?.focus();
}

// Wenn unten kein Platz ist, klappt das Menue nach oben auf
function richteMenueAus(menue) {
  menue.classList.remove("opens-up");
  const bereich = menue.closest(".sidebar-scroll")?.getBoundingClientRect();
  if (bereich && menue.getBoundingClientRect().bottom > bereich.bottom) {
    menue.classList.add("opens-up");
  }
}

// Klick ausserhalb schliesst das Menue
document.addEventListener("click", (event) => {
  if (!offenesChatMenue) return;
  const pfad = event.composedPath();
  if (!pfad.includes(offenesChatMenue.menue) && !pfad.includes(offenesChatMenue.knopf)) {
    schliesseChatMenue();
  }
});

// Chat umbenennen: Titel wird zum Eingabefeld (Enter = speichern, Escape = abbrechen)
function starteChatUmbenennen(chatEintrag, zeile) {
  const titelKnopf = zeile.querySelector(".chat-list-item");
  const eingabeFeld = document.createElement("input");
  eingabeFeld.type = "text";
  eingabeFeld.className = "chat-rename chat-renameD";
  eingabeFeld.value = chatEintrag.title || "";
  eingabeFeld.maxLength = MAX_CHAT_TITEL;
  eingabeFeld.setAttribute("aria-label", "Neuer Name des Chats");
  titelKnopf.replaceWith(eingabeFeld);
  zeile.draggable = false;   // sonst laesst sich im Feld kein Text markieren
  eingabeFeld.focus();
  eingabeFeld.select();

  let fertig = false;
  const beenden = (speichern) => {
    if (fertig) return;
    fertig = true;
    const neuerTitel = eingabeFeld.value.trim().slice(0, MAX_CHAT_TITEL);
    if (speichern && neuerTitel) {
      chatEintrag.title = neuerTitel;
      speichereChats();
    }
    zeichneChatListe();
    // Fokus zurueck auf den ⋯-Knopf dieses Chats
    [...seitenleisteNeuerChat.querySelectorAll(".chat-list-row")]
      .find((r) => r.dataset.chatId === chatEintrag.id)
      ?.querySelector(".chat-menu-btn")?.focus();
  };

  eingabeFeld.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      beenden(true);
    } else if (event.key === "Escape") {
      event.stopPropagation();
      beenden(false);
    }
  });
  eingabeFeld.addEventListener("blur", () => beenden(true));
}

// Erst nachfragen, dann loeschen. Bei "Abbrechen" kommt der Fokus zurueck auf ⋯.
async function frageUndLoescheChat(chatEintrag) {
  const ja = await bestaetige({   // aus script.js
    titel: "Chat löschen?",
    text: `„${chatEintrag.title || "Neuer Chat"}“ wird endgültig gelöscht. Das lässt sich nicht rückgängig machen.`,
    okText: "Löschen",
  });

  if (ja) {
    loescheChat(chatEintrag);
  } else {
    [...seitenleisteNeuerChat.querySelectorAll(".chat-list-row")]
      .find((zeile) => zeile.dataset.chatId === chatEintrag.id)
      ?.querySelector(".chat-menu-btn")?.focus();
  }
}

// Chat loeschen. War es der offene Chat, startet ein neuer, leerer Chat.
function loescheChat(chatEintrag) {
  if (antwortLaeuft && chatEintrag.id === aktiverChatId) return;
  chats = chats.filter((eintrag) => eintrag !== chatEintrag);
  speichereChats();
  if (chatEintrag.id === aktiverChatId) {
    starteNeuenChat();
  } else {
    zeichneChatListe();
  }
  neuerChatKnopf.focus();
}

function erstelleNachrichtenElement(text, rolle) {
  const nachricht = document.createElement("div");
  const sichereRolle = rolle === "user" ? "user" : rolle === "error" ? "error" : "assistant";
  nachricht.className = `message-con ${sichereRolle} message-conD ${sichereRolle}D`;
  nachricht.textContent = text;
  return nachricht;
}

// Verlauf fuer die KI: nur Fragen und Antworten.
// Weggelassen werden Fehlermeldungen, Quiz-Bloecke und Fragen, auf die nur ein Fehler kam
// (sonst stuenden zwei Fragen ohne Antwort hintereinander).
function verlaufFuerKi(nachrichten) {
  return nachrichten.filter((nachricht, index) => {
    if (nachricht.role !== "user" && nachricht.role !== "assistant") return false;
    const naechste = nachrichten[index + 1];
    return !(nachricht.role === "user" && naechste?.role === "error");
  });
}

// Waehrend einer Antwort oder Quiz-Erstellung alles sperren, was den Chat wechseln wuerde
function setzeAntwortLaeuft(laeuft) {
  antwortLaeuft = laeuft;
  knopf.disabled = laeuft;
  neuerChatKnopf.disabled = laeuft;
  // alle Chats in der Seitenleiste – auch die in Ordnern
  seitenleisteNeuerChat.querySelectorAll(".chat-list-item").forEach((eintrag) => {
    eintrag.disabled = laeuft;
  });
  aktualisiereQuizKnopf();
}

// Quiz geht nur, wenn es eine Vorlage gibt und gerade nichts laeuft
function aktualisiereQuizKnopf() {
  const aktiverChat = holeAktivenChat();
  quizKnopf.disabled = antwortLaeuft || !aktiverChat || verlaufFuerKi(aktiverChat.messages).length === 0;
}

function zeigeExpAnimation(belohnung) {
  if (!belohnung?.awardedExp) return;

  const animation = document.createElement("div");
  animation.className = "exp-gain exp-gainD";
  animation.setAttribute("role", "status");
  animation.setAttribute("aria-live", "polite");

  const gesamt = document.createElement("strong");
  gesamt.className = "exp-gain-total";
  gesamt.textContent = `+${belohnung.awardedExp} EXP`;
  animation.appendChild(gesamt);

  if (belohnung.firstQuestionBonusExp > 0) {
    const bonus = document.createElement("span");
    bonus.className = "exp-gain-bonus";
    bonus.textContent = `inkl. ${belohnung.questionExp} Frage + ${belohnung.firstQuestionBonusExp} Tagesbonus`;
    animation.appendChild(bonus);
  }

  document.body.appendChild(animation);
  window.setTimeout(() => animation.remove(), 2200);
}

function zeichneAktivenChat() {
  chat.replaceChildren();
  aktualisiereQuizKnopf();
  const aktiverChat = holeAktivenChat();
  if (!aktiverChat) return;

  if (aktiverChat.messages.length === 0) {
    const begruessung = document.createElement("div");
    begruessung.className = "chat-welcome chat-welcomeD";
    begruessung.textContent = `Hallo, ${holeUsername()}. Wie kann ich dir helfen?`;
    chat.appendChild(begruessung);
  }

  aktiverChat.messages.forEach((nachricht) => {
    if (nachricht.role === "quiz") {
      chat.appendChild(erstelleQuizElement(nachricht));   // aus quiz.js
    } else {
      chat.appendChild(erstelleNachrichtenElement(nachricht.content, nachricht.role));
    }
  });
  chat.scrollTop = chat.scrollHeight;
}

neuerChatKnopf.addEventListener("click", () => {
  if (antwortLaeuft) return;
  seitenleisteNeuerChat.classList.remove("is-open");
  seitenleisteNeuerChat.setAttribute("aria-hidden", "true");
  seitenleistenTasteNeuerChat.setAttribute("aria-expanded", "false");
  seitenleistenTasteNeuerChat.setAttribute("aria-label", "Chatliste öffnen");

  const aktiverChat = holeAktivenChat();
  if (aktiverChat && aktiverChat.messages.length === 0) {
    eingabe.focus();
    return;
  }
  starteNeuenChat();
});

if (chats.length === 0) {
  starteNeuenChat();
} else {
  zeichneChatListe();
  zeichneAktivenChat();
}

window.profileStatsReady?.then(() => {
  const begruessung = chat.querySelector(".chat-welcome");
  if (begruessung) {
    begruessung.textContent = `Hallo, ${holeUsername()}. Wie kann ich dir helfen?`;
  }
});

formular.addEventListener("submit", async (event) => {
  event.preventDefault();
  const frage = eingabe.value.trim();
  if (!frage || antwortLaeuft) return;

  // Im Quiz-Modus ist die Eingabe der Wunsch fuer das Quiz (siehe quiz.js)
  if (quizModusAktiv) {
    starteQuiz(frage);
    return;
  }

  const aktiverChat = holeAktivenChat();
  if (!aktiverChat) return;

  if (aktiverChatId === null) {
    aktiverChat.id = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    aktiverChatId = aktiverChat.id;
    chats.unshift(aktiverChat);
    entwurfsChat = null;
  }

  aktiverChat.messages.push({ role: "user", content: frage });
  if (aktiverChat.title === "Neuer Chat") {
    aktiverChat.title = frage.length > 36 ? `${frage.slice(0, 36).trim()}…` : frage;
  }
  speichereChats();
  setzeAntwortLaeuft(true);
  zeichneChatListe();
  chat.querySelector(".chat-welcome")?.remove();
  chat.appendChild(erstelleNachrichtenElement(frage, "user"));
  eingabe.value = "";

  // Die EXP vergibt der Server erst am Ende der Antwort (letzte Zeile im Stream)
  let expBelohnung = null;

  const antwortElement = document.createElement("div");
  antwortElement.className = "chat-thinking chat-thinkingD";
  antwortElement.textContent = "Die KI überlegt...";
  chat.appendChild(antwortElement);
  chat.scrollTop = chat.scrollHeight;

  let antwortText = "";
  try {
    const antwort = await fetch("/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        verlauf: verlaufFuerKi(aktiverChat.messages),
      }),
    });
    if (!antwort.ok) {
      const daten = await antwort.json().catch(() => ({}));
      throw new Error(daten.error || "Die Anfrage ist fehlgeschlagen.");
    }

    if (!antwort.body) throw new Error("Der Browser unterstützt das Antwort-Streaming nicht.");

    const reader = antwort.body.getReader();
    const decoder = new TextDecoder();
    let rest = "";
    let streamFehler = null;

    const verarbeiteChunk = (zeile) => {
      if (!zeile.trim()) return;
      const daten = JSON.parse(zeile);
      if (daten.delta) {
        if (antwortText.length === 0) {
          antwortElement.className = "message-con assistant message-conD assistantD";
          antwortElement.textContent = "";
        }
        antwortText += daten.delta;
        antwortElement.textContent = antwortText;
        chat.scrollTop = chat.scrollHeight;
      }
      if (daten.error) streamFehler = daten.error;
      if (daten.belohnung) expBelohnung = daten.belohnung;
    };

    while (true) {
      const { value, done } = await reader.read();
      rest += decoder.decode(value || new Uint8Array(), { stream: !done });
      const zeilen = rest.split("\n");
      rest = zeilen.pop() || "";
      zeilen.forEach(verarbeiteChunk);
      if (done) break;
    }
    if (rest.trim()) verarbeiteChunk(rest);

    if (streamFehler) throw new Error(streamFehler);
    if (!antwortText) throw new Error("Der Assistent hat eine leere Antwort gesendet.");

    aktiverChat.messages.push({ role: "assistant", content: antwortText });
    speichereChats();
    if (expBelohnung) {
      zeigeExpAnimation(expBelohnung);
      window.refreshProfileStats?.().catch((fehler) => {
        console.error("Profil konnte nicht aktualisiert werden:", fehler);
      });
    }
  } catch (fehler) {
    const fehlerText = `Fehler: ${fehler.message}`;
    if (antwortText) {
      aktiverChat.messages.push({ role: "assistant", content: antwortText });
      chat.appendChild(erstelleNachrichtenElement(fehlerText, "error"));
    } else {
      antwortElement.className = "message-con error message-conD errorD";
      antwortElement.textContent = fehlerText;
    }
    aktiverChat.messages.push({ role: "error", content: fehlerText });
    speichereChats();
  }

  chat.scrollTop = chat.scrollHeight;
  setzeAntwortLaeuft(false);
  eingabe.focus();
});
