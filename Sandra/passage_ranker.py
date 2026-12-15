"""Lumi - Passende Textstellen nach BEDEUTUNG auswaehlen.

Vorher: Ein Wikipedia-Artikel galt nur als passend, wenn sein TITEL
in der Frage vorkam. "Was ist die Hauptstadt von Deutschland?"
-> Artikel "Berlin" wurde abgelehnt (Berlin steht nicht in der Frage).

Jetzt: Alle gelesenen Seiten werden in kurze Abschnitte zerlegt.
Jeder Abschnitt wird mit dem Embedding-Modell (multilingual-e5-small)
mit der Frage verglichen. Nur die aehnlichsten Abschnitte gehen an
das Sprachmodell - egal, wie die Frage formuliert ist.
"""

import os

import numpy as np

from chunker import split_into_chunks
from embedding_service import get_model


# Mindest-Aehnlichkeit fuer oeffentliche Abschnitte (e5: ca. 0.78-0.83)
MIN_SIMILARITY = float(os.getenv("PUBLIC_MIN_SIMILARITY", "0.80"))

TOP_PASSAGES = 3          # so viele Abschnitte gehen an das Modell (weniger = schneller)
MAX_PER_PAGE = 2          # hoechstens so viele aus derselben Seite

# Kleiner Vorteil fuer Wikipedia gegenueber beliebigen Webseiten
# (nur fuer die Reihenfolge; die angezeigte Aehnlichkeit bleibt echt)
WIKIPEDIA_BONUS = 0.015
PASSAGE_WORDS = 70        # kuerzer = Llama liest weniger = schneller
PASSAGE_OVERLAP = 15


def _embed(texts, prefix):
    model = get_model()
    return np.asarray(model.encode(
        [prefix + t for t in texts],
        normalize_embeddings=True,
        batch_size=32,
    ))


def rank_passages(question, pages, top_n=TOP_PASSAGES,
                  min_similarity=MIN_SIMILARITY):
    """Gibt (ausgewaehlte_abschnitte, beste_aehnlichkeit, anzahl) zurueck.

    Jeder Abschnitt: {"page_index", "text", "similarity"}
    """

    passages = []
    for page_index, page in enumerate(pages):
        for chunk in split_into_chunks(
            page["text"], PASSAGE_WORDS, PASSAGE_OVERLAP
        ):
            # Seitentitel voranstellen: hilft dem Vergleich
            passages.append({
                "page_index": page_index,
                "text": chunk,
                "embed_text": f"{page['title']}: {chunk}",
            })

    if not passages:
        return [], 0.0, 0

    question_vector = _embed([question], "query: ")[0]
    passage_vectors = _embed([p["embed_text"] for p in passages], "passage: ")

    similarities = passage_vectors @ question_vector

    for passage, similarity in zip(passages, similarities):
        passage["similarity"] = round(float(similarity), 4)
        del passage["embed_text"]

    def score(p):
        bonus = (WIKIPEDIA_BONUS
                 if pages[p["page_index"]].get("provider") == "wikipedia" else 0.0)
        return p["similarity"] + bonus

    passages.sort(key=score, reverse=True)
    best = max(p["similarity"] for p in passages)

    selected, per_page = [], {}
    for passage in passages:
        if passage["similarity"] < min_similarity:
            continue
        count = per_page.get(passage["page_index"], 0)
        if count >= MAX_PER_PAGE:
            continue
        per_page[passage["page_index"]] = count + 1
        selected.append(passage)
        if len(selected) >= top_n:
            break

    return selected, best, len(passages)
