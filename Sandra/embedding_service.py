
from sentence_transformers import SentenceTransformer
from functools import lru_cache
from time import perf_counter

MODEL_NAME = "intfloat/multilingual-e5-small"


@lru_cache(maxsize=1)
def get_model():
    return SentenceTransformer(
        MODEL_NAME,
        device="cpu"
    )


def embed_text(text):
    model = get_model()

    return model.encode(
        "passage: " + text,
        normalize_embeddings=True
    )


def embed_query(question):
    model = get_model()

    return model.encode(
        "query: " + question,
        normalize_embeddings=True
    )


if __name__ == "__main__":

    start = perf_counter()
    model = get_model()
    loading_time = perf_counter() - start

    text = "Gamification verwendet spielerische Elemente."

    start = perf_counter()
    vector = embed_text(text)
    embedding_time = perf_counter() - start

    print("Modell:", MODEL_NAME)
    print("Dimensionen:", len(vector))
    print("Erste 10 Werte:", vector[:10])
    print("Ladezeit:", round(loading_time, 3), "Sekunden")
    print("Embedding-Zeit:", round(embedding_time, 3), "Sekunden")
