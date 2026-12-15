"""Lumi - Oeffentliche Quellen suchen und lesen.

Anbieter:
  - Wikipedia (immer aktiv, kein Schluessel noetig)
  - SearXNG (optional): eigene Meta-Suchmaschine im Docker-Container.
    Sie fragt mehrere Suchmaschinen gleichzeitig ab (z. B. DuckDuckGo,
    Bing, Brave) -> Zugriff auf das offene Web.
    Aktivieren in .env:  SEARXNG_URL=http://127.0.0.1:8888

Sicherheit beim Laden fremder Seiten:
  - nur http/https
  - keine internen Adressen (localhost, 10.x, 192.168.x ...)
  - Groessenlimit, Timeout, nur HTML/Text
"""

import ipaddress
import logging
import os
import socket

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from urllib.parse import quote, urljoin, urlparse

import requests
from bs4 import BeautifulSoup
from dotenv import load_dotenv


load_dotenv()

LOGGER = logging.getLogger(__name__)

WIKIPEDIA_LANG = os.getenv("WIKIPEDIA_LANG", "de")
WIKIPEDIA_BASE = f"https://{WIKIPEDIA_LANG}.wikipedia.org/w/rest.php/v1"
WIKIPEDIA_LICENSE = "https://creativecommons.org/licenses/by-sa/4.0/deed.de"

SEARXNG_URL = os.getenv("SEARXNG_URL", "").strip().rstrip("/")

USER_AGENT = os.getenv(
    "WIKI_USER_AGENT", "Lumi-Prototyp/0.2 (Hochschulprojekt)"
).strip()

RESULTS_PER_QUERY = 3          # Treffer je Suchanfrage und Anbieter
MAX_PAGES = 4                  # hoechstens so viele Seiten lesen
MAX_PAGE_BYTES = 2_000_000     # 2 MB
MAX_TEXT_CHARS = 5000          # Text je Seite (fuer schnelles Ranking)
TIMEOUT = (3, 6)               # (Verbinden, Lesen) in Sekunden

# Seiten, die meist keinen sinnvollen Text liefern
BLOCKED_DOMAINS = (
    "youtube.com", "youtu.be", "facebook.com", "instagram.com",
    "tiktok.com", "x.com", "twitter.com", "pinterest.",
)


def _now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _headers():
    return {"User-Agent": USER_AGENT}


# ============================================================
# 1. SUCHE
# ============================================================

def search_wikipedia(query, limit=RESULTS_PER_QUERY):

    response = requests.get(
        f"{WIKIPEDIA_BASE}/search/page",
        params={"q": query, "limit": limit},
        headers=_headers(),
        timeout=TIMEOUT,
    )
    response.raise_for_status()

    results = []
    for page in response.json().get("pages", []):
        key = page.get("key") or ""
        title = page.get("title") or key
        if not key:
            continue
        results.append({
            "provider": "wikipedia",
            "title": title,
            "key": key,
            "url": (
                f"https://{WIKIPEDIA_LANG}.wikipedia.org/wiki/"
                + quote(key.replace(" ", "_"), safe="")
            ),
            "snippet": page.get("description") or "",
            "query": query,
            "rank": len(results) + 1,
        })

    return results


def search_searxng(query, limit=RESULTS_PER_QUERY):

    if not SEARXNG_URL:
        return []

    response = requests.get(
        f"{SEARXNG_URL}/search",
        params={
            "q": query,
            "format": "json",
            "language": WIKIPEDIA_LANG,
            "safesearch": 1,
        },
        headers=_headers(),
        timeout=TIMEOUT,
    )
    response.raise_for_status()

    results = []
    for item in response.json().get("results", []):
        url = item.get("url") or ""
        if not url.startswith(("http://", "https://")):
            continue
        host = (urlparse(url).hostname or "").lower()
        if any(b in host for b in BLOCKED_DOMAINS):
            continue
        # Wikipedia wird schon direkt abgefragt
        if host.endswith("wikipedia.org"):
            continue
        results.append({
            "provider": "web",
            "title": (item.get("title") or url)[:200],
            "url": url,
            "snippet": (item.get("content") or "")[:300],
            "engines": item.get("engines", []),
            "query": query,
            "rank": len(results) + 1,
        })
        if len(results) >= limit:
            break

    return results


def search_all(queries):
    """Alle Suchanfragen bei allen Anbietern. Gibt (treffer, fehler) zurueck."""

    hits, errors = [], []
    providers = [("wikipedia", search_wikipedia)]
    if SEARXNG_URL:
        providers.append(("web", search_searxng))

    # Alle Suchanfragen gleichzeitig (frueher nacheinander)
    jobs = [(query, name, func) for query in queries for name, func in providers]

    def run(job):
        query, name, func = job
        try:
            return func(query), None
        except (requests.RequestException, ValueError) as error:
            LOGGER.warning("Lumi: Suche %s fehlgeschlagen: %s", name, error)
            return [], {"provider": name, "query": query,
                        "error": type(error).__name__}

    with ThreadPoolExecutor(max_workers=max(1, min(8, len(jobs)))) as pool:
        for found, error in pool.map(run, jobs):
            hits.extend(found)
            if error:
                errors.append(error)

    # Reihenfolge abwechselnd nach Anbieter (Wikipedia, Web, Wikipedia ...),
    # damit beide Quellenarten gelesen werden. Doppelte URLs entfernen.
    by_provider = {}
    for hit in hits:
        by_provider.setdefault(hit["provider"], []).append(hit)

    # Innerhalb eines Anbieters: zuerst die Top-Treffer jeder Suchanfrage
    lists = [
        sorted(l, key=lambda h: h.get("rank", 99))
        for l in by_provider.values()
    ]
    mixed = []
    for i in range(max((len(l) for l in lists), default=0)):
        for l in lists:
            if i < len(l):
                mixed.append(l[i])

    seen, unique = set(), []
    for hit in mixed:
        if hit["url"] not in seen:
            seen.add(hit["url"])
            unique.append(hit)

    return unique, errors


