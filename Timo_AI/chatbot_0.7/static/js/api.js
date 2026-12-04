/* Kommunikation mit dem Flask-Backend. */

export async function holeAntwort(frage, verlauf) {
  const res = await fetch("/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ frage, verlauf })
  });
  if (!res.ok) {
    const d = await res.json().catch(() => ({}));
    throw new Error(d.fehler || "HTTP " + res.status);
  }
  const { antwort } = await res.json();
  return antwort;
}
