
from context_service import build_context
from time import perf_counter
import re


def answer_question(question, generate_answer, top_k=5):

    total_start = perf_counter()

    # 1. Kontext vorbereiten
    response = build_context(question, top_k)

    # 2. Fehlendes Wissen behandeln
    if response["status"] == "insufficient_knowledge":

        return {
            "status": "insufficient_knowledge",
            "question": question,
            "answer": response["answer"],
            "sources": [],
            "performance": {
                **response["performance"],
                "generation_ms": 0.0,
                "rag_total_ms": round(
                    (perf_counter() - total_start) * 1000,
                    2
                )
            }
        }

    # 3. Antwort mit dem Sprachmodell generieren
    start = perf_counter()

    answer = generate_answer(response["messages"])

    generation_time = perf_counter() - start

    # 4. Quellen-IDs aus der Antwort extrahieren
    # Beispiel: [S1], [S2]
    cited_ids = set(
        re.findall(r"\[(S\d+)\]", answer)
    )

    # 5. Verfuegbare Quellen-IDs bestimmen
    available_ids = {
        source["source_id"]
        for source in response["sources"]
    }

    # 6. Ungueltige Quellen-IDs identifizieren
    invalid_ids = cited_ids - available_ids

    # 7. Pruefen, ob die Quellenreferenzen gueltig sind
    citations_valid = (
        bool(cited_ids)
        and not invalid_ids
    )

    # 8. Tatsaechlich zitierte Quellen zuordnen
    cited_sources = [
        source
        for source in response["sources"]
        if source["source_id"] in cited_ids
    ]

    # 9. Antwortstatus bestimmen
    if citations_valid:

        status = "answer_generated"

    else:

        status = "citation_error"

        # Unbelegte Antwort nicht an den Benutzer geben
        answer = (
            "Ich konnte die Antwort nicht zuverlaessig "
            "mit den gefundenen Quellen belegen."
        )

        cited_sources = []

    # 10. Gesamte Verarbeitungszeit berechnen
    total_time = perf_counter() - total_start

    # 11. Strukturiertes Ergebnis zurueckgeben
    return {
        "status": status,
        "question": question,
        "answer": answer,
        "sources": cited_sources,

        "source_validation": {
            "has_citations": bool(cited_ids),
            "invalid_source_ids": sorted(invalid_ids),
            "valid": citations_valid
        },

        "performance": {
            **response["performance"],

            "generation_ms": round(
                generation_time * 1000,
                2
            ),

            "rag_total_ms": round(
                total_time * 1000,
                2
            )
        }
    }
