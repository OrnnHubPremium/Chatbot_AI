
from embedding_service import embed_text, embed_query, get_model
from time import perf_counter
import numpy as np


question = (
    "Wie kann man Mitarbeitende durch "
    "spielerische Elemente motivieren?"
)

documents = [
    "Gamification verwendet spielerische Elemente zur Motivation.",

    "Game elements can increase employee motivation.",

    "Belohnungssysteme können die Mitarbeitermotivation steigern.",

    "Docker ermöglicht die Ausführung von Anwendungen in Containern.",

    "PostgreSQL ist ein relationales Datenbankmanagementsystem."
]


# Modell vorladen
get_model()


# Benutzerfrage in einen Vektor umwandeln
start = perf_counter()

query_vector = embed_query(question)

query_time = perf_counter() - start


# Ähnlichkeit zwischen Frage und Dokumenten berechnen
results = []

for document in documents:

    document_vector = embed_text(document)

    similarity = float(
        np.dot(query_vector, document_vector)
    )

    results.append({
        "document": document,
        "similarity": similarity
    })


# Ergebnisse nach Ähnlichkeit sortieren
results.sort(
    key=lambda result: result["similarity"],
    reverse=True
)


# Ergebnisse ausgeben
print("\nBenutzerfrage:", question)

print(
    "Query-Embedding-Zeit:",
    round(query_time, 3),
    "Sekunden"
)

print("\nSuchergebnisse:")

for rank, result in enumerate(results, start=1):

    print("\nRang:", rank)

    print(
        "Ähnlichkeit:",
        round(result["similarity"], 4)
    )

    print("Text:", result["document"])