# ============================================================
# 2. SEITEN SICHER LADEN
# ============================================================

def _is_public_host(host):

    if not host:
        return False
    try:
        infos = socket.getaddrinfo(host, None)
    except socket.gaierror:
        return False

    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if (ip.is_private or ip.is_loopback or ip.is_link_local
                or ip.is_reserved or ip.is_multicast or ip.is_unspecified):
            return False
    return True


def _safe_get(url, max_redirects=3):
    """GET mit Pruefung jeder Weiterleitung auf interne Adressen."""

    for _ in range(max_redirects + 1):

        parsed = urlparse(url)
        if parsed.scheme not in ("http", "https"):
            raise ValueError("Nur http/https erlaubt")
        if not _is_public_host(parsed.hostname):
            raise ValueError("Interne oder unbekannte Adresse blockiert")

        response = requests.get(
            url, headers=_headers(), timeout=TIMEOUT,
            allow_redirects=False, stream=True
        )

        if response.is_redirect or response.status_code in (301, 302, 303, 307, 308):
            location = response.headers.get("Location")
            response.close()
            if not location:
                raise ValueError("Weiterleitung ohne Ziel")
            url = urljoin(url, location)
            continue

        response.raise_for_status()

        content_type = response.headers.get("Content-Type", "")
        if "html" not in content_type and "text/plain" not in content_type:
            response.close()
            raise ValueError(f"Kein HTML ({content_type[:40]})")

        body = b""
        for chunk in response.iter_content(65536):
            body += chunk
            if len(body) > MAX_PAGE_BYTES:
                response.close()
                raise ValueError("Seite zu gross")

        response.encoding = response.encoding or "utf-8"
        return url, body.decode(response.encoding, errors="replace")

    raise ValueError("Zu viele Weiterleitungen")


def _html_to_text(html):

    soup = BeautifulSoup(html, "html.parser")

    for tag in soup.select(
        "script, style, noscript, nav, header, footer, aside, form, "
        "table, figure, sup.reference, .mw-editsection, .navbox, "
        ".reference, .cookie, [role=navigation]"
    ):
        tag.decompose()

    parts = []
    for element in soup.find_all(["h1", "h2", "h3", "p", "li"]):
        text = element.get_text(" ", strip=True)
        if len(text) >= 40 or (element.name.startswith("h") and text):
            parts.append(text)

    return "\n".join(parts)


def fetch_wikipedia_page(hit):

    response = requests.get(
        f"{WIKIPEDIA_BASE}/page/{quote(hit['key'], safe='')}/with_html",
        headers=_headers(),
        timeout=TIMEOUT,
    )
    response.raise_for_status()
    data = response.json()

    revision = (data.get("latest") or {}).get("id")

    return {
        "title": data.get("title") or hit["title"],
        "url": hit["url"],
        # Dauerlink auf genau die gelesene Version
        "permalink": (
            f"https://{WIKIPEDIA_LANG}.wikipedia.org/wiki/"
            f"Special:PermanentLink/{revision}"
            if revision else hit["url"]
        ),
        "site": "Wikipedia",
        "license": WIKIPEDIA_LICENSE,
        "text": _html_to_text(data.get("html", ""))[:MAX_TEXT_CHARS],
    }


def fetch_web_page(hit):

    final_url, html = _safe_get(hit["url"])
    soup_title = BeautifulSoup(html[:20000], "html.parser").title

    return {
        "title": (
            soup_title.get_text(strip=True)[:200]
            if soup_title and soup_title.get_text(strip=True)
            else hit["title"]
        ),
        "url": final_url,
        "permalink": None,
        "site": urlparse(final_url).hostname,
        "license": None,
        "text": _html_to_text(html)[:MAX_TEXT_CHARS],
    }


def fetch_pages(hits, max_pages=MAX_PAGES):
    """Seiten parallel laden. Gibt (seiten, fehler) zurueck."""

    selected = hits[:max_pages]

    def load(hit):
        try:
            page = (fetch_wikipedia_page(hit)
                    if hit["provider"] == "wikipedia"
                    else fetch_web_page(hit))
            page.update(provider=hit["provider"], retrieved_at_utc=_now())
            if len(page["text"]) < 200:
                return None, {"url": hit["url"], "error": "zu wenig Text"}
            return page, None
        except (requests.RequestException, ValueError) as error:
            return None, {"url": hit["url"], "error": str(error)[:120]}

    pages, errors = [], []
    with ThreadPoolExecutor(max_workers=4) as pool:
        for page, error in pool.map(load, selected):
            if page:
                pages.append(page)
            if error:
                errors.append(error)

    return pages, errors
