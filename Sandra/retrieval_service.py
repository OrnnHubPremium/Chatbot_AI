
from database import get_connection
from embedding_service import embed_query, get_model
from pgvector.psycopg import register_vector
from pgvector import Vector
from time import perf_counter


def retrieve(question, top_k=5):

    question = question.strip()

    if not question:
        raise ValueError("Die Frage darf nicht leer sein.")

    if not 1 <= top_k <= 20:
        raise ValueError("Top-K muss zwischen 1 und 20 liegen.")

    total_start = perf_counter()

    # 1. Benutzerfrage in einen Vektor umwandeln
    start = perf_counter()

    query_vector = embed_query(question)

    embedding_time = perf_counter() - start

    # 2. Aehnliche Chunks in PostgreSQL suchen
    start = perf_counter()

    with get_connection() as conn:

        register_vector(conn)

        with conn.cursor() as cursor:

            cursor.execute("""
                SELECT
                    c.id,
                    c.chunk_index,
                    c.content,
                    d.title,
                    d.source_url,
                    d.license,
                    c.embedding <=> %s AS distance

                FROM document_chunks c

                JOIN documents d
                    ON c.document_id = d.id

                WHERE c.embedding IS NOT NULL

                ORDER BY distance ASC

                LIMIT %s;
            """, (
                Vector(query_vector.tolist()),
                top_k
            ))

            rows = cursor.fetchall()

    retrieval_time = perf_counter() - start

    # 3. Suchergebnisse strukturieren
    results = []

    for row in rows:

        results.append({

            "chunk_id": row[0],
            "chunk_index": row[1],
            "content": row[2],
            "title": row[3],
            "source_url": row[4],
            "license": row[5],
            "similarity": 1 - float(row[6])

        })

    total_time = perf_counter() - total_start

    return {

        "question": question,
        "results": results,

        "performance": {
            "embedding_ms": round(
                embedding_time * 1000, 2
            ),
            "retrieval_ms": round(
                retrieval_time * 1000, 2
            ),
            "total_ms": round(
                total_time * 1000, 2
            )
        }
    }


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

        response = retrieve(question)

        print("\nSUCHERGEBNISSE")
        print("-" * 50)

        for rank, result in enumerate(
            response["results"], start=1
        ):

            print("\nRang:", rank)
            print("Dokument:", result["title"])
            print("Chunk-ID:", result["chunk_id"])

            print(
                "Aehnlichkeit:",
                round(result["similarity"], 4)
            )

            print(
                "Inhalt:",
                result["content"][:250] + "..."
            )

            print("Quelle:", result["source_url"])

        print("\nPERFORMANCE")
        print("-" * 50)

        for name, value in response["performance"].items():
            print(name, ":", value, "ms")
