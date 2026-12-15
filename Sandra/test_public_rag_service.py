"""Offline-Regressionstests: ohne PostgreSQL, Internet und Ollama.

Aufruf im Lumi-Projekt:
  .\\.venv\\Scripts\\python.exe -m unittest -v test_public_rag_service.py
"""

import json
import unittest
from contextlib import contextmanager
from unittest.mock import Mock, patch

import numpy as np

import model_knowledge_service
import passage_ranker
import public_rag_service as svc
import query_service
import web_search_service as web


# ------------------------------------------------------------
# Hilfsfunktionen
# ------------------------------------------------------------

def local_context(question, title="Gamification", source_id="S1", status="knowledge_found"):
    knowledge = [{"source_id": source_id, "title": title, "content": "Erklärender, belegter Inhalt."}]
    return {
        "status": status,
        "question": question,
        "sources": [{"source_id": source_id, "title": title, "url": "https://de.wikipedia.org/wiki/Gamification",
                     "license": "CC BY-SA", "similarity": 0.8214}] if status == "knowledge_found" else [],
        "messages": [{"role": "system", "content": "System"},
                     {"role": "user", "content": json.dumps({"question": question, "knowledge": knowledge})}],
        "performance": {"pipeline_ms": 4.0},
    }


def page(title, text, provider="wikipedia", url=None):
    url = url or "https://de.wikipedia.org/wiki/" + title
    return {"title": title, "url": url, "permalink": url + "?oldid=1", "site": "Wikipedia" if provider == "wikipedia" else "example.org",
            "license": None, "text": text, "provider": provider, "retrieved_at_utc": "2026-12-07T18:00:00+00:00"}


@contextmanager
def public(pages=None, selected=None, hits=None, best=0.9):
    """Simuliert Suche, Seitenabruf und Abschnitts-Bewertung."""
    pages = pages if pages is not None else [page("Berlin", "Berlin ist die Hauptstadt Deutschlands.")]
    hits = hits if hits is not None else [{"title": p["title"], "url": p["url"], "provider": p["provider"], "query": "q"} for p in pages]
    if selected is None:
        selected = [{"page_index": 0, "text": pages[0]["text"], "similarity": best}] if pages else []
    with patch.object(svc, "search_all", return_value=(hits, [])) as search, \
         patch.object(svc, "fetch_pages", return_value=(pages, [])) as fetch, \
         patch.object(svc, "rank_passages", return_value=(selected, best, 10)) as rank:
        yield search, fetch, rank


class FakeModel:
    """Mini-Embedding: Wortzaehlung ueber ein festes Vokabular."""
    VOCAB = ["hauptstadt", "deutschland", "berlin", "bier", "fussball"]

    def encode(self, texts, normalize_embeddings=True, batch_size=32):
        vectors = []
        for text in texts:
            t = text.lower()
            v = np.array([1.0 if w in t else 0.0 for w in self.VOCAB]) + 1e-9
            vectors.append(v / np.linalg.norm(v))
        return np.array(vectors)


# ------------------------------------------------------------
# Pipeline
# ------------------------------------------------------------

