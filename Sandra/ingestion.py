
from database import get_connection
from loader import load_wikipedia
from chunker import split_into_chunks


def import_document(title):

    # 1. Dokument abrufen
    document = load_wikipedia(title)

    # 2. Dokument in Chunks zerlegen
    chunks = split_into_chunks(document["content"])

    if not chunks:
        raise ValueError("Keine Chunks vorhanden")

    # 3. Datenbankverbindung herstellen
    with get_connection() as conn:
        with conn.cursor() as cursor:

            # 4. Duplikate pruefen
            cursor.execute(
                """
                SELECT id FROM documents
                WHERE source_url = %s
                """,
                (document["source_url"],)
            )

            if cursor.fetchone() is not None:
                print("Dokument bereits importiert:", title)
                return

            # 5. Dokument speichern
            cursor.execute(
                """
                INSERT INTO documents
                    (title, source_url, license)
                VALUES (%s, %s, %s)
                RETURNING id
                """,
                (
                    document["title"],
                    document["source_url"],
                    document["license"]
                )
            )

            document_id = cursor.fetchone()[0]

            # 6. Chunks speichern
            for index, content in enumerate(chunks):

                cursor.execute(
                    """
                    INSERT INTO document_chunks
                        (document_id, chunk_index, content)
                    VALUES (%s, %s, %s)
                    """,
                    (document_id, index, content)
                )

    print("Dokument importiert:", title)
    print("Dokument-ID:", document_id)
    print("Anzahl Chunks:", len(chunks))


if __name__ == "__main__":

    titles = [
        "Gamification",
        "Künstliche Intelligenz",
        "Maschinelles Lernen",
        "Programmierschnittstelle",
        "Docker (Software)"
    ]

    for title in titles:
        import_document(title)