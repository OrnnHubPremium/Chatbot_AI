
from retrieval_service import retrieve
from embedding_service import get_model


# Experimenteller Schwellenwert fuer relevante Chunks
SIMILARITY_THRESHOLD = 0.82


def check_relevance(
    question,
    top_k=5,
    threshold=SIMILARITY_THRESHOLD
):

    # 1. Semantische Suche ausfuehren
    response = retrieve(question, top_k)

    results = response["results"]

    # 2. Hoechste Aehnlichkeit bestimmen
    best_similarity = max(
        (result["similarity"] for result in results),
        default=0.0
    )

    # 3. Relevante Chunks filtern
    relevant_chunks = []

    for result in results:
        if result["similarity"] >= threshold:
            relevant_chunks.append(result)

    # 4. Ergebnis bewerten
    if not relevant_chunks:

        status = "insufficient_knowledge"

        message = (
            "In meiner Wissensdatenbank wurden keine "
            "ausreichend relevanten Informationen gefunden."
        )

    else:

        status = "knowledge_found"

        message = (
            "Potenziell relevante Wissensinhalte gefunden."
        )

    # 5. Strukturiertes Ergebnis zurueckgeben
    return {
        "question": question,
        "status": status,
        "message": message,
        "threshold": threshold,
        "best_similarity": best_similarity,
        "total_results": len(results),
        "relevant_count": len(relevant_chunks),
        "results": relevant_chunks,

        # Fuer den sichtbaren Denkprozess: ALLE Kandidaten
        # (auch die unter dem Schwellenwert)
        "candidates": [
            {
                "title": result["title"],
                "chunk_id": result["chunk_id"],
                "similarity": round(result["similarity"], 4),
                "accepted": result["similarity"] >= threshold
            }
            for result in results
        ],

        "performance": response["performance"]
    }


# Interaktiver Test
if __name__ == "__main__":

    print("Embedding-Modell wird geladen...")
    get_model()

    while True:

        question = input(
            "\nDeine Frage (exit zum Beenden): "
        ).strip()

        if question.lower() == "exit":
            break

        if not question:
            continue

        response = check_relevance(question)

        print("\nRELEVANZPRUEFUNG")
        print("-" * 40)

        print("Status:", response["status"])
        print("Meldung:", response["message"])
        print("Schwellenwert:", response["threshold"])

        print(
            "Beste Aehnlichkeit:",
            round(response["best_similarity"], 4)
        )

        print(
            "Gefundene Chunks:",
            response["total_results"]
        )

        print(
            "Akzeptierte Chunks:",
            response["relevant_count"]
        )

        for result in response["results"]:

            print("\nDokument:", result["title"])
            print("Chunk-ID:", result["chunk_id"])

            print(
                "Aehnlichkeit:",
                round(result["similarity"], 4)
            )

            print(
                "Inhalt:",
                result["content"][:250]
            )

        print("\nPERFORMANCE")
        print("-" * 40)

        for name, value in response["performance"].items():
            print(name, ":", value, "ms")