class PipelineTests(unittest.TestCase):

    def test_local_gamification_only_one_model_call(self):
        question = "Was ist Gamification?"
        llm = Mock(return_value="Spielmechanismen in anderen Bereichen. [S1]")
        with patch.object(svc, "build_context", return_value=local_context(question)), public() as (search, _, _):
            result = svc.answer_with_public_fallback(question, llm)
        self.assertEqual(result["status"], "answer_generated")
        self.assertEqual(result["knowledge_origin"], "local_database")
        llm.assert_called_once()
        search.assert_not_called()

    def test_wrong_local_topic_goes_public(self):
        question = "Was ist die Hauptstadt von Deutschland?"
        llm = Mock(return_value="Berlin ist die Hauptstadt Deutschlands. [S1]")
        with patch.object(svc, "build_context", return_value=local_context(question, "Künstliche Intelligenz")), \
             public() as (search, _, _):
            result = svc.answer_with_public_fallback(question, llm)
        self.assertEqual(result["status"], "answer_generated")
        self.assertEqual(result["knowledge_origin"], "wikipedia_live")
        sent = json.loads(llm.call_args.args[0][-1]["content"])
        self.assertEqual(sent["knowledge"][0]["title"], "Berlin")
        llm.assert_called_once()
        search.assert_called_once()

    def test_capital_question_shows_real_source_not_s1(self):
        """Der Fall aus dem Projekt: Titel "Berlin" steht nicht in der Frage."""
        question = "Was ist die Hauptstadt von Deutschland?"
        llm = Mock(return_value="Die Hauptstadt von Deutschland ist Berlin. [S1]")
        with patch.object(svc, "build_context", return_value=local_context(question, status="insufficient_knowledge")), \
             public():
            result = svc.answer_with_public_fallback(question, llm)
        self.assertEqual(result["answer"], "Die Hauptstadt von Deutschland ist Berlin. [1]")
        self.assertNotIn("[S1]", result["answer_markdown"])
        self.assertIn("https://de.wikipedia.org/wiki/Berlin", result["answer_markdown"])
        self.assertIn("**Quellen**", result["answer_markdown"])
        self.assertEqual(result["sources"][0]["number"], 1)
        self.assertIn("Berlin", result["sources"][0]["citation"])
        self.assertIn("abgerufen am 2026-12-07", result["sources"][0]["citation"])

    def test_web_source_sets_public_web_origin(self):
        question = "Was ist die Hauptstadt von Deutschland?"
        pages = [page("Berlin", "Berlin ist die Hauptstadt.", "web", "https://example.org/berlin")]
        llm = Mock(return_value="Berlin. [S1]")
        with patch.object(svc, "build_context", return_value=local_context(question, status="insufficient_knowledge")), \
             public(pages=pages):
            result = svc.answer_with_public_fallback(question, llm)
        self.assertEqual(result["knowledge_origin"], "public_web")
        self.assertEqual(result["sources"][0]["site"], "example.org")

    def test_no_public_hits_no_model_call(self):
        question = "Was ist Quantencomputing?"
        llm = Mock()
        with patch.object(svc, "build_context", return_value=local_context(question, status="insufficient_knowledge")), \
             public(pages=[], hits=[]):
            result = svc.answer_with_public_fallback(question, llm)
        self.assertEqual(result["status"], "insufficient_knowledge")
        self.assertEqual(result["public_lookup"], "not_found")
        llm.assert_not_called()

    def test_no_relevant_passage_blocks_answer(self):
        question = "Was ist Quantencomputing?"
        llm = Mock()
        with patch.object(svc, "build_context", return_value=local_context(question, status="insufficient_knowledge")), \
             public(selected=[], best=0.71):
            result = svc.answer_with_public_fallback(question, llm)
        self.assertEqual(result["status"], "insufficient_knowledge")
        self.assertEqual(result["public_lookup"], "relevance_unverified")
        llm.assert_not_called()

    def test_multiple_sources_get_separate_ids(self):
        question = "Was ist die Hauptstadt von Deutschland?"
        pages = [page("Berlin", "Berlin ist die Hauptstadt."), page("Hauptstadt", "Eine Hauptstadt ist ...")]
        selected = [{"page_index": 0, "text": "Berlin ist die Hauptstadt.", "similarity": 0.9},
                    {"page_index": 1, "text": "Eine Hauptstadt ist ...", "similarity": 0.85},
                    {"page_index": 0, "text": "Berlin hat 3,7 Mio. Einwohner.", "similarity": 0.82}]
        llm = Mock(return_value="Berlin ist die Hauptstadt. [S1] Hauptstadt = Regierungssitz. [S2]")
        with patch.object(svc, "build_context", return_value=local_context(question, status="insufficient_knowledge")), \
             public(pages=pages, selected=selected):
            result = svc.answer_with_public_fallback(question, llm)
        sent = json.loads(llm.call_args.args[0][-1]["content"])
        self.assertEqual([k["source_id"] for k in sent["knowledge"]], ["S1", "S2", "S1"])
        self.assertEqual([s["number"] for s in result["sources"]], [1, 2])

    def test_no_citation_is_rejected_after_retry(self):
        question = "Was ist Gamification?"
        llm = Mock(return_value="Gamification nutzt spielerische Elemente.")
        with patch.object(svc, "build_context", return_value=local_context(question)):
            result = svc.answer_with_public_fallback(question, llm)
        self.assertEqual(result["status"], "citation_error")
        self.assertEqual(result["sources"], [])
        self.assertEqual(llm.call_count, 2)

    def test_invalid_source_id_is_rejected(self):
        question = "Was ist Gamification?"
        llm = Mock(return_value="Gamification nutzt spielerische Elemente. [S99]")
        with patch.object(svc, "build_context", return_value=local_context(question)):
            result = svc.answer_with_public_fallback(question, llm)
        self.assertEqual(result["status"], "citation_error")
        self.assertEqual(result["source_validation"]["invalid_source_ids"], ["S99"])

    def test_missing_citation_gets_one_correction_retry(self):
        question = "Was ist Gamification?"
        llm = Mock(side_effect=["Gamification nutzt Spielelemente.", "Gamification nutzt Spielelemente. [S1]"])
        with patch.object(svc, "build_context", return_value=local_context(question)):
            result = svc.answer_with_public_fallback(question, llm)
        self.assertEqual(result["status"], "answer_generated")
        statuses = [s["status"] for s in result["thinking_process"] if s["step"] == "quellen_pruefen"]
        self.assertEqual(statuses, ["warning", "ok"])

    def test_company_wifi_password_not_sent_anywhere(self):
        llm = Mock()
        question = "Wie lautet das WLAN-Passwort bei dotSource?"
        with patch.object(svc, "build_context") as local, public() as (search, _, _):
            result = svc.answer_with_public_fallback(question, llm)
        self.assertEqual(result["public_lookup"], "skipped_private_question")
        llm.assert_not_called()
        local.assert_not_called()
        search.assert_not_called()

    def test_general_password_definition_is_not_blocked(self):
        self.assertFalse(svc.looks_like_secret_request("Was ist ein Passwort?"))

    def test_database_down_still_can_use_public_sources(self):
        question = "Was ist die Hauptstadt von Deutschland?"
        llm = Mock(return_value="Berlin. [S1]")
        with patch.object(svc, "build_context", side_effect=RuntimeError("DB offline")), public():
            result = svc.answer_with_public_fallback(question, llm)
        self.assertEqual(result["status"], "answer_generated")
        steps = [(s["step"], s["status"]) for s in result["thinking_process"]]
        self.assertIn(("lokale_suche", "failed"), steps)

    def test_second_local_source_does_not_send_unrelated_context(self):
        question = "Was ist Gamification?"
        c = local_context(question, "Künstliche Intelligenz")
        c["sources"].append({"source_id": "S2", "title": "Gamification", "similarity": 0.825})
        content = json.loads(c["messages"][-1]["content"])
        content["knowledge"].append({"source_id": "S2", "title": "Gamification", "content": "Punkte und Badges."})
        c["messages"][-1]["content"] = json.dumps(content)
        llm = Mock(return_value="Gamification nutzt Punkte. [S2]")
        with patch.object(svc, "build_context", return_value=c):
            result = svc.answer_with_public_fallback(question, llm, top_k=2)
        sent = json.loads(llm.call_args.args[0][-1]["content"])
        self.assertEqual([k["source_id"] for k in sent["knowledge"]], ["S2"])
        self.assertEqual(result["sources"][0]["number"], 1)

    def test_high_similarity_without_title_match_is_accepted(self):
        question = "Wie motiviert man Mitarbeitende mit Punkten und Badges?"
        c = local_context(question, "Gamification")
        c["sources"][0]["similarity"] = 0.9
        llm = Mock(return_value="Mit Punkten und Badges. [S1]")
        with patch.object(svc, "build_context", return_value=c), public() as (search, _, _):
            result = svc.answer_with_public_fallback(question, llm)
        self.assertEqual(result["knowledge_origin"], "local_database")
        search.assert_not_called()

    def test_synonyms(self):
        self.assertTrue(svc.local_title_matches("Was ist Gamifizierung?", "Gamification"))
        self.assertTrue(svc.local_title_matches("Was ist eine API?", "Programmierschnittstelle"))
        self.assertFalse(svc.local_title_matches("Was ist Quantencomputing?", "Gamification"))

    def test_detailed_llm_result_with_model_thinking(self):
        question = "Was ist Gamification?"
        llm = Mock(return_value={"answer": "Spielelemente. [S1]", "thinking": "S1 erklärt es.", "stats": {}})
        with patch.object(svc, "build_context", return_value=local_context(question)):
            result = svc.answer_with_public_fallback(question, llm)
        gen = [s for s in result["thinking_process"] if s["step"] == "antwort_generieren" and s["status"] == "ok"][0]
        self.assertEqual(gen["details"]["model_thinking"], "S1 erklärt es.")

    def test_thinking_process_order_and_live_callback(self):
        question = "Was ist die Hauptstadt von Deutschland?"
        llm = Mock(return_value="Berlin. [S1]")
        rewrite = Mock(return_value='{"suchanfragen": ["Hauptstadt Deutschland", "Berlin"]}')
        steps = []
        with patch.object(svc, "build_context", return_value=local_context(question, "Künstliche Intelligenz")), \
             public() as (search, _, _):
            result = svc.answer_with_public_fallback(question, llm, on_step=steps.append, rewrite_fn=rewrite)
        names = [s["step"] for s in result["thinking_process"]]
        for a, b in [("lokale_suche", "lokale_bewertung"), ("lokale_bewertung", "frage_verstehen"),
                     ("frage_verstehen", "oeffentliche_suche"), ("oeffentliche_suche", "seiten_lesen"),
                     ("seiten_lesen", "passagen_bewerten"), ("passagen_bewerten", "antwort_generieren")]:
            self.assertLess(names.index(a), names.index(b))
        self.assertEqual(steps, result["thinking_process"])
        self.assertEqual(search.call_args.args[0], ["Hauptstadt Deutschland", "Berlin"])
        self.assertEqual(result["thinking_summary"]["search_order"][0], "Interne Wissensdatenbank")


