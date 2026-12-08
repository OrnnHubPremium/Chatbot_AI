# Simple KI

Eine kleine Web-KI mit Chatliste, Ordnern, Profil, EXP, Rängen und Quiz – zum Darauf-Aufbauen.

## Einrichten (Linux Mint, einmalig)

    cd ~/Schreibtisch/Praxismodul/simple-ki
    python3 -m venv .venv
    source .venv/bin/activate
    pip install -r requirements.txt

Ollama muss laufen und das Modell geladen sein: `ollama pull llama3.2`

## Starten

    source .venv/bin/activate
    python app.py

Dann im Browser http://localhost:5000 öffnen.

## Dateien

    simple-ki/
    ├── app.py                 Python-Server (Flask): Seite, Chat mit Streaming, Profil, EXP, Quiz
    ├── requirements.txt
    ├── daten/                 NICHT öffentlich – nur über die /api-Routen erreichbar
    │   ├── stats.json         Ränge, Items, Belohnungen pro Frage und pro Quizfrage
    │   ├── quizze.json        Lösungen der Quizze (entsteht automatisch, bleibt auf dem Server)
    │   └── user/
    │       └── bagomol.json   Profil: Name, EXP, Geld, Inventar
    └── static/                öffentlich – alles hier kann der Browser direkt abrufen
        ├── index.html         Aufbau: Header, Profil, Chatliste, Chat, Eingabe
        ├── script.js          Profilfenster, Seitenleiste auf/zu, Bestätigungs-Fenster
        ├── quiz.js            Quiz-Modus, Quiz erstellen lassen, beantworten (vor chat.js laden!)
        ├── ordner.js          Ordner in der Seitenleiste, Chats verschieben (vor chat.js laden!)
        ├── chat.js            Chats verwalten, Chat-Menü (⋯), Fragen senden, Antwort streamen
        ├── stats.js           Profil, Rang und Hintergründe anzeigen
        ├── style.scss         Aufbau (Größen, Abstände, Positionen, Animationen)
        ├── profile.scss       Aufbau des Profilfensters
        └── design/
            ├── main.scss
            └── types/
                └── basic_light_mode.scss   Design-Thema (Farben, Schrift)

## Chat-Menü (⋯)

Neben jedem Chat in der Seitenleiste erscheint beim Darüberfahren **⋯** mit:

- **Chat umbenennen** – Enter = speichern, Escape = abbrechen
- **In Ordner verschieben ›** – öffnet die Ordnerliste (inkl. „Ohne Ordner“ und „＋ Neuer Ordner“)
- **Chat löschen** – ein Fenster in der Bildschirmmitte fragt nach: „Löschen“ oder „Abbrechen“
  (Escape oder Klick daneben = Abbrechen). Der offene Chat lässt sich nicht löschen,
  solange die KI noch antwortet.

Bedienung per Tastatur: Pfeiltasten, → öffnet die Ordnerliste, ← / Escape geht zurück.

## Ordner

- **＋** neben „Ordner“ legt einen neuen Ordner an (Enter = erstellen, Escape = abbrechen).
- Chats kommen über das **⋯**-Menü in einen Ordner – oder per Ziehen mit der Maus.
  Ziehen auf „Chats“ nimmt einen Chat wieder aus dem Ordner.
- Ordner lassen sich auf-/zuklappen, umbenennen (**✎**) und löschen (**🗑**, zweimal klicken).
  Beim Löschen bleiben die Chats erhalten und landen wieder unter „Chats“.
- Ordner werden im Browser gespeichert (`localStorage` „simple-ki-folders“).

## Quiz

1. Auf **Quiz** klicken – im Eingabefeld erscheint „Quiz:“ und im Chat ein Hinweis-Block.
2. Beschreiben, wie das Quiz aussehen soll, z. B. „5 Multiple-Choice-Fragen, mittel“.
   Klick auf „Quiz:“, Rücktaste ganz vorne oder Escape beendet den Quiz-Modus.
