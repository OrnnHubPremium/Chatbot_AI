# Lumi – Update 3: Llama-Wissen + offene Websuche + echte Quellen

Sicherung der ursprünglichen Dateien: `backup_2026-12-07/`

## Was ist neu?

### 1. Fragen verstehen (`query_service.py`)
Vorher ging die Frage fast 1:1 an Wikipedia. Danach wurde geprüft, ob der **Artikeltitel in der Frage vorkommt**.
„Was ist die Hauptstadt von Deutschland?“ → Artikel „Berlin“ wurde abgelehnt, weil „Berlin“ nicht in der Frage steht.
„Gebe mir die von Deutschland die Hauptstadt“ → Artikel „Deutschland“ passte zum Titel → falsche Antwort „Deutschland“.

Jetzt:
- Das Sprachmodell formuliert 1–3 kurze Suchanfragen (JSON-Modus von Ollama).
- Zusätzlich gibt es immer eine Stichwort-Version ohne Füllwörter: beide Fragen → „Hauptstadt Deutschland“.
- Fällt das Modell aus, laufen die Stichwörter allein weiter.

### 2. Auswahl nach Bedeutung statt nach Titel (`passage_ranker.py`)
Alle gelesenen Seiten werden in Abschnitte zerlegt (120 Wörter). Jeder Abschnitt wird mit eurem Embedding-Modell (`multilingual-e5-small`) mit der Frage verglichen. Nur die 4 ähnlichsten Abschnitte (mindestens 0.80, höchstens 2 pro Seite) gehen an das Sprachmodell.
Den Schwellenwert könnt ihr in der `.env` ändern: `PUBLIC_MIN_SIMILARITY=0.80`.

### 3. Öffentliche Quellen (`web_search_service.py`)
- **Wikipedia**: immer aktiv. Es werden mehrere Artikel gelesen, nicht nur der erste Treffer.
- **Offenes Web über SearXNG**: eine eigene Meta-Suchmaschine im Docker-Container. Sie fragt mehrere Suchmaschinen gleichzeitig ab, ohne API-Schlüssel.
- Sicherheit: nur http/https, keine internen Adressen (localhost, 192.168…), höchstens 2 MB pro Seite, Timeouts.

### 4. Echte Quellenangaben
Intern verwendet das Modell weiter `[S1]`, damit die Prüfung funktioniert. Der Benutzer sieht aber:

```
Die Hauptstadt von Deutschland ist Berlin. [1]

Quellen
1. Berlin – Wikipedia (abgerufen am 2026-12-07)
   https://de.wikipedia.org/wiki/Special:PermanentLink/...
```

Neue Felder in der API-Antwort:
- `answer` – Text mit [1], [2]
- `answer_markdown` – Text mit klickbaren [1]-Links und der Quellenliste
- `sources[].number`, `sources[].citation`, `sources[].url`, `sources[].site`
- `answer_raw` – Originaltext des Modells mit [S1] (zur Fehlersuche)

## Update 3/4: Eigenes Wissen von Llama – mit nur EINEM Llama-Aufruf

Auf dem Laptop (nur CPU) liest Llama ca. 16 Token/s. Jeder Llama-Aufruf kostet daher 30–50 s. Deshalb:

1. **Interne Datenbank** – passt etwas, wird nur damit geantwortet.
2. **Websuche** mit Stichwörtern (ohne Llama, schnell).
3. **Ein Llama-Aufruf** mit den besten Textstellen:
   - Antwort steht in den Quellen → Antwort mit [1], [2].
   - Antwort steht nicht drin, Llama weiß sie sicher → Llama schreibt `[MODELL]` → Status `model_answer_unverified` mit Hinweis „nicht mit Quellen überprüft“.
4. **Findet das Web gar nichts**, wird Llama einmal direkt gefragt (`model_knowledge_service.py`).

Suchbegriffe per Llama (genauer, aber ca. 20–30 s langsamer): `LUMI_LLM_QUERIES=1` in der `.env`.

Tipps für mehr Tempo: Laptop am Netzteil, Windows-Energiemodus „Beste Leistung“, oder kleineres Modell (`llama3.2:1b`).

Abschalten in der `.env`: `LUMI_MODEL_KNOWLEDGE=0`

Für das Frontend (Gamification-Team):

| `knowledge_origin` | Bedeutung |
|---|---|
| `local_database` | aus der internen Datenbank, mit Quelle |
| `wikipedia_live` / `public_web` | aus öffentlichen Quellen, mit Quelle |
| `llama_model` | nur Llama-Wissen, **ohne** Quelle (Hinweis anzeigen!) |
| `none` | keine Antwort |

## Installation

1. In der `.env` ergänzen:
   ```
   SEARXNG_URL=http://127.0.0.1:8888
   ```
   (Ohne diese Zeile sucht Lumi nur in Wikipedia.)
2. Container starten (Datenbank + Suche):
   ```
   docker compose up -d
   ```
   Test im Browser: http://127.0.0.1:8888 sollte eine Suchseite zeigen.
3. Tests (ohne Datenbank, Internet und Ollama):
   ```
   .\.venv\Scripts\python.exe -m unittest -v test_public_rag_service.py
   ```
4. Server starten und Demo öffnen:
   ```
   .\.venv\Scripts\uvicorn.exe main:app --reload
   ```
   http://127.0.0.1:8000/api/rag/demo

## Denkprozess-Schritte

`frage_pruefen` → `lokale_suche` → `lokale_bewertung` → `frage_verstehen` → `oeffentliche_suche` → `seiten_lesen` → `passagen_bewerten` → `antwort_generieren` → `quellen_pruefen` → `fertig`

## Tipp: besseres Modell
`llama3.2` (3B) ist klein und im Deutschen schwach. Wenn euer Rechner es schafft (ca. 8 GB RAM frei):
```
ollama pull qwen2.5:7b
```
`.env`: `OLLAMA_MODEL=qwen2.5:7b`. Mit sichtbarem Modell-Denken: `qwen3:4b` + `LUMI_THINK=1`.

## Dateien

| Datei | Status |
|---|---|
| `model_knowledge_service.py` | neu (Update 3) |
| `query_service.py` | neu |
| `web_search_service.py` | neu |
| `passage_ranker.py` | neu |
| `searxng/settings.yml` | neu |
| `public_rag_service.py` | öffentlicher Teil neu, Quellenformat |
| `llm_service.py` | + `generate_json` |
| `rag_api.py` | übergibt `generate_json` |
| `docker-compose.yml` | + Dienst `searxng` |
| `static/lumi_demo.html` | neue Schritte, Quellenliste |
| `test_public_rag_service.py` | 35 Tests |
