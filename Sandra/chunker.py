
def split_into_chunks(text, chunk_size=200, overlap=40):

    if chunk_size <= 0:
        raise ValueError("Chunk-Groesse muss positiv sein")

    if overlap < 0 or overlap >= chunk_size:
        raise ValueError("Ungueltiger Overlap")

    words = text.split()

    chunks = []

    step = chunk_size - overlap

    for start in range(0, len(words), step):

        end = min(start + chunk_size, len(words))

        chunk = " ".join(words[start:end])

        chunks.append(chunk)

        if end == len(words):
            break

    return chunks

if __name__ == "__main__":

    from loader import load_wikipedia

    document = load_wikipedia("Gamification")

    chunks = split_into_chunks(document["content"])

    print("Dokument:", document["title"])

    print("Anzahl Woerter:",
          len(document["content"].split()))

    print("Anzahl Chunks:", len(chunks))

    for index, chunk in enumerate(chunks[:3]):

        print("\nChunk:", index + 1)

        print("Anzahl Woerter:", len(chunk.split()))

        print("Inhalt:", chunk[:300])