# ------------------------------------------------------------
# Frage verstehen
# ------------------------------------------------------------

class QueryTests(unittest.TestCase):

    def test_keywords_for_both_formulations(self):
        self.assertEqual(query_service.keyword_query("Was ist die Hauptstadt von Deutschland?"),
                         "Hauptstadt Deutschland")
        self.assertEqual(query_service.keyword_query("Gebe mir die von Deutschland die Hauptstadt"),
                         "Deutschland Hauptstadt")

    def test_llm_queries_plus_keywords(self):
        rewrite = Mock(return_value='{"suchanfragen": ["Hauptstadt Deutschland", "Berlin Hauptstadt"]}')
        r = query_service.understand_question("Gebe mir die von Deutschland die Hauptstadt", rewrite)
        self.assertEqual(r["queries"], ["Hauptstadt Deutschland", "Berlin Hauptstadt", "Deutschland Hauptstadt"])

    def test_llm_failure_falls_back_to_keywords(self):
        rewrite = Mock(side_effect=RuntimeError("Ollama aus"))
        r = query_service.understand_question("Was ist die Hauptstadt von Deutschland?", rewrite)
        self.assertEqual(r["queries"], ["Hauptstadt Deutschland"])
        self.assertEqual(r["method"], "stichwoerter")

    def test_bad_llm_json_is_ignored(self):
        r = query_service.understand_question("Was ist Docker?", Mock(return_value="kein json"))
        self.assertEqual(r["queries"], ["Docker"])


