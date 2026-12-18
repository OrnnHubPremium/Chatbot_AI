# Wiki-Bot 0.8 – das Backend
# Fusion aus chatbot_0.7 (Wikipedia-Antworten, Design, Spiel-Modus) und
# simple-ki (Streaming, Profil, EXP, Quiz).
#
# Starten:  python app.py   ->  dann im Browser http://localhost:5000 oeffnen

import json
import random
import re
import threading
import uuid
from datetime import date
from pathlib import Path
from urllib.parse import quote

import ollama
import requests
from flask import Flask, Response, request, jsonify, send_from_directory, stream_with_context

MODELL = "llama3.1:8b"
WIKI_API = "https://de.wikipedia.org/w/api.php"
WIKI_HEADERS = {"User-Agent": "MeinChatbot/0.1 (deine@mail.de)"}
WIKI_TREFFER = 2              # so viele Artikel werden als Kontext geholt
WIKI_ZEICHEN_PRO_ARTIKEL = 4000
MAX_VERLAUF_WIKI = 8          # so viele fruehere Nachrichten gehen mit (num_ctx ist begrenzt)

SYSTEM_PROMPT = "Du bist ein hilfreicher Assistent. Antworte auf Deutsch."
SYSTEM_PROMPT_WIKI = (
    "Antworte auf Deutsch, nur anhand des Wikipedia-Kontexts. "
    "Wenn dort nichts steht, sag das."
)

# static/ ist oeffentlich und liegt direkt unter "/" (wie bei chatbot_0.7)
app = Flask(__name__, static_folder="static", static_url_path="")
BASE_DIR = Path(__file__).parent
STATIC_DIR = BASE_DIR / "static"   # alles hier ist fuer jeden im Browser abrufbar
DATEN_DIR = BASE_DIR / "daten"     # nur ueber die /api-Routen erreichbar
STATS_FILE = DATEN_DIR / "stats.json"
PROFILE_FILE = DATEN_DIR / "user" / "bagomol.json"
QUIZ_FILE = DATEN_DIR / "quizze.json"   # Loesungen der Quizze (bleiben auf dem Server!)
PROFILE_LOCK = threading.Lock()
QUIZ_LOCK = threading.Lock()
MAX_GESPEICHERTE_QUIZZE = 300


def lade_json(dateipfad):
    with dateipfad.open(encoding="utf-8") as datei:
        return json.load(datei)


def speichere_json(dateipfad, daten):
    # Erst in eine Hilfsdatei schreiben, dann in einem Schritt umbenennen.
    # So bleibt die echte Datei heil, auch wenn das Programm beim Schreiben abstuerzt.
    hilfsdatei = dateipfad.with_suffix(".tmp")
    with hilfsdatei.open("w", encoding="utf-8") as datei:
        json.dump(daten, datei, ensure_ascii=False, indent=2)
        datei.write("\n")
    hilfsdatei.replace(dateipfad)


# Wird nur beim Start gelesen: Nach Aenderungen an stats.json den Server neu starten.
STATS_CONFIG = lade_json(STATS_FILE)


def bereinige_verlauf(verlauf):
    """Vom Browser nur user- und assistant-Nachrichten annehmen.
    Den System-Prompt bestimmt allein der Server."""
    return [
        {"role": n["role"], "content": str(n.get("content", ""))}
        for n in verlauf
        if isinstance(n, dict) and n.get("role") in ("user", "assistant")
    ]


def schreibe_exp_gut(menge):
    """Erhoeht die EXP im Profil um "menge" und gibt den neuen Stand zurueck."""
    with PROFILE_LOCK:
        profile = lade_json(PROFILE_FILE)
        profile["exp"] = max(0, int(profile.get("exp", 0))) + max(0, int(menge))
        speichere_json(PROFILE_FILE, profile)
        return profile["exp"]


def vergib_frage_exp():
    """Schreibt die EXP fuer eine beantwortete Frage gut und liefert die Belohnung zurueck."""
    rewards = STATS_CONFIG.get("questionRewards", {})
    question_exp = max(0, int(rewards.get("perQuestionExp", 0)))
    daily_bonus_exp = max(0, int(rewards.get("firstQuestionOfDayBonusExp", 0)))
    today = date.today().isoformat()

    with PROFILE_LOCK:
        profile = lade_json(PROFILE_FILE)
        profile_stats = profile.setdefault("stats", {})
        first_question_today = profile_stats.get("lastQuestionRewardDate") != today
        awarded_exp = question_exp + (daily_bonus_exp if first_question_today else 0)
        profile["exp"] = max(0, int(profile.get("exp", 0))) + awarded_exp
        profile_stats["lastQuestionRewardDate"] = today
        speichere_json(PROFILE_FILE, profile)

    return {
        "awardedExp": awarded_exp,
        "questionExp": question_exp,
        "firstQuestionBonusExp": daily_bonus_exp if first_question_today else 0,
    }


