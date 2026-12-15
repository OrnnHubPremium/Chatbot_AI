
from embedding_service import get_model
from rag_service import answer_question
from llm_service import generate_answer

print("Embedding-Modell wird geladen...")
get_model()

question = "Was ist Gamification?"

print("\nBenutzerfrage:", question)

result = answer_question(
    question=question,
    generate_answer=generate_answer,
    top_k=1
)

print("\nSTATUS:")
print(result["status"])

print("\nLLAMA-ANTWORT:")
print(result["answer"])

print("\nQUELLEN:")
for source in result["sources"]:
    print(source["source_id"], source["title"])
    print(source["url"])

if "source_validation" in result:
    print("\nQUELLENVALIDIERUNG:")
    print(result["source_validation"])

print("\nPERFORMANCE:")
print(result["performance"])