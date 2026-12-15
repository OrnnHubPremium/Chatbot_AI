
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from typing import Literal
from database import get_connection
from rag_api import router as rag_router
import psycopg

app = FastAPI(title="Lumi Backend")

app.include_router(rag_router)


class ChatRequest(BaseModel):
    message: str = Field(
        min_length=1,
        max_length=2000
    )
    mode: Literal["learning", "assistant"] = "assistant"


class ChatResponse(BaseModel):
    answer: str
    mode: str


@app.get("/")
def home():
    return {"message": "Willkommen bei Lumi!"}


@app.get("/api/health")
def health_check():
    return {
        "status": "online",
        "service": "Lumi Backend"
    }


@app.post("/api/chat", response_model=ChatResponse)
def chat(request: ChatRequest):
    return {
        "answer": f"Du hast folgende Frage gestellt: {request.message}",
        "mode": request.mode
    }


@app.get("/api/health/db")
def database_health():
    try:
        with get_connection() as conn:
            with conn.cursor() as cursor:
                cursor.execute("SELECT current_database();")
                result = cursor.fetchone()

        return {
            "status": "connected",
            "database": result[0]
        }

    except psycopg.Error:
        raise HTTPException(
            status_code=503,
            detail="Datenbank nicht erreichbar"
        )
