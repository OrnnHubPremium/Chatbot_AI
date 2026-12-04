/* Einfaches Dropdown, das ein data-Attribut an <html> setzt und die Wahl speichert.
   Die Standard-Option setzt kein Attribut. */

export function initAuswahl(select, liste, { schluessel, attribut, standard }) {
  const wurzel = document.documentElement;

  for (const e of liste) {
    const o = document.createElement("option");
    o.value = e.id;
    o.textContent = e.name;
    select.appendChild(o);
  }

  function setze(id) {
    if (id === standard) delete wurzel.dataset[attribut];
    else wurzel.dataset[attribut] = id;
    try { localStorage.setItem(schluessel, id); } catch (e) {}
  }

  function gespeichert() {
    try { return localStorage.getItem(schluessel); } catch (e) { return null; }
  }

  let aktuell = wurzel.dataset[attribut] || gespeichert() || standard;
  if (!liste.some(e => e.id === aktuell)) aktuell = standard;
  setze(aktuell);
  select.value = aktuell;

  select.addEventListener("change", () => setze(select.value));
}