# ---------------------------------------------------------------------------
# Wikipedia: Suchbegriff finden, Artikel holen (aus chatbot_0.7)
# ---------------------------------------------------------------------------

def suchbegriff(frage, verlauf):
    """Das Modell macht aus der Frage (und dem bisherigen Gespraech) einen kurzen Suchbegriff."""
    res = ollama.chat(model=MODELL, messages=[
        {"role": "system", "content":
            "Formuliere für die Wikipedia-Suche einen kurzen Suchbegriff "
            "(1 bis 4 Wörter, meist das Thema oder der Name). "
            "Beachte den bisherigen Verlauf. Antworte nur mit dem Suchbegriff."},
        *verlauf[-4:],
        {"role": "user", "content": f"Frage: {frage}"}])
    zeilen = res["message"]["content"].strip().strip('"').splitlines()
    return (zeilen[0].strip().strip('"') if zeilen else frage)[:80] or frage


def wiki(begriff):
    """Holt die besten Artikel zum Suchbegriff. Gibt (Kontexttext, Quellenliste) zurueck.
    Ist Wikipedia nicht erreichbar, kommt ("", []) zurueck – die Antwort sagt dann, dass nichts da war."""
    try:
        s = requests.get(WIKI_API, headers=WIKI_HEADERS, timeout=10, params={
            "action": "query", "list": "search",
            "srsearch": begriff, "format": "json", "srlimit": WIKI_TREFFER}).json()
        texte, quellen = [], []
        for t in s["query"]["search"]:
            r = requests.get(WIKI_API, headers=WIKI_HEADERS, timeout=10, params={
                "action": "query", "prop": "extracts", "explaintext": 1,
                "titles": t["title"], "format": "json"}).json()
            for p in r["query"]["pages"].values():
                texte.append(f"{p['title']}: {p.get('extract', '')[:WIKI_ZEICHEN_PRO_ARTIKEL]}")
                quellen.append({
                    "titel": p["title"],
                    "url": "https://de.wikipedia.org/wiki/" + quote(p["title"].replace(" ", "_")),
                })
        return "\n\n".join(texte), quellen
    except (requests.RequestException, KeyError, ValueError) as fehler:
        print(f"[Wikipedia] Abfrage fehlgeschlagen ({fehler})")
        return "", []


# Adresse "/" -> die Webseite (static/index.html) ausliefern
@app.route("/")
def startseite():
    return send_from_directory(STATIC_DIR, "index.html")


@app.route("/api/stats", methods=["GET"])
def statistik():
    return jsonify(lade_json(STATS_FILE))


# ---------------------------------------------------------------------------
# Maskottchen-Skins: Shop (kaufen) und Inventar (auswaehlen)
# Der Katalog steht in daten/stats.json unter items.skin. Gekauft wird immer auf dem Server:
# Preis, Guthaben und Besitz werden hier geprueft, nicht im Browser.
# ---------------------------------------------------------------------------

STANDARD_SKIN = "hoodie"   # gehoert jedem Profil, kostet nichts


def skin_katalog():
    return {s["id"]: s for s in STATS_CONFIG.get("items", {}).get("skin", [])}


def stelle_skins_sicher(profile):
    """Legt inventory.skins an, falls es fehlt (aeltere Profile), und gibt es zurueck."""
    inv = profile.setdefault("inventory", {})
    skins = inv.setdefault("skins", {})
    frei = skins.setdefault("unlocked", [])
    if STANDARD_SKIN not in frei:
        frei.insert(0, STANDARD_SKIN)
    if skins.get("active") not in frei:
        skins["active"] = STANDARD_SKIN
    return skins


@app.route("/api/profile", methods=["GET"])
def profil():
    with PROFILE_LOCK:
        profile = lade_json(PROFILE_FILE)
        stelle_skins_sicher(profile)
        return jsonify(profile)


@app.route("/api/shop/kaufen", methods=["POST"])
def shop_kaufen():
    daten = request.get_json(silent=True) or {}
    item = skin_katalog().get(str(daten.get("id", "")))
    if not item:
        return jsonify({"error": "Diesen Skin gibt es nicht."}), 404

    with PROFILE_LOCK:
        profile = lade_json(PROFILE_FILE)
        skins = stelle_skins_sicher(profile)
        if item["id"] in skins["unlocked"]:
            return jsonify({"error": "Diesen Skin besitzt du schon."}), 409
        preis = max(0, int(item.get("cost", 0)))
        geld = max(0, int(profile.get("money", 0)))
        if geld < preis:
            return jsonify({"error": f"Dir fehlen {preis - geld} Münzen."}), 402
        profile["money"] = geld - preis
        skins["unlocked"].append(item["id"])
        speichere_json(PROFILE_FILE, profile)
        return jsonify(profile)


