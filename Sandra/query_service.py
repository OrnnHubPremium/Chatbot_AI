"""Lumi - Frage verstehen: Benutzerfrage -> kurze Suchanfragen.

Problem vorher: "Was ist die Hauptstadt von Deutschland?" wurde zu
"die Hauptstadt von Deutschland" und ging 1:1 an die Suche.
Jetzt:
  1. Das Sprachmodell formuliert 1-3 kurze Suchanfragen (JSON).
  2. Zusaetzlich immer eine Stichwort-Version ohne Fuellwoerter
     (funktioniert auch, wenn das Modell ausfaellt).
"""

import json
import logging
import re


LOGGER = logging.getLogger(__name__)

MAX_QUERIES = 3

# Fuellwoerter, die fuer eine Suche nichts bedeuten
STOPWORDS = set("""
was wer wie wo wann warum wieso weshalb welche welcher welches welchen
ist sind war waren wird werden wurde wurden hat haben hatte kann kannst
koennen konnte bitte mal mir mich uns du ihr sie es man ich wir
gib gebe gibt sag sage sagen nenn nenne nennen erklaer erklaere erklaeren
erklär erkläre erklären zeig zeige beschreibe beschreib definiere
der die das den dem des ein eine einer eines einem einen
von vom im in ins zu zur zum am an auf aus bei mit nach ueber über fuer für
und oder aber auch noch denn so dann
eigentlich genau ungefaehr ungefähr gerne bedeutet bedeutung heisst heißt
""".split())

REWRITE_PROMPT = """
Du bist ein Suchassistent. Wandle die Benutzerfrage in 1 bis 3
kurze Suchanfragen um (je 1 bis 5 Stichwoerter), mit denen man
passende Artikel in Wikipedia oder im Web findet.

Regeln:
- Beantworte die Frage NICHT.
- Korrigiere Tipp- und Grammatikfehler.
- Verwende die Sprache der Frage.
- Antworte nur mit JSON im Format:
  {"suchanfragen": ["...", "..."]}
""".strip()


def keyword_query(question):
    """Stichwort-Version: Fuellwoerter und Satzzeichen entfernen."""

    words = re.findall(r"[\wÄÖÜäöüß\-]+", question)

    keywords = [
        w for w in words
        if w.casefold() not in STOPWORDS and len(w) > 1
    ]

    return " ".join(keywords) or question.strip(" ?!.")


def _parse_queries(raw):

    if isinstance(raw, dict):
        data = raw
    else:
        try:
            data = json.loads(raw)
        except (TypeError, ValueError):
            return []

    values = (
        data.get("suchanfragen")
        or data.get("queries")
        or data.get("search_queries")
        or []
    ) if isinstance(data, dict) else []

    queries = []
    for value in values if isinstance(values, list) else []:
        if isinstance(value, str):
            value = " ".join(value.split())[:100]
            if value:
                queries.append(value)

    return queries


def understand_question(question, rewrite_fn=None):
    """Liefert {"queries": [...], "method": "...", "keywords": "..."}.

    rewrite_fn(messages) -> JSON-Text oder dict (z. B. llm_service.generate_json).
    """

    keywords = keyword_query(question)
    llm_queries = []
    method = "stichwoerter"

    if rewrite_fn is not None:
        try:
            raw = rewrite_fn([
                {"role": "system", "content": REWRITE_PROMPT},
                {"role": "user", "content": question}
            ])
            llm_queries = _parse_queries(raw)
            if llm_queries:
                method = "sprachmodell + stichwoerter"
        except Exception:
            LOGGER.warning(
                "Lumi: Umformulierung fehlgeschlagen, nutze Stichwoerter.",
                exc_info=True
            )

    queries = []
    seen = set()
    # Stichwort-Version immer behalten (sicherer Fallback)
    for query in llm_queries[:MAX_QUERIES - 1] + [keywords]:
        key = query.casefold()
        if key not in seen:
            seen.add(key)
            queries.append(query)

    return {
        "queries": queries[:MAX_QUERIES],
        "keywords": keywords,
        "method": method
    }