# ------------------------------------------------------------
# Abschnitte nach Bedeutung + Quellenformat
# ------------------------------------------------------------

class RankingAndFormatTests(unittest.TestCase):

    def test_ranker_finds_berlin_passage_without_title_in_question(self):
        pages = [page("Bier", "Bier in Deutschland ist sehr beliebt. " * 5),
                 page("Berlin", "Berlin ist die Hauptstadt von Deutschland. " * 5)]
        with patch.object(passage_ranker, "get_model", return_value=FakeModel()):
            selected, best, total = passage_ranker.rank_passages("Hauptstadt Deutschland", pages)
        self.assertTrue(selected)
        self.assertEqual({p["page_index"] for p in selected}, {1})
        self.assertGreaterEqual(best, passage_ranker.MIN_SIMILARITY)

    def test_ranker_returns_nothing_below_threshold(self):
        pages = [page("Fussball", "Fussball ist ein Sport. " * 5)]
        with patch.object(passage_ranker, "get_model", return_value=FakeModel()):
            selected, best, _ = passage_ranker.rank_passages("Hauptstadt Deutschland", pages)
        self.assertEqual(selected, [])

    def test_format_numbers_in_order_of_appearance(self):
        sources = [{"source_id": "S1", "title": "A", "url": "https://a.de"},
                   {"source_id": "S2", "title": "B", "url": "https://b.de"}]
        text, md, numbered = svc.format_answer("Satz eins. [S2] Satz zwei. [S1]", sources)
        self.assertEqual(text, "Satz eins. [1] Satz zwei. [2]")
        self.assertEqual([s["title"] for s in numbered], ["B", "A"])
        self.assertIn("[[1]](https://b.de)", md)


