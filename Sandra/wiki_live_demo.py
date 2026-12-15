"""Read-only demo: aktuelle öffentliche Wikipedia-Inhalte suchen und abrufen.

Voraussetzungen im Lumi-Backend:
  pip install requests beautifulsoup4 python-dotenv
  .env: WIKI_USER_AGENT='Lumi-Demo/0.1 (kontakt: deine-e-mail@example.org)'

Aufruf:
  .\\.venv\\Scripts\\python.exe wiki_live_demo.py

Bewusst separat vom Chat: Dieser Prototyp ruft Quellen ab, erzeugt aber
keine KI-Antwort und verändert weder PostgreSQL noch bestehende API-Routen.
"""

import os
import re
from datetime import datetime, timezone
from urllib.parse import quote

import requests
from bs4 import BeautifulSoup
from dotenv import load_dotenv

load_dotenv()

WIKIPEDIA_BASE = "https://de.wikipedia.org/w/rest.php/v1"
USER_AGENT = os.getenv("WIKI_USER_AGENT", "").strip()


def simplify_query(question: str) -> str:
    """Häufige deutsche Frageanfänge für Wikipedia-Suchbegriffe entfernen."""
    query = question.strip().rstrip(" ?!.\t\n")
    prefixes = (
        r"^(?:was (?:ist|sind|bedeutet) |"
        r"wie funktioniert |"
        r"erkl(?:ä|ae)re (?:mir )?(?:bitte )?|"
        r"wer (?:ist|war) )"
    )
    return re.sub(prefixes, "", query, flags=re.IGNORECASE).strip() or query


def fetch_public_wikipedia(question: str, accept_title=None) -> dict:
    """accept_title: optionale Funktion title -> bool. Es werden bis zu 5
    Suchtreffer geprueft und der erste passende genommen (frueher: nur Treffer 1)."""
    if not USER_AGENT:
        raise ValueError(
            "WIKI_USER_AGENT fehlt in deiner .env. "
            "Bitte einen eigenen User-Agent mit Kontaktadresse setzen."
        )
    query = simplify_query(question)
    if not query or len(query) > 200:
        raise ValueError("Bitte eine kurze Suchfrage mit maximal 200 Zeichen eingeben.")

    headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    # Suchanfrage: Wikipedia REST API; feste Domain, keine vom Benutzer gelieferten URLs.
    search_response = requests.get(
        f"{WIKIPEDIA_BASE}/search/page",
        params={"q": query, "limit": 5},
        headers=headers,
        timeout=(5, 15),
    )
    search_response.raise_for_status()
    matches = search_response.json().get("pages", [])
    candidates = [
        (m.get("title") or m.get("key") or "") for m in matches
    ]
    if not matches:
        return {"status": "not_found", "query": query, "results": [], "candidates": []}

    # Ersten Treffer nehmen, dessen Titel zur Frage passt.
    page = None
    for match in matches:
        match_title = match.get("title") or match.get("key") or ""
        if accept_title is None or accept_title(match_title):
            page = match
            break
    if page is None:
        return {
            "status": "no_matching_title",
            "query": query,
            "results": [],
            "candidates": candidates,
        }
    title = page.get("title") or page.get("key") or ""
    key = page.get("key") or title.replace(" ", "_")
    if not key:
        return {"status": "not_found", "query": query, "results": []}

    content_response = requests.get(
        f"{WIKIPEDIA_BASE}/page/{quote(key, safe='')}/with_html",
        headers=headers,
        timeout=(5, 15),
    )
    content_response.raise_for_status()
    data = content_response.json()

    soup = BeautifulSoup(data.get("html", ""), "html.parser")
    for tag in soup.select("table, style, script, sup.reference, .mw-editsection"):
        tag.decompose()

    paragraphs = []
    for p in soup.find_all("p"):
        value = p.get_text(" ", strip=True)
        if len(value) >= 70:
            paragraphs.append(value)
        if len(paragraphs) == 3:
            break
    excerpt = "\n\n".join(paragraphs)[:1800]

    latest = data.get("latest") or {}
    revision = latest.get("id")
    article_url = "https://de.wikipedia.org/wiki/" + quote(key.replace(" ", "_"), safe="")
    cited_url = (
        f"https://de.wikipedia.org/wiki/Special:PermanentLink/{revision}"
        if revision else article_url
    )

    return {
        "status": "found" if excerpt else "no_extract",
        "query": query,
        "title": title,
        "content": excerpt,
        "source_url": cited_url,
        "article_url": article_url,
        "retrieved_at_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "candidates": candidates,
        "note": "Live-Quellenabruf; noch keine generierte RAG-Antwort.",
    }


if __name__ == "__main__":
    print("Lumi | Live-Wikipedia-Abfrage (Demonstration)")
    question = input("Frage (z. B. Was ist Quantencomputing?): ").strip()
    try:
        result = fetch_public_wikipedia(question)
        if result["status"] == "not_found":
            print("Keine Wikipedia-Seite gefunden. Suchbegriff bitte präzisieren.")
        else:
            print("\nTitel:", result["title"])
            print("Quelle:", result["source_url"])
            print("Abgerufen (UTC):", result["retrieved_at_utc"])
            print("\nTextauszug:\n", result["content"] or "Kein Fließtext extrahiert")
            print("\nHinweis:", result["note"])
    except (requests.RequestException, ValueError) as error:
        print("Abruf fehlgeschlagen:", error)