@app.route("/api/geld/geben", methods=["POST"])
def geld_geben():
    """Schreibt dir Muenzen gut (Test-/Spass-Knopf im Shop). Pro Aufruf 1 bis 10000."""
    daten = request.get_json(silent=True) or {}
    try:
        betrag = int(daten.get("betrag", 100))
    except (TypeError, ValueError):
        return jsonify({"error": "Ungültiger Betrag."}), 400
    betrag = max(1, min(betrag, 10000))
    with PROFILE_LOCK:
        profile = lade_json(PROFILE_FILE)
        stelle_skins_sicher(profile)
        profile["money"] = max(0, int(profile.get("money", 0))) + betrag
        speichere_json(PROFILE_FILE, profile)
        return jsonify(profile)


@app.route("/api/inventar/skin", methods=["POST"])
def inventar_skin():
    daten = request.get_json(silent=True) or {}
    skin_id = str(daten.get("id", ""))
    with PROFILE_LOCK:
        profile = lade_json(PROFILE_FILE)
        skins = stelle_skins_sicher(profile)
        if skin_id not in skins["unlocked"] or skin_id not in skin_katalog():
            return jsonify({"error": "Diesen Skin besitzt du nicht."}), 403
        skins["active"] = skin_id
        speichere_json(PROFILE_FILE, profile)
        return jsonify(profile)