# ------------------------------------------------------------
# Websuche: Sicherheit und Mischung der Anbieter
# ------------------------------------------------------------

class WebSearchTests(unittest.TestCase):

    def test_internal_addresses_are_blocked(self):
        for url in ["http://127.0.0.1:5432/", "http://localhost/admin", "file:///etc/passwd"]:
            with self.assertRaises(ValueError):
                web._safe_get(url)

    def test_providers_are_mixed(self):
        wiki_hits = [{"provider": "wikipedia", "url": f"https://w/{i}", "title": str(i), "rank": i} for i in (1, 2, 3)]
        web_hits = [{"provider": "web", "url": f"https://e/{i}", "title": str(i), "rank": i} for i in (1, 2)]
        with patch.object(web, "SEARXNG_URL", "http://x"), \
             patch.object(web, "search_wikipedia", return_value=wiki_hits), \
             patch.object(web, "search_searxng", return_value=web_hits):
            hits, errors = web.search_all(["q"])
        self.assertEqual([h["provider"] for h in hits[:4]], ["wikipedia", "web", "wikipedia", "web"])
        self.assertEqual(errors, [])


# ------------------------------------------------------------
# Eigenes Wissen von Llama
# ------------------------------------------------------------

KNOWS = '{"weiss_es": true, "antwort": "Die Hauptstadt von Deutschland ist Berlin.", "sicherheit": "hoch"}'
UNSURE = '{"weiss_es": false, "antwort": "", "sicherheit": "niedrig"}'


