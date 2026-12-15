# Lumi Backend – quellenbasierter KI-Wissensassistent

Backend für **Lumi**, einen KI-Wissensassistenten mit Gamifizierung (Semesterprojekt an der EAH Jena).
Lumi beantwortet Fragen mit einem lokalen Sprachmodell (Llama über Ollama) und zeigt **echte Quellen** und einen **sichtbaren Denkprozess**.

## Funktionen

- **RAG mit eigener Wissensdatenbank:** PostgreSQL + pgvector, Embeddings mit `intfloat/multilingual-e5-small`
- **Öffentliche Quellen als Fallback:** Wikipedia (live) und optional das offene Web über SearXNG
- **Auswahl nach Bedeutung:** Gelesene Seiten werden in Abschnitte geteilt und per Embedding mit der Frage verglichen
- **Echte Quellenangaben:** Antworten mit `[1]`, `[2]` sowie Titel, Seite, Abrufdatum und Link; jede Quellen-ID wird geprüft
- **Llama-Wissen, klar markiert:** Steht die Antwort in keiner Quelle, darf Llama aus eigenem Wissen antworten. Die Antwort bekommt dann den Hinweis „nicht mit Quellen überprüft“
- **Sichtbarer Denkprozess:** Jeder Schritt (Datenbank → Websuche → Textstellen → Antwort → Quellenprüfung) wird mit Zeit live gestreamt
- **Schutz:** Fragen nach internen Zugangsdaten werden nicht gesucht; fremde Seiten werden sicher geladen (keine internen Adressen, Größen- und Zeitlimits)

## Ablauf einer Frage

```
Frage
 ├─ 1. Frage prüfen (keine Zugangsdaten)
 ├─ 2. Interne Wissensdatenbank (pgvector)  ── passt? ─→ Antwort mit Quelle
 ├─ 3. Websuche (Wikipedia + SearXNG, parallel)
 ├─ 4. Seiten lesen → passende Textstellen nach Bedeutung wählen
 ├─ 5. Ein Llama-Aufruf: Antwort aus den Quellen [S1] oder markiertes Llama-Wissen [MODELL]
 └─ 6. Quellen prüfen → Antwort mit [1], [2] und Quellenliste
```

## Projektstruktur

| Datei | Aufgabe |
|---|---|
| `main.py` | FastAPI-App |
| `rag_api.py` | Endpunkte `/api/rag/chat`, `/api/rag/chat/stream`, `/api/rag/demo` |
| `public_rag_service.py` | Hauptablauf, Denkprozess, Quellenprüfung und -format |
| `context_service.py`, `relevance_service.py`, `retrieval_service.py` | Suche in der eigenen Datenbank |
| `query_service.py` | Frage → Suchbegriffe |
| `web_search_service.py` | Wikipedia- und Websuche, sicheres Laden von Seiten |
| `passage_ranker.py` | Textstellen nach Bedeutung auswählen |
| `model_knowledge_service.py` | Eigenes Wissen von Llama (markiert) |
| `llm_service.py` | Verbindung zu Ollama |
| `loader.py`, `chunker.py`, `ingestion.py`, `embedding_*.py` | Dokumente laden, zerlegen, einbetten |
| `static/lumi_demo.html` | Demo-Seite mit Live-Denkprozess |
| `test_public_rag_service.py` | Offline-Tests (ohne Datenbank, Internet und Ollama) |

## Installation

Voraussetzungen: Python 3.11+, Docker Desktop, [Ollama](https://ollama.com)

```bash
# 1. Python-Umgebung
python -m venv .venv
.venv\Scripts\activate            # Windows (macOS/Linux: source .venv/bin/activate)
python -m pip install -r requirements.txt

# 2. Einstellungen
copy .env.example .env                                   # Werte anpassen
copy searxng\settings.example.yml searxng\settings.yml   # eigenen secret_key eintragen

# 3. Datenbank + Websuche starten
docker compose up -d

# 4. Sprachmodell
ollama pull llama3.2

# 5. Server starten
uvicorn main:app --port 8001 --reload
```

Demo-Seite: http://127.0.0.1:8001/api/rag/demo
API-Dokumentation: http://127.0.0.1:8001/docs

## API

`POST /api/rag/chat` – komplette Antwort

```json
{ "message": "Was ist die Hauptstadt von Deutschland?", "model": "llama3.2" }
```

Wichtige Felder der Antwort:

| Feld | Bedeutung |
|---|---|
| `answer` / `answer_markdown` | Antwort mit `[1]` bzw. mit Links und Quellenliste |
| `sources[]` | `number`, `title`, `url`, `site`, `citation`, `license` |
| `knowledge_origin` | `local_database`, `wikipedia_live`, `public_web`, `llama_model` (ohne Quelle!), `none` |
| `thinking_process` | Liste der Schritte mit Status, Details und Zeit |
| `status` | `answer_generated`, `model_answer_unverified`, `insufficient_knowledge`, `citation_error` |

`POST /api/rag/chat/stream` – Server-Sent Events: `event: step` (je Schritt, live) und `event: result` (Endergebnis).

## Tests

```bash
python -m unittest -v test_public_rag_service.py
```

## Hinweise

- Auf einem Laptop ohne Grafikkarte dauert eine Antwort mit `llama3.2` ca. 30–60 s. Schneller: `llama3.2:1b` oder ein Rechner mit GPU.
- Wikipedia-Inhalte stehen unter [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.de); Lumi zeigt Quelle und Lizenz an.