# Adresse "/chat" -> bekommt den Verlauf (die letzte Nachricht ist die neue Frage),
# streamt die Antwort zurueck und vergibt am Ende die EXP, wenn wirklich eine Antwort kam.
#   "wiki": true  -> Antwort nur anhand von Wikipedia-Artikeln (Quellen kommen als eigene Zeile)
#   "wiki": false -> normale Antwort des Modells
@app.route("/chat", methods=["POST"])
def chat():
    daten = request.get_json(silent=True) or {}
    verlauf = daten.get("verlauf")
    if not isinstance(verlauf, list):
        return jsonify({"error": "Es wurde kein gueltiger Verlauf geschickt."}), 400
    verlauf = bereinige_verlauf(verlauf)
    if not verlauf or verlauf[-1]["role"] != "user":
        return jsonify({"error": "Die letzte Nachricht muss eine Frage sein."}), 400
    mit_wiki = daten.get("wiki", True) is not False

    frage, bisher = verlauf[-1]["content"], verlauf[:-1]

    def streame_antwort():
        try:
            if mit_wiki:
                bisher_kurz = bisher[-MAX_VERLAUF_WIKI:]
                kontext, quellen = wiki(suchbegriff(frage, bisher_kurz))
                if quellen:
                    yield json.dumps({"quellen": quellen}, ensure_ascii=False) + "\n"
                nachrichten = (
                    [{"role": "system", "content": SYSTEM_PROMPT_WIKI}]
                    + bisher_kurz
                    + [{"role": "user", "content":
                        f"Kontext:\n{kontext or '(nichts gefunden)'}\n\nFrage: {frage}"}]
                )
                optionen = {"num_ctx": 4096}
            else:
                nachrichten = [{"role": "system", "content": SYSTEM_PROMPT}] + verlauf
                optionen = {}

            antwort_text = ""
            for chunk in ollama.chat(model=MODELL, messages=nachrichten, stream=True, options=optionen):
                text = chunk["message"]["content"]
                if text:
                    antwort_text += text
                    yield json.dumps({"delta": text}, ensure_ascii=False) + "\n"

            # Punkte erst jetzt: die Antwort ist vollstaendig angekommen
            belohnung = vergib_frage_exp() if antwort_text else None
            yield json.dumps({"done": True, "belohnung": belohnung}) + "\n"
        except Exception as fehler:
            yield json.dumps({"error": str(fehler), "done": True}, ensure_ascii=False) + "\n"

    return Response(
        stream_with_context(streame_antwort()),
        mimetype="application/x-ndjson",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


# ---------------------------------------------------------------------------
# Quiz: Das Modell erstellt aus dem bisherigen Chat ein Quiz im festen JSON-Format
# ---------------------------------------------------------------------------

# Dieses Schema zwingt das Modell, genau diese Struktur zu liefern.
# WICHTIG: Das Modell nennt die richtige Antwort als TEXT und die falschen getrennt davon.
# Der Server mischt sie selbst. So gibt es keine Zaehlfehler ("ab 0 oder ab 1?") mehr.
QUIZ_SCHEMA = {
    "type": "object",
    "properties": {
        "titel": {"type": "string"},
        "fragen": {
            "type": "array",
            "minItems": 1,
            "items": {
                "type": "object",
                "properties": {
                    "frage": {"type": "string"},
                    "richtige_antwort": {"type": "string", "minLength": 1},
                    "falsche_antworten": {
                        "type": "array",
                        "minItems": 1,
                        "maxItems": 5,
                        "items": {"type": "string", "minLength": 1},
                    },
                    "erklaerung": {"type": "string"},
                    "schwierigkeit": {"type": "string", "enum": ["einfach", "mittel", "schwer"]},
                },
                "required": ["frage", "richtige_antwort", "falsche_antworten", "erklaerung", "schwierigkeit"],
            },
        },
    },
    "required": ["titel", "fragen"],
}

# Wichtig fuer kleine Modelle: das Beispiel zeigt ECHTE Antworttexte,
# keine Platzhalter wie "A", "B", "C" – sonst werden die woertlich uebernommen.
QUIZ_ANWEISUNG = """Du erstellst ein Quiz auf Deutsch.
Antworte NUR mit JSON. So sieht das FORMAT aus (den Inhalt des Beispiels NICHT uebernehmen):
{"titel": "Hauptstaedte Europas",
 "fragen": [
  {"frage": "Was ist die Hauptstadt von Frankreich?",
   "richtige_antwort": "Paris",
   "falsche_antworten": ["Lyon", "Marseille", "Nizza"],
   "erklaerung": "Paris ist seit Jahrhunderten die Hauptstadt Frankreichs.",
   "schwierigkeit": "einfach"},
  {"frage": "Berlin ist die Hauptstadt von Deutschland.",
   "richtige_antwort": "Wahr",
   "falsche_antworten": ["Falsch"],
   "erklaerung": "Berlin ist seit 1990 die Hauptstadt des vereinten Deutschlands.",
   "schwierigkeit": "einfach"}
 ]}
Regeln:
- "richtige_antwort": die EINE sachlich richtige Antwort als vollstaendiger Text.
- "falsche_antworten": Multiple Choice: genau 3 falsche, aber glaubwuerdige Antworten.
  Wahr/Falsch: richtige_antwort ist "Wahr" oder "Falsch", falsche_antworten ist das Gegenteil.
- Die richtige Antwort darf NICHT in "falsche_antworten" vorkommen.
- Die richtige Antwort MUSS wirklich stimmen. Pruefe Jahreszahlen, Namen und Zahlen genau.
  Wenn du dir bei einem Fakt nicht sicher bist, stelle lieber eine andere Frage.
- Schreibe die Antworten NICHT in den Text der Frage und verwende keine Buchstaben wie "A", "B", "C".
- "erklaerung": ein kurzer Satz, der die richtige Antwort nennt und begruendet.
- "schwierigkeit": schaetze fuer JEDE Frage ehrlich ein, wie schwer sie ist:
  "einfach" = einen Fakt wiedererkennen oder Wahr/Falsch,
  "mittel"  = einen Zusammenhang verstehen oder erklaeren,
  "schwer"  = Wissen anwenden, mehrere Schritte oder genau unterscheiden.
- Die Fragen beziehen sich auf den Inhalt der Vorlage.
- Halte dich an die Wuensche des Nutzers (Anzahl, Typ, Schwierigkeit, Thema).
- Wenn keine Anzahl genannt ist: 5 Fragen."""

# Gegenprobe: Das Modell loest sein eigenes Quiz noch einmal. Widerspricht es sich,
# fliegt die Frage raus. Kostet etwas Zeit – zum Abschalten auf False setzen.
QUIZ_GEGENPROBE = True

GEGENPROBE_SCHEMA = {
    "type": "object",
    "properties": {"antworten": {"type": "array", "items": {"type": "string"}}},
    "required": ["antworten"],
}

MAX_QUIZ_FRAGEN = 20
MAX_OPTIONEN = 6
MAX_WUNSCH_LAENGE = 500
MAX_VORLAGE_ZEICHEN = 6000

# Kleine Modelle halten sich nicht immer an die Namen. Diese Varianten werden auch akzeptiert:
OPTIONEN_SCHLUESSEL = ("optionen", "antworten", "antwortmoeglichkeiten", "auswahl",
                       "moeglichkeiten", "options", "answers", "choices")
RICHTIG_SCHLUESSEL = ("richtig", "korrekt", "loesung", "richtige_antwort",
                      "correct", "answer", "antwort")
FRAGE_SCHLUESSEL = ("frage", "question", "text")
ERKLAERUNG_SCHLUESSEL = ("erklaerung", "erklärung", "begruendung", "explanation")

# "A", "b)", "Option 2", "Antwort C" – also nur ein Platzhalter, kein echter Antworttext.
# (Eine einzelne Ziffer wie "4" ist KEIN Platzhalter – das kann eine echte Antwort sein.)
PLATZHALTER = re.compile(r"^\s*(?:(?:option|antwort|answer)\s*[a-f1-6]|[a-f])\s*[\).:]?\s*$", re.IGNORECASE)
# Buchstabe am Anfang einer Option: "A) Paris" -> "Paris"
BUCHSTABE_VORNE = re.compile(r"^\s*[a-fA-F][\).:]\s+")
# Antworten im Fragetext: "... A) Paris B) Lyon C) ..."
OPTIONEN_IM_TEXT = re.compile(r"(?:^|\s)([A-Fa-f])[\).:]\s*(.+?)(?=\s+[A-Fa-f][\).:]\s|\s*$)", re.DOTALL)


def erster_wert(daten, schluessel):
    for name in schluessel:
        if name in daten and daten[name] not in (None, "", []):
            return daten[name]
    return None


def option_als_text(option):
    """Option kann ein Text oder ein Objekt wie {"text": "Paris"} sein."""
    if isinstance(option, dict):
        option = erster_wert(option, ("text", "antwort", "option", "inhalt", "value")) or ""
    return BUCHSTABE_VORNE.sub("", str(option)).strip()


def optionen_aus_fragetext(frage):
    """Holt "A) ... B) ..." aus dem Fragetext. Gibt (Frage ohne Optionen, Optionen) zurueck."""
    treffer = list(OPTIONEN_IM_TEXT.finditer(frage))
    if len(treffer) < 2:
        return frage, []
    nur_frage = frage[:treffer[0].start()].strip(" :\n")
    return nur_frage or frage, [t.group(2).strip(" ,;\n") for t in treffer]


def vergleichstext(text):
    """Nur Buchstaben und Ziffern, klein geschrieben – zum toleranten Vergleichen."""
    return re.sub(r"[\W_]+", "", str(text).lower())


def richtige_position(wert, optionen):
    """Macht aus 1, "1", "B", "Paris" oder True/False die Position in der Liste (ab 0)."""
    if isinstance(wert, bool):   # Wahr/Falsch-Frage: True = "Wahr"
        ziel = "wahr" if wert else "falsch"
        return next((i for i, o in enumerate(optionen) if o.lower() == ziel), None)
    if isinstance(wert, int):
        return wert if 0 <= wert < len(optionen) else None
    if isinstance(wert, str):
        text = BUCHSTABE_VORNE.sub("", wert).strip()
        # Zuerst: ist es der Antworttext selbst? (wichtig, wenn Antworten Zahlen sind: "4")
        for i, option in enumerate(optionen):
            if option.lower() == text.lower():
                return i
        # dann tolerant: Gross/klein, Leerzeichen und Satzzeichen egal ("44 v.Chr." = "44 v. Chr.")
        for i, option in enumerate(optionen):
            if vergleichstext(option) and vergleichstext(option) == vergleichstext(text):
                return i
        if text.isdigit():                                             # "1" -> Position 1
            return richtige_position(int(text), optionen)
        if re.fullmatch(r"[a-fA-F][\).:]?", wert.strip()):            # "B" oder "B)"
            position = "abcdef".index(wert.strip()[0].lower())
            return position if position < len(optionen) else None
    return None


SCHWIERIGKEITEN = ("einfach", "mittel", "schwer")
SCHWIERIGKEIT_SYNONYME = {
    "einfach": "einfach", "leicht": "einfach", "easy": "einfach", "1": "einfach",
    "mittel": "mittel", "mittelschwer": "mittel", "normal": "mittel", "medium": "mittel", "2": "mittel",
    "schwer": "schwer", "schwierig": "schwer", "hard": "schwer", "difficult": "schwer", "3": "schwer",
}


def schaetze_schwierigkeit(angabe, frage, optionen):
    """Nimmt die Einschaetzung des Modells. Fehlt sie, wird grob geschaetzt."""
    wert = SCHWIERIGKEIT_SYNONYME.get(str(angabe or "").strip().lower())
    if wert:
        return wert
    if {o.lower() for o in optionen} == {"wahr", "falsch"}:
        return "einfach"
    if len(frage) > 120 or max(len(o) for o in optionen) > 45:
        return "schwer"
    return "mittel"


def exp_fuer(schwierigkeit):
    """EXP fuer eine richtig beantwortete Quizfrage (Werte aus stats.json -> quizRewards)."""
    standard = {"einfach": 3, "mittel": 5, "schwer": 8}
    werte = STATS_CONFIG.get("quizRewards", {})
    return max(0, int(werte.get(schwierigkeit, standard[schwierigkeit])))


def pruefe_frage(f):
    """Bringt eine Frage des Modells in die feste Form – oder gibt None zurueck."""
    if not isinstance(f, dict):
        return None
    frage = str(erster_wert(f, FRAGE_SCHLUESSEL) or "").strip()

    # Neues Format: richtige Antwort als Text + falsche Antworten -> Server mischt selbst
    neu = fuege_antworten_zusammen(f)
    if neu and frage:
        optionen, richtig = neu
        return baue_frage(f, frage, optionen, richtig)

    # Altes Format (Liste "optionen" + Position "richtig") als Rueckfallebene
    roh = erster_wert(f, OPTIONEN_SCHLUESSEL) or []
    optionen = [option_als_text(o) for o in roh] if isinstance(roh, list) else []
    optionen = [o for o in optionen if o]

    # Nur Platzhalter wie "A", "B", "C"? Dann stehen die Antworten vielleicht im Fragetext.
    if not optionen or all(PLATZHALTER.match(o) for o in optionen):
        frage, optionen = optionen_aus_fragetext(frage)

    # Wahr/Falsch ohne Optionen, aber mit true/false als Loesung
    richtig_roh = erster_wert(f, RICHTIG_SCHLUESSEL)
    if not optionen and isinstance(richtig_roh, bool):
        optionen = ["Wahr", "Falsch"]

    # doppelte Optionen entfernen, Reihenfolge behalten
    eindeutig = []
    for o in optionen:
        if o.lower() not in (x.lower() for x in eindeutig):
            eindeutig.append(o)
    optionen = eindeutig[:MAX_OPTIONEN]

    richtig = richtige_position(richtig_roh, optionen)
    if not frage or len(optionen) < 2 or richtig is None:
        return None
    return baue_frage(f, frage, optionen, richtig)


def fuege_antworten_zusammen(f):
    """Aus "richtige_antwort" + "falsche_antworten" wird eine gemischte Liste.
    Gibt (optionen, position_der_richtigen) zurueck – oder None, wenn das nicht geht."""
    richtige = erster_wert(f, ("richtige_antwort", "richtigeAntwort", "correct_answer"))
    falsche = erster_wert(f, ("falsche_antworten", "falscheAntworten", "distraktoren",
                              "wrong_answers", "incorrect_answers"))
    if not isinstance(richtige, (str, int, float)) or not isinstance(falsche, list):
        return None
    richtige = option_als_text(richtige)
    if not richtige or PLATZHALTER.match(richtige):
        return None

    # falsche Antworten: leere, Platzhalter, doppelte und die richtige selbst entfernen
    liste = []
    for o in (option_als_text(x) for x in falsche):
        if o and not PLATZHALTER.match(o) and vergleichstext(o) != vergleichstext(richtige) \
                and vergleichstext(o) not in (vergleichstext(x) for x in liste):
            liste.append(o)
    if not liste:
        return None

    # Wahr/Falsch immer in derselben Reihenfolge, sonst mischen
    if {vergleichstext(richtige)} | {vergleichstext(o) for o in liste} == {"wahr", "falsch"}:
        optionen = ["Wahr", "Falsch"]
        return optionen, (0 if vergleichstext(richtige) == "wahr" else 1)
    optionen = [richtige] + liste[:MAX_OPTIONEN - 1]
    random.shuffle(optionen)
    return optionen, optionen.index(richtige)


def baue_frage(f, frage, optionen, richtig):
    schwierigkeit = schaetze_schwierigkeit(
        erster_wert(f, ("schwierigkeit", "difficulty", "komplexitaet", "level")), frage, optionen)
    return {
        "frage": frage,
        "optionen": optionen,
        "richtig": richtig,
        "erklaerung": str(erster_wert(f, ERKLAERUNG_SCHLUESSEL) or "").strip(),
        "schwierigkeit": schwierigkeit,
        "exp": exp_fuer(schwierigkeit),
    }


def pruefe_quiz(daten):
    """Prueft das Quiz des Modells, repariert typische Fehler und wirft kaputte Fragen heraus."""
    if not isinstance(daten, dict):
        raise ValueError("Das Modell hat kein gueltiges Quiz geliefert.")
    roh = erster_wert(daten, ("fragen", "questions", "quiz")) or []
    fragen = [f for f in (pruefe_frage(x) for x in roh[:MAX_QUIZ_FRAGEN]) if f]
    if not fragen:
        raise ValueError("Das Modell hat keine Fragen mit Antwortmoeglichkeiten geliefert.")
    return {"titel": str(daten.get("titel") or daten.get("title") or "Quiz").strip(), "fragen": fragen}


def gegenprobe(fragen):
    """Das Modell loest das Quiz selbst noch einmal (ohne zu wissen, was richtig ist).
    Fragen, bei denen es eine andere Antwort waehlt, werden aussortiert."""
    aufgaben = "\n\n".join(
        f"Frage {i + 1}: {f['frage']}\n" + "\n".join(f"- {o}" for o in f["optionen"])
        for i, f in enumerate(fragen)
    )
    nachrichten = [
        {"role": "system", "content":
            "Du loest ein Quiz sorgfaeltig. Antworte NUR mit JSON: {\"antworten\": [...]}. "
            "Fuer jede Frage, in derselben Reihenfolge: der vollstaendige Text der richtigen "
            "Antwort, genau so geschrieben wie in der Liste."},
        {"role": "user", "content": aufgaben},
    ]
    try:
        antwort = ollama.chat(model=MODELL, messages=nachrichten, format=GEGENPROBE_SCHEMA,
                              options={"temperature": 0})
        antworten = json.loads(antwort["message"]["content"]).get("antworten")
    except Exception as fehler:
        print(f"[Quiz] Gegenprobe nicht moeglich ({fehler}) – alle Fragen bleiben.")
        return fragen
    if not isinstance(antworten, list) or len(antworten) != len(fragen):
        print(f"[Quiz] Gegenprobe unvollstaendig ({antworten!r}) – alle Fragen bleiben.")
        return fragen

    behalten = []
    for f, gewaehlt in zip(fragen, antworten):
        position = richtige_position(gewaehlt if isinstance(gewaehlt, str) else str(gewaehlt), f["optionen"])
        if position == f["richtig"]:
            behalten.append(f)
        else:
            print(f"[Quiz] Gegenprobe: aussortiert, weil widerspruechlich: {f['frage']!r} "
                  f"(Loesung: {f['optionen'][f['richtig']]!r}, Gegenprobe: {gewaehlt!r})")
    return behalten


def speichere_quiz(quiz_daten):
    """Legt das Quiz MIT Loesungen auf dem Server ab und gibt eine Version OHNE Loesungen zurueck."""
    quiz_id = uuid.uuid4().hex
    with QUIZ_LOCK:
        alle = lade_json(QUIZ_FILE) if QUIZ_FILE.exists() else {}
        alle[quiz_id] = {
            "erstellt": date.today().isoformat(),
            "fragen": [{"richtig": f["richtig"], "erklaerung": f["erklaerung"], "exp": f["exp"],
                        "anzahlOptionen": len(f["optionen"])} for f in quiz_daten["fragen"]],
            "beantwortet": {},   # Frage-Nummer -> erhaltene EXP (nur der erste Versuch zaehlt)
        }
        # nur die neuesten Quizze behalten, damit die Datei nicht endlos waechst
        for alte_id in list(alle)[:-MAX_GESPEICHERTE_QUIZZE]:
            del alle[alte_id]
        speichere_json(QUIZ_FILE, alle)

    return {
        "id": quiz_id,
        "titel": quiz_daten["titel"],
        "fragen": [{"frage": f["frage"], "optionen": f["optionen"],
                    "schwierigkeit": f["schwierigkeit"], "exp": f["exp"]} for f in quiz_daten["fragen"]],
    }


@app.route("/api/quiz", methods=["POST"])
def quiz():
    daten = request.get_json(silent=True) or {}
    verlauf = daten.get("verlauf")
    wunsch = str(daten.get("wunsch", "")).strip()
    if not isinstance(verlauf, list) or not wunsch:
        return jsonify({"error": "Verlauf oder Quiz-Wunsch fehlt."}), 400
    wunsch = wunsch[:MAX_WUNSCH_LAENGE]

    # Den Chat als Text zusammenfassen (nur die letzten Zeichen, damit es nicht zu lang wird)
    zeilen = [
        f"{'Nutzer' if n['role'] == 'user' else 'KI'}: {n['content']}"
        for n in bereinige_verlauf(verlauf)
    ]
    vorlage = "\n\n".join(zeilen)[-MAX_VORLAGE_ZEICHEN:]
    if not vorlage:
        return jsonify({"error": "Der Chat ist leer – es gibt keine Vorlage fuer das Quiz."}), 400

    nachrichten = [
        {"role": "system", "content": QUIZ_ANWEISUNG},
        {"role": "user", "content":
            f"Vorlage (bisheriger Chat):\n\"\"\"\n{vorlage}\n\"\"\"\n\n"
            f"Wuensche fuer das Quiz: {wunsch}"},
    ]

    letzter_fehler = ""
    for versuch in range(2):   # bei kaputtem Ergebnis einmal neu versuchen
        inhalt = ""
        try:
            antwort = ollama.chat(
                model=MODELL,
                messages=nachrichten,
                format=QUIZ_SCHEMA,              # erzwingt JSON nach dem Schema oben
                options={"temperature": 0.4 if versuch == 0 else 0.2},
            )
            inhalt = antwort["message"]["content"]
            quiz_daten = pruefe_quiz(json.loads(inhalt))
            if QUIZ_GEGENPROBE:
                quiz_daten["fragen"] = gegenprobe(quiz_daten["fragen"])
                if not quiz_daten["fragen"]:
                    raise ValueError("Bei der Gegenprobe hat sich das Modell bei allen Fragen widersprochen.")
            return jsonify(speichere_quiz(quiz_daten))
        except (json.JSONDecodeError, ValueError) as fehler:
            letzter_fehler = str(fehler)
            # Rohantwort im Terminal zeigen – hilft beim Finden von Fehlern
            print(f"[Quiz] Versuch {versuch + 1} unbrauchbar: {fehler}\n[Quiz] Rohantwort: {inhalt[:1500]}")
            # Beim zweiten Versuch deutlich sagen, was falsch war
            nachrichten = nachrichten[:2] + [
                {"role": "assistant", "content": inhalt[:2000]},
                {"role": "user", "content":
                    f"Das war unbrauchbar ({fehler}). Jede Frage braucht in \"richtige_antwort\" "
                    "den vollstaendigen Text der sachlich richtigen Antwort und in \"falsche_antworten\" "
                    "falsche Antworten als Text (keine Buchstaben wie A, B, C). Pruefe die Fakten "
                    "genau. Antworte nur mit dem JSON."},
            ]
        except Exception as fehler:            # z. B. Ollama laeuft nicht
            return jsonify({"error": str(fehler)}), 502

    return jsonify({"error": f"Quiz konnte nicht erstellt werden ({letzter_fehler}). "
                             "Versuch es noch einmal oder nimm ein groesseres Modell."}), 502


# Adresse "/api/quiz/antwort" -> prueft EINE Antwort und vergibt die EXP.
# Nur der erste Versuch pro Frage zaehlt, und EXP gibt es nur einmal.
@app.route("/api/quiz/antwort", methods=["POST"])
def quiz_antwort():
    daten = request.get_json(silent=True) or {}
    quiz_id = str(daten.get("id", ""))
    frage_nr = daten.get("frage")
    antwort_nr = daten.get("antwort")
    if not isinstance(frage_nr, int) or not isinstance(antwort_nr, int) or isinstance(frage_nr, bool):
        return jsonify({"error": "Ungueltige Antwort."}), 400

    with QUIZ_LOCK:
        alle = lade_json(QUIZ_FILE) if QUIZ_FILE.exists() else {}
        quiz_daten = alle.get(quiz_id)
        if not quiz_daten:
            return jsonify({"error": "Dieses Quiz ist dem Server nicht bekannt. Erstelle es bitte neu."}), 404
        if not 0 <= frage_nr < len(quiz_daten["fragen"]):
            return jsonify({"error": "Diese Frage gibt es nicht."}), 400
        frage = quiz_daten["fragen"][frage_nr]
        if not 0 <= antwort_nr < frage["anzahlOptionen"]:
            return jsonify({"error": "Diese Antwort gibt es nicht."}), 400

        korrekt = antwort_nr == frage["richtig"]
        schluessel = str(frage_nr)
        schon_beantwortet = schluessel in quiz_daten["beantwortet"]
        erhalten = 0
        if not schon_beantwortet:
            erhalten = frage["exp"] if korrekt else 0
            quiz_daten["beantwortet"][schluessel] = erhalten
            speichere_json(QUIZ_FILE, alle)

    if erhalten:
        schreibe_exp_gut(erhalten)

    return jsonify({
        "korrekt": korrekt,
        "richtig": frage["richtig"],
        "erklaerung": frage["erklaerung"],
        "exp": erhalten,
        "schonBeantwortet": schon_beantwortet,
    })


if __name__ == "__main__":
    app.run(port=5000, debug=True)
