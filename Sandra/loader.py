
import requests
from bs4 import BeautifulSoup
from urllib.parse import quote
import os
from dotenv import load_dotenv

load_dotenv()


def load_wikipedia(title):

    encoded_title = quote(
        title.replace(" ", "_"),
        safe=""
    )

    url = (
        "https://de.wikipedia.org/w/rest.php/v1/page/"
        + encoded_title
        + "/with_html"
    )

    response = requests.get(
        url,
        headers={
            "User-Agent": os.environ["WIKI_USER_AGENT"]
        },
        timeout=20
    )

    response.raise_for_status()

    data = response.json()

    soup = BeautifulSoup(data["html"], "html.parser")

    for element in soup.select("sup.reference, table"):
        element.decompose()

    paragraphs = soup.find_all("p")

    text = "\n\n".join(
        p.get_text(" ", strip=True)
        for p in paragraphs
        if p.get_text(strip=True)
    )

    if not text.strip():
        raise ValueError("Kein Wissensinhalt gefunden")

    revision_id = data["latest"]["id"]

    return {
        "title": data["title"],
        "source_url": (
            f"https://de.wikipedia.org/wiki/"
            f"Special:PermanentLink/{revision_id}"
        ),
        "license": data["license"]["url"],
        "content": text
    }


if __name__ == "__main__":
    document = load_wikipedia("Gamification")

    print("Titel:", document["title"])
    print("Quelle:", document["source_url"])
    print("Lizenz:", document["license"])
    print("Text:", document["content"][:1000])