class ModelKnowledgeTests(unittest.TestCase):

    def run_q(self, knowledge, llm, **public_kwargs):
        question = "Was ist die Hauptstadt von Deutschland?"
        with patch.object(svc, "build_context", return_value=local_context(question, status="insufficient_knowledge")), \
             public(**public_kwargs) as (search, fetch, rank):
            result = svc.answer_with_public_fallback(question, llm, knowledge_fn=knowledge)
        return result, search, rank

    def test_sourced_answer_needs_only_one_llama_call(self):
        knowledge = Mock(return_value=KNOWS)
        llm = Mock(return_value="Berlin ist die Hauptstadt Deutschlands. [S1]")
        result, _, _ = self.run_q(knowledge, llm)
        self.assertEqual(result["status"], "answer_generated")
        llm.assert_called_once()
        knowledge.assert_not_called()          # kein zweiter Llama-Aufruf
        system = llm.call_args.args[0][0]["content"]
        self.assertIn("[MODELL]", system)      # Llama darf eigenes Wissen markieren

    def test_marked_model_answer_when_sources_lack_it(self):
        knowledge = Mock(return_value=KNOWS)
        llm = Mock(return_value="Die Hauptstadt ist Berlin. [MODELL]")
        result, _, _ = self.run_q(knowledge, llm)
        self.assertEqual(result["status"], "model_answer_unverified")
        self.assertEqual(result["knowledge_origin"], "llama_model")
        self.assertEqual(result["answer"], "Die Hauptstadt ist Berlin.")
        self.assertIn("nicht mit Quellen", result["answer_markdown"])
        llm.assert_called_once()                # keine Korrekturrunde
        knowledge.assert_not_called()
        names = [s["step"] for s in result["thinking_process"]]
        self.assertIn("modellwissen", names)

    def test_marker_with_valid_source_counts_as_sourced(self):
        llm = Mock(return_value="Berlin. [S1] [MODELL]")
        result, _, _ = self.run_q(Mock(return_value=KNOWS), llm)
        self.assertEqual(result["status"], "answer_generated")
        self.assertNotIn("MODELL", result["answer"])

    def test_no_web_source_asks_model_knowledge_once(self):
        knowledge = Mock(return_value=KNOWS)
        llm = Mock()
        result, _, _ = self.run_q(knowledge, llm, pages=[], hits=[])
        self.assertEqual(result["status"], "model_answer_unverified")
        self.assertIn("Berlin", result["answer"])
        self.assertEqual(result["sources"], [])
        knowledge.assert_called_once()
        llm.assert_not_called()

    def test_unsure_model_and_no_web_gives_no_answer(self):
        result, _, _ = self.run_q(Mock(return_value=UNSURE), Mock(), pages=[], hits=[])
        self.assertEqual(result["status"], "insufficient_knowledge")
        step = [s for s in result["thinking_process"] if s["step"] == "modellwissen"][0]
        self.assertEqual(step["status"], "warning")

    def test_model_failure_does_not_break_pipeline(self):
        result, _, _ = self.run_q(Mock(side_effect=RuntimeError("Ollama aus")), Mock(), pages=[], hits=[])
        self.assertEqual(result["status"], "insufficient_knowledge")

    def test_marker_ignored_when_model_knowledge_disabled(self):
        llm = Mock(return_value="Berlin. [MODELL]")
        with patch.object(model_knowledge_service, "ENABLED", False):
            result, _, _ = self.run_q(Mock(return_value=KNOWS), llm)
        self.assertEqual(result["status"], "citation_error")
        self.assertNotIn("[MODELL]", llm.call_args_list[0].args[0][0]["content"])

    def test_local_answer_does_not_ask_model_knowledge(self):
        question = "Was ist Gamification?"
        knowledge = Mock(return_value=KNOWS)
        with patch.object(svc, "build_context", return_value=local_context(question)):
            svc.answer_with_public_fallback(question, Mock(return_value="Spiel. [S1]"), knowledge_fn=knowledge)
        knowledge.assert_not_called()

    def test_low_confidence_is_not_usable(self):
        r = model_knowledge_service.ask_model_knowledge(
            "x", Mock(return_value='{"weiss_es": true, "antwort": "Vielleicht.", "sicherheit": "niedrig"}'))
        self.assertFalse(r["usable"])

    def test_can_be_disabled(self):
        with patch.object(model_knowledge_service, "ENABLED", False):
            self.assertIsNone(model_knowledge_service.ask_model_knowledge("x", Mock(return_value=KNOWS)))


if __name__ == "__main__":
    unittest.main(verbosity=2)
