"""Lumi - Eigenes Wissen des Sprachmodells (Llama) nutzen.

Ablauf in public_rag_service.py:
  1. Interne Datenbank
  2. Websuche -> Antwort mit echten Quellen
  3. Stehen die Antwort nicht in den Quellen: Llama-Wissen (markiert)
  4. Findet das Web nichts: dieser Aufruf -> Llama-Wissen (markiert)

Geschwindigkeit: Dieser eigene Aufruf passiert nur noch, wenn das Web
NICHTS liefert. Sonst nutzt Llama sein Wissen direkt im Antwort-Aufruf
(Markierung [MODELL], siehe public_rag_service.py).

Das Modell soll ehrlich sagen, wenn es etwas nicht sicher weiss.
"""

import json
import logging
import os


LOGGER = logging.getLogger(__name__)

# In .env abschaltbar: LUMI_MODEL_KNOWLEDGE=0
ENABLED = os.getenv("LUMI_MODEL_KNOWLEDGE", "1").strip().lower() in (
    "1", "true", "yes"
)

USABLE_CONFIDENCE = ("hoch", "mittel")

KNOWLEDGE_PROMPT = """
Du bist Lumi, ein Wissensassistent. Beantworte die Frage NUR aus
deinem eigenen allgemeinen Wissen, kurz und sachlich (maximal
2 Saetze, auf Deutsch).

Sei ehrlich:
- Wenn du die Antwort nicht sicher weisst, setze "weiss_es" auf false.
- Bei aktuellen Ereignissen, Preisen, Personen in aktuellen Aemtern,
  Gesetzen oder internen Firmendaten: "weiss_es" = false.
- Erfinde nichts.

Antworte nur als JSON:
{"weiss_es": true, "antwort": "...", "sicherheit": "hoch"}
("sicherheit" ist "hoch", "mittel" oder "niedrig")
""".strip()


def ask_model_knowledge(question, knowledge_fn):
    """Gibt {"known", "answer", "confidence", "usable"} zurueck
    oder None, wenn der Schritt abgeschaltet ist oder fehlschlaegt."""

    if not ENABLED or knowledge_fn is None:
        return None

    try:
        raw = knowledge_fn([
            {"role": "system", "content": KNOWLEDGE_PROMPT},
            {"role": "user", "content": question}
        ])
        data = raw if isinstance(raw, dict) else json.loads(raw)
    except Exception:
        LOGGER.warning("Lumi: Modellwissen nicht verfuegbar.", exc_info=True)
        return None

    if not isinstance(data, dict):
        return None

    known = data.get("weiss_es") is True
    answer = data.get("antwort")
    answer = " ".join(answer.split())[:600] if isinstance(answer, str) else ""
    confidence = str(data.get("sicherheit", "")).strip().lower()

    queries = []
    for value in data.get("suchanfragen") or []:
        if isinstance(value, str) and value.strip():
            queries.append(" ".join(value.split())[:100])

    usable = (
        known
        and bool(answer)
        and confidence in USABLE_CONFIDENCE
    )

    return {
        "known": known,
        "answer": answer,
        "confidence": confidence or "unbekannt",
        "usable": usable,
        # Spart einen eigenen Modellaufruf fuer die Suchbegriffe
        "queries": queries[:2]
    }