3. Das Modell erstellt aus den Nachrichten **über** dem Block ein Quiz.
   Der Block lässt sich über seine Kopfzeile auf- und zuklappen und bleibt im Chat gespeichert.

### EXP im Quiz

Beim Erstellen schätzt das Modell für jede Frage die Schwierigkeit ein. Daraus ergeben sich
die EXP, die schon vor dem Beantworten an der Frage stehen:

| Schwierigkeit | EXP |
|---|---|
| einfach (Fakt wiedererkennen, Wahr/Falsch) | 3 |
| mittel (Zusammenhang verstehen) | 5 |
| schwer (anwenden, mehrere Schritte) | 8 |

Die Werte stehen in `daten/stats.json` unter `quizRewards` (nach Änderungen Server neu starten).

- Die richtigen Antworten bleiben auf dem Server; jede Antwort wird dort geprüft.
- EXP gibt es nur für den **ersten** Versuch pro Frage und nur **einmal**.
  „Nochmal spielen“ ist zum Üben und bringt keine neuen EXP.
- Quizze von vor dieser Version laufen weiter, geben aber keine EXP.

Unterstützt: Multiple Choice und Wahr/Falsch. Kleine Modelle liefern manchmal schwache
Fragen – größere (z. B. `qwen2.5:7b`) machen bessere Quizze.

**So bleibt die Lösung verlässlich:**

- Das Modell nennt die richtige Antwort **als Text** und die falschen Antworten getrennt.
  Der Server mischt sie selbst – so gibt es keine Zählfehler („ab 0 oder ab 1?“).
- **Gegenprobe:** Danach löst das Modell sein eigenes Quiz noch einmal. Fragen, bei denen es
  sich widerspricht, werden aussortiert (im Terminal: `[Quiz] Gegenprobe: aussortiert …`).
  Abschalten: in `app.py` `QUIZ_GEGENPROBE = False` (dann geht das Erstellen schneller).
- Ein Sprachmodell kann trotzdem Fakten erfinden – besonders kleine Modelle wie `llama3.2`
  bei Jahreszahlen. Für verlässlichere Quizze ein größeres Modell nehmen
  (z. B. `qwen2.5:7b` oder `llama3.1:8b`) und in `app.py` bei `MODELL` eintragen.

Der Server repariert außerdem typische Fehler kleiner Modelle (Antworten nur als „A, B, C“,
Antworten im Fragetext, andere Feldnamen, richtige Antwort als Buchstabe oder Text).
Ist ein Ergebnis trotzdem unbrauchbar, fragt er ein zweites Mal mit einem Hinweis nach
und schreibt die Rohantwort des Modells ins Terminal (`[Quiz] Rohantwort: ...`).

## Regeln

- `.css`-Dateien werden nie von Hand geändert – sie entstehen beim Kompilieren der `.scss`.
- Farben und Schrift gehören in `design/types/basic_light_mode.scss`,
  der Aufbau in `style.scss` bzw. `profile.scss`.
- Nach Änderungen an `daten/stats.json` den Server neu starten.

## Schnittstellen

| Adresse        | Methode | Aufgabe                                                        |
|----------------|---------|----------------------------------------------------------------|
| `/`            | GET     | Webseite ausliefern                                            |
| `/api/stats`   | GET     | Ränge, Items, Belohnungen                                      |
| `/api/profile` | GET     | Profil lesen                                                   |
| `/chat`        | POST    | Verlauf schicken, Antwort Stück für Stück zurück (JSON-Zeilen); EXP werden am Ende gutgeschrieben |
| `/api/quiz`    | POST    | Verlauf + Wunsch schicken, fertiges Quiz zurück (ohne Lösungen) |
| `/api/quiz/antwort` | POST | Eine Antwort prüfen, Lösung + erhaltene EXP zurück           |
