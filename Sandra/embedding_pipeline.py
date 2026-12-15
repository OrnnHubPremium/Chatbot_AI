
from database import get_connection
from embedding_service import embed_text, get_model
from pgvector.psycopg import register_vector
from pgvector import Vector
from time import perf_counter


def generate_embeddings():

    total_start = perf_counter()

    # 1. Chunks ohne Embedding abrufen
    with get_connection() as conn:
        with conn.cursor() as cursor:

            cursor.execute("""
                SELECT id, content
                FROM document_chunks
                WHERE embedding IS NULL
                ORDER BY id;
            """)

            chunks = cursor.fetchall()

    if not chunks:
        print("Alle Chunks besitzen bereits ein Embedding.")
        return

    print("Zu verarbeitende Chunks:", len(chunks))

    # 2. Modell laden
    start = perf_counter()

    model = get_model()

    loading_time = perf_counter() - start

    # 3. Embeddings berechnen
    start = perf_counter()

    embeddings = []

    for index, (chunk_id, content) in enumerate(
        chunks, start=1
    ):

        tokens = model.tokenizer.encode(
            "passage: " + content,
            truncation=False,
            add_special_tokens=True
        )

        if len(tokens) > model.max_seq_length:
            raise ValueError(
                f"Chunk {chunk_id} ist zu lang."
            )

        embedding = embed_text(content)

        if len(embedding) != 384:
            raise ValueError("Falsche Vektordimension")

        embeddings.append(
            (Vector(embedding.tolist()), chunk_id)
        )

        print(
            f"Chunk {index}/{len(chunks)} berechnet"
        )

    calculation_time = perf_counter() - start

    # 4. Embeddings in PostgreSQL speichern
    start = perf_counter()

    with get_connection() as conn:

        register_vector(conn)

        with conn.cursor() as cursor:

            cursor.executemany("""
                UPDATE document_chunks
                SET embedding = %s
                WHERE id = %s
                  AND embedding IS NULL;
            """, embeddings)

            saved_count = cursor.rowcount

    database_time = perf_counter() - start

    total_time = perf_counter() - total_start

    # 5. Zusammenfassung
    print("\nEMBEDDING-PIPELINE ABGESCHLOSSEN")
    print("-" * 40)

    print("Gespeicherte Embeddings:", saved_count)
    print("Dimensionen:", 384)

    print("Modellladezeit:",
          round(loading_time, 3), "Sekunden")

    print("Berechnungszeit:",
          round(calculation_time, 3), "Sekunden")

    print("Speicherzeit:",
          round(database_time, 3), "Sekunden")

    print("Gesamtzeit:",
          round(total_time, 3), "Sekunden")

    print("Durchschnitt pro Chunk:",
          round(calculation_time / len(chunks), 3),
          "Sekunden")


if __name__ == "__main__":
    generate_embeddings()
