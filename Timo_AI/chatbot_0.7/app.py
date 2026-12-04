import requests, ollama
from flask import Flask, request, jsonify, send_from_directory

MODEL = "llama3.1:8b"
API = "https://de.wikipedia.org/w/api.php"
HEADERS = {"User-Agent": "MeinChatbot/0.1 (deine@mail.de)"}

app = Flask(__name__, static_folder="static", static_url_path="")

def suchbegriff(frage, verlauf):
    res = ollama.chat(model=MODEL, messages=[
        {"role": "system", "content":
            "Formuliere für die Wikipedia-Suche einen kurzen Suchbegriff "
            "(1 bis 4 Wörter, meist das Thema oder der Name). "
            "Beachte den bisherigen Verlauf. Antworte nur mit dem Suchbegriff."},
        *verlauf[-4:],
        {"role": "user", "content": f"Frage: {frage}"}])
    return res["message"]["content"].strip().strip('"')

def wiki(frage):
    s = requests.get(API, headers=HEADERS, params={
        "action": "query", "list": "search",
        "srsearch": frage, "format": "json", "srlimit": 2}).json()
    texte = []
    for t in s["query"]["search"]:
        r = requests.get(API, headers=HEADERS, params={
            "action": "query", "prop": "extracts", "explaintext": 1,
            "titles": t["title"], "format": "json"}).json()
        for p in r["query"]["pages"].values():
            texte.append(f"{p['title']}: {p.get('extract','')[:4000]}")
    return "\n\n".join(texte)

@app.get("/")
def index():
    return send_from_directory("static", "index.html")

@app.post("/chat")
def chat():
    data = request.json
    frage, verlauf = data["frage"], data.get("verlauf", [])
    messages = [{"role": "system", "content":
        "Antworte auf Deutsch, nur anhand des Wikipedia-Kontexts. "
        "Wenn dort nichts steht, sag das."}]
    messages += verlauf
    messages.append({"role": "user",
        "content": f"Kontext:\n{wiki(suchbegriff(frage, verlauf))}\n\nFrage: {frage}"})
    res = ollama.chat(model=MODEL, messages=messages,
                      options={"num_ctx": 4096})
    return jsonify(antwort=res["message"]["content"])

if __name__ == "__main__":
    app.run(debug=True)