"""Lumi - Verbindung zu Ollama.

WICHTIGE AENDERUNG (Fehlerbehebung):
Frueher wurde hier eine ZUSAETZLICHE System-Anweisung vorangestellt, die ein
anderes Quellenformat verlangt hat ("[Abkuerzung in Fliesstext]: Titel ...").
Das widersprach dem Format [S1], [S2] aus context_service / public_rag_service.
Das Modell hat deshalb oft kein [S1] geschrieben -> die Quellenpruefung hat
JEDE Antwort abgelehnt ("Ich konnte die Antwort nicht zuverlaessig ...").
Jetzt kommen alle Regeln nur noch aus dem RAG-Service (eine einzige Quelle).
"""

import logging
import os

import requests


LOGGER = logging.getLogger(__name__)

OLLAMA_URL = os.getenv("OLLAMA_URL", "http://127.0.0.1:11434/api/chat")

# Modell ueber .env aenderbar, z. B. OLLAMA_MODEL=qwen3:4b
MODEL_NAME = os.getenv("OLLAMA_MODEL", "llama3.2")

# Nur fuer "Denk-Modelle" (z. B. qwen3, deepseek-r1) sinnvoll.
# LUMI_THINK=1 -> Ollama liefert zusaetzlich den Gedankengang des Modells.
THINK = os.getenv("LUMI_THINK", "0").strip().lower() in ("1", "true", "yes")


def _call_ollama(messages, json_mode=False, max_tokens=250, model=None):

    payload = {
        "model": model or MODEL_NAME,
        "messages": messages,
        "stream": False,
        "keep_alive": "30m",
        "options": {
            "temperature": 0.2,
            "num_ctx": 2048,   # reicht fuer den kurzen Prompt, spart Speicher/Zeit
            # 200 war oft zu knapp: Antwort wurde vor der
            # Quellenreferenz abgeschnitten.
            "num_predict": max_tokens
        }
    }

    if json_mode:
        # Ollama erzwingt gueltiges JSON
        payload["format"] = "json"
        if THINK:
            payload["think"] = False
    elif THINK:
        payload["think"] = True

    try:
        response = requests.post(
            OLLAMA_URL,
            json=payload,
            timeout=(5, 240)
        )
        response.raise_for_status()

    except requests.exceptions.RequestException as error:
        raise RuntimeError(
            f"Fehler bei der Verbindung zu Ollama: {error}"
        ) from error

    return response.json()


def generate_answer_detailed(messages, model=None):
    """Antwort + (optional) Gedankengang + Kennzahlen."""

    data = _call_ollama(messages, model=model)

    message = data.get("message", {}) or {}
    answer = (message.get("content") or "").strip()
    thinking = (message.get("thinking") or "").strip()

    eval_duration = data.get("eval_duration", 0) or 0
    eval_count = data.get("eval_count", 0) or 0

    stats = {
        "model": model or MODEL_NAME,
        "prompt_tokens": data.get("prompt_eval_count"),
        "answer_tokens": eval_count,
        "tokens_per_second": (
            round(eval_count * 1_000_000_000 / eval_duration, 2)
            if eval_duration > 0 else None
        ),
        "done_reason": data.get("done_reason"),
    }

    LOGGER.info("Ollama: %s", stats)
    LOGGER.debug("Originalantwort des Modells: %s", answer)

    if data.get("done_reason") == "length":
        LOGGER.warning(
            "Ollama: Antwort wurde wegen num_predict abgeschnitten."
        )

    if not answer:
        raise RuntimeError(
            "Das Sprachmodell hat keine Antwort geliefert."
        )

    return {
        "answer": answer,
        "thinking": thinking,
        "stats": stats
    }


def generate_answer(messages, model=None):
    """Kompatibel zum bisherigen Code: liefert nur den Antworttext."""
    return generate_answer_detailed(messages, model)["answer"]


def generate_json(messages, model=None):
    """Kurze JSON-Antwort (z. B. Suchanfragen aus query_service)."""
    data = _call_ollama(messages, json_mode=True, max_tokens=150, model=model)
    return (data.get("message", {}) or {}).get("content", "")


def warmup(model=None):
    """Laedt das Modell schon beim Serverstart in den Speicher.
    Sonst dauert die ERSTE Frage oft 10-30 Sekunden laenger."""
    try:
        requests.post(
            OLLAMA_URL,
            json={"model": model or MODEL_NAME, "messages": [],
                  "keep_alive": "30m"},
            timeout=(3, 120),
        )
        LOGGER.info("Ollama-Modell vorgeladen: %s", model or MODEL_NAME)
    except requests.exceptions.RequestException:
        LOGGER.warning("Ollama-Modell konnte nicht vorgeladen werden.")
