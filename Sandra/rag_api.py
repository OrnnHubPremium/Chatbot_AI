"""Lumi RAG-API.

Endpunkte:
  POST /api/rag/chat          -> komplette Antwort inkl. "thinking_process"
  POST /api/rag/chat/stream   -> Live-Stream (Server-Sent Events):
                                 event "step"   = ein Schritt des Denkprozesses
                                 event "result" = fertige Antwort mit Quellen
  GET  /api/rag/demo          -> Demo-Seite fuer das Team
"""

import asyncio
import json
import logging
import os
import threading
from functools import partial
from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from public_rag_service import answer_with_public_fallback
from llm_service import generate_answer_detailed, generate_json, warmup


LOGGER = logging.getLogger(__name__)

# Frueher 1: Mit nur einem Treffer wurde oft ein falscher
# Abschnitt genommen und dann zu Wikipedia gewechselt.
TOP_K = 3

DEMO_PAGE = Path(__file__).with_name("static") / "lumi_demo.html"


def _warmup():
    """Embedding-Modell und Ollama beim Start im Hintergrund laden."""
    try:
        from embedding_service import get_model
        get_model().encode(["query: test"], normalize_embeddings=True)
        LOGGER.info("Embedding-Modell vorgeladen.")
    except Exception:
        LOGGER.warning("Embedding-Modell konnte nicht vorgeladen werden.")
    warmup()


if os.getenv("LUMI_WARMUP", "1") != "0":
    threading.Thread(target=_warmup, daemon=True).start()


# Suchbegriffe per Llama kosten auf der CPU ca. 20-30 s extra.
# Standard: schnelle Stichwort-Suche. Einschalten: LUMI_LLM_QUERIES=1
USE_LLM_QUERIES = os.getenv("LUMI_LLM_QUERIES", "0") == "1"


router = APIRouter(
    prefix="/api/rag",
    tags=["Lumi RAG"]
)


class RagChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    # Optional: Ollama-Modell aus dem Frontend (z. B. "llama3.2:latest")
    model: str | None = Field(
        default=None, max_length=100, pattern=r"^[A-Za-z0-9._:/-]+$"
    )


def _llm_functions(request):
    """Antwort- und JSON-Funktion fuer das gewaehlte Modell."""
    return (
        partial(generate_answer_detailed, model=request.model),
        partial(generate_json, model=request.model),
    )


def _clean_question(request):

    question = request.message.strip()

    if not question:
        raise HTTPException(
            status_code=422,
            detail="Bitte eine Frage eingeben."
        )

    return question


@router.post("/chat")
async def rag_chat(request: RagChatRequest):

    question = _clean_question(request)
    answer_fn, json_fn = _llm_functions(request)

    return await run_in_threadpool(
        answer_with_public_fallback,
        question,
        answer_fn,
        TOP_K,
        rewrite_fn=json_fn if USE_LLM_QUERIES else None,
        knowledge_fn=json_fn
    )


@router.post("/chat/stream")
async def rag_chat_stream(request: RagChatRequest):

    question = _clean_question(request)
    answer_fn, json_fn = _llm_functions(request)

    loop = asyncio.get_running_loop()
    queue = asyncio.Queue()

    # Wird aus dem Worker-Thread aufgerufen -> thread-sicher weiterreichen
    def on_step(step):
        loop.call_soon_threadsafe(queue.put_nowait, ("step", step))

    async def run_pipeline():
        try:
            result = await run_in_threadpool(
                answer_with_public_fallback,
                question,
                answer_fn,
                TOP_K,
                on_step,
                json_fn if USE_LLM_QUERIES else None,
                json_fn
            )
        except Exception:
            LOGGER.exception("Lumi: Fehler in der RAG-Pipeline")
            result = {
                "status": "error",
                "question": question,
                "answer": "Interner Fehler. Bitte spaeter erneut versuchen.",
                "sources": []
            }
        await queue.put(("result", result))

    task = asyncio.create_task(run_pipeline())

    async def events():
        try:
            while True:
                kind, data = await queue.get()
                payload = json.dumps(data, ensure_ascii=False, default=str)
                yield f"event: {kind}\ndata: {payload}\n\n"
                if kind == "result":
                    break
        finally:
            if not task.done():
                task.cancel()

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"}
    )


@router.get("/demo", include_in_schema=False)
def demo_page():
    return FileResponse(DEMO_PAGE, media_type="text/html")
