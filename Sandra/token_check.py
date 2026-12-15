
from database import get_connection
from embedding_service import get_model
from statistics import mean


def check_token_lengths():

    # Embedding-Modell und Tokenizer laden
    model = get_model()
    tokenizer = model.tokenizer

    # Maximale Eingabelaenge des Modells
    max_tokens = model.max_seq_length

    # Alle Chunks aus PostgreSQL abrufen
    with get_connection() as conn:
        with conn.cursor() as cursor:

            cursor.execute("""
                SELECT c.id, d.title,
                       c.chunk_index, c.content
                FROM document_chunks c
                JOIN documents d
                    ON c.document_id = d.id
                ORDER BY c.id;
            """)

            chunks = cursor.fetchall()

    if not chunks:
        print("Keine Chunks vorhanden.")
        return

    token_lengths = []
    oversized_chunks = []

    for chunk_id, title, chunk_index, content in chunks:

        tokens = tokenizer.encode(
            "passage: " + content,
            add_special_tokens=True,
            truncation=False
        )

        token_count = len(tokens)

        token_lengths.append(token_count)

        if token_count > max_tokens:

            oversized_chunks.append({
                "id": chunk_id,
                "title": title,
                "chunk_index": chunk_index,
                "tokens": token_count
            })

    # Zusammenfassung
    print("\nTOKEN-ANALYSE")
    print("-" * 40)

    print("Modelllimit:", max_tokens)
    print("Anzahl Chunks:", len(chunks))
    print("Minimum:", min(token_lengths))
    print("Maximum:", max(token_lengths))
    print("Durchschnitt:", round(mean(token_lengths), 2))

    print("Gueltige Chunks:",
          len(chunks) - len(oversized_chunks))

    print("Zu lange Chunks:",
          len(oversized_chunks))

    # Problematische Chunks anzeigen
    if oversized_chunks:

        print("\nPROBLEMATISCHE CHUNKS:")

        for chunk in oversized_chunks:

            print(
                "ID:", chunk["id"],
                "| Dokument:", chunk["title"],
                "| Index:", chunk["chunk_index"],
                "| Token:", chunk["tokens"]
            )

    else:
        print("\nAlle Chunks sind fuer das Modell geeignet.")


if __name__ == "__main__":
    check_token_lengths()
