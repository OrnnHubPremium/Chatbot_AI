# Wiki-Bot 0.8

Fusion aus **chatbot_0.7** (Design, Themes, Wikipedia-Antworten, Spiel-Modus) und
**simple-ki** (Chatliste, Ordner, Profil, EXP/Ränge, Quiz, Streaming).
Das Aussehen kommt komplett aus chatbot_0.7 – die neuen Bausteine übernehmen die Farben,
Schriften und Ecken des jeweils gewählten Designs.

## Starten

    python3 -m venv .venv && source .venv/bin/activate
    pip install -r requirements.txt
    ollama pull llama3.1:8b
    python app.py          # dann http://localhost:5000

Das Modell steht oben in `app.py` (`MODELL`). Für bessere Quizze ein größeres Modell nehmen.

## Was kann er?

- **Wikipedia-Schalter** (Kopfzeile): an = Antwort nur aus Wikipedia-Artikeln, mit Quellenlinks;
  aus = freie Antwort des Modells. Die Antwort erscheint live (Streaming).
- **☰ Seitenleiste:** Chats, Ordner, ⋯-Menü (umbenennen, verschieben, löschen), Ziehen per Maus.
- **Profil** (runder Knopf rechts oben): Name, Rang, EXP-Balken, Inventar, Shop (noch leer).
  Pro Antwort gibt es EXP, am ersten Tageslauf einen Bonus (`daten/stats.json`).
- **Quiz-Knopf** (links im Eingabefeld): erstellt aus dem Chat ein Quiz; EXP nur im ersten Versuch.
- **Spiel-Modus:** Flappy, Snake oder Quiz, während die Antwort im Hintergrund entsteht.
  Die EXP gibt es, sobald die Antwort erscheint.
- **Designs, Farbe, Seitenbild** wie in 0.7.

## Dateien

    app.py                 Server: Seite, /chat (Wikipedia + Streaming + EXP), Profil, Quiz
    daten/                 nicht öffentlich: stats.json, quizze.json, user/<name>.json
    static/index.html      Aufbau
    static/css/            base, spielmodus, bilder (aus 0.7) + seitenleiste, profil, quizblock,
                           bausteine-designs (neu)
    static/themes/         Designs (aus 0.7)
    static/js/
      main.js              verdrahtet alles
      speicher.js          Chats/Ordner (localStorage) + Ereignisse
      chat.js              Nachrichten, Senden, Streaming
      seitenleiste.js      Chatliste, Ordner, Menü
      profil.js            Profil, Inventar, "+EXP"
      quizblock.js         Quiz aus dem Chat (nicht quiz.js = Wartespiel!)
      dialog.js            "Löschen?"-Fenster
      spielmodus.js, spiele.js, flappy.js, snake.js, quiz.js   Spiel-Modus (aus 0.7)
      themes.js, theme-switcher.js, auswahl.js, api.js

## Hinweise

- Chats und Ordner liegen weiter unter den Schlüsseln `simple-ki-chats` / `simple-ki-folders`
  im Browser – vorhandene Chats aus simple-ki bleiben also erhalten (gleiche Adresse localhost:5000).
- Inventar → "Design": Einträge in `daten/stats.json` (`items.background`) mit `"theme": "<id>"`
  wechseln das Design. Freigeschaltet wird über `inventory.backgrounds.unlocked` im Profil.
- Im Wikipedia-Modus gehen höchstens die letzten 8 Nachrichten mit (`MAX_VERLAUF_WIKI`),
  weil das Kontextfenster (`num_ctx` 4096) sonst überläuft.
- Behoben: Die Option „Bild: League of Legends“ zeigte auf nicht vorhandene `.svg`-Dateien.
- Neues Design: `themes/<id>.css`, Eintrag in `js/themes.js` und bei Bedarf `--r`/`--fs`
  in `css/bausteine-designs.css`.
