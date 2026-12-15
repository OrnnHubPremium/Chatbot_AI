
from rag_service import answer_question
from embedding_service import get_model
from unittest.mock import Mock
import json


# Embedding-Modell einmal laden
print("Embedding-Modell wird geladen...")
get_model()


# ==================================================
# TEST 1: WISSEN VORHANDEN + GUELTIGE QUELLE
# ==================================================

print("\nTEST 1: WISSEN VORHANDEN")

mock_llm = Mock(
    return_value=(
        "Gamification verwendet spielerische "
        "Elemente zur Motivation. [S1]"
    )
)

result = answer_question(
    question="Was ist Gamification?",
    generate_answer=mock_llm
)

assert result["status"] == "answer_generated"
assert result["source_validation"]["valid"] is True
assert result["source_validation"]["has_citations"] is True
assert len(result["sources"]) > 0

mock_llm.assert_called_once()

print(json.dumps(
    result,
    ensure_ascii=False,
    indent=2
))

print("TEST 1 BESTANDEN")


# ==================================================
# TEST 2: WISSEN FEHLT
# ==================================================

print("\nTEST 2: WISSEN FEHLT")

mock_llm.reset_mock()

result = answer_question(
    question="Wie kocht man Reis?",
    generate_answer=mock_llm
)

assert result["status"] == "insufficient_knowledge"
assert result["sources"] == []

# Llama darf nicht aufgerufen werden
mock_llm.assert_not_called()

print(json.dumps(
    result,
    ensure_ascii=False,
    indent=2
))

print("TEST 2 BESTANDEN")


# ==================================================
# TEST 3: UNGUELTIGE QUELLEN-ID
# ==================================================

print("\nTEST 3: UNGUELTIGE QUELLE")

mock_llm.reset_mock()

mock_llm.return_value = (
    "Gamification verwendet spielerische "
    "Elemente zur Motivation. [S99]"
)

result = answer_question(
    question="Was ist Gamification?",
    generate_answer=mock_llm
)

assert result["status"] == "citation_error"
assert result["source_validation"]["valid"] is False

assert (
    result["source_validation"]["invalid_source_ids"]
    == ["S99"]
)

assert result["sources"] == []
assert "[S99]" not in result["answer"]

mock_llm.assert_called_once()

print(json.dumps(
    result,
    ensure_ascii=False,
    indent=2
))

print("TEST 3 BESTANDEN")


# ==================================================
# TEST 4: ANTWORT OHNE QUELLENANGABEN
# ==================================================

print("\nTEST 4: KEINE QUELLENANGABEN")

mock_llm.reset_mock()

mock_llm.return_value = (
    "Gamification verwendet spielerische "
    "Elemente zur Motivation."
)

result = answer_question(
    question="Was ist Gamification?",
    generate_answer=mock_llm
)

assert result["status"] == "citation_error"

assert (
    result["source_validation"]["has_citations"]
    is False
)

assert (
    result["source_validation"]["valid"]
    is False
)

assert result["sources"] == []

mock_llm.assert_called_once()

print(json.dumps(
    result,
    ensure_ascii=False,
    indent=2
))

print("TEST 4 BESTANDEN")


# ==================================================
# ABSCHLUSS
# ==================================================

print("\n" + "=" * 45)
print("ALLE VIER TESTS BESTANDEN")
print("=" * 45)
