const profilTaste = document.getElementById("profile-toggle");
const profilFenster = document.getElementById("profile-popup");
const profilStart = document.getElementById("profile-home");
const profilDetail = document.getElementById("profile-detail");
const profilDetailTitel = document.getElementById("profile-detail-title");
const profilZurueck = document.getElementById("profile-back");
const inventarInhalt = document.getElementById("inventory-content");
const chatSidebarToggle = document.getElementById("chat-sidebar-toggle");
const chatSidebar = document.getElementById("chat-sidebar");
let zuletztGewaehlterProfilButton = null;

function setzeChatSidebar(geoeffnet) {
	chatSidebar.classList.toggle("is-open", geoeffnet);
	chatSidebar.setAttribute("aria-hidden", String(!geoeffnet));
	chatSidebarToggle.setAttribute("aria-expanded", String(geoeffnet));
	chatSidebarToggle.setAttribute("aria-label", geoeffnet ? "Chatliste schließen" : "Chatliste öffnen");
}

chatSidebarToggle.addEventListener("click", () => {
	setzeChatSidebar(!chatSidebar.classList.contains("is-open"));
});

function setzeProfilFenster(geoeffnet) {
	profilFenster.hidden = !geoeffnet;
	profilTaste.setAttribute("aria-expanded", String(geoeffnet));
	if (geoeffnet) {
		zeigeProfilStartseite();
	}
}

function zeigeProfilStartseite() {
	profilDetail.hidden = true;
	profilStart.hidden = false;
	profilFenster.setAttribute("aria-label", "Profil");
}

profilTaste.addEventListener("click", () => {
	if (profilFenster.hidden) {
		setzeProfilFenster(true);
	} else if (profilDetail.hidden === false) {
		zeigeProfilStartseite();
	} else {
		setzeProfilFenster(false);
	}
});

profilStart.addEventListener("click", (event) => {
	const button = event.target.closest(".profile-btn");
	if (!button) return;

	zuletztGewaehlterProfilButton = button;
	profilDetailTitel.textContent = button.textContent.trim();
	profilStart.hidden = true;
	profilDetail.hidden = false;
	inventarInhalt.hidden = !button.classList.contains("profile-btn-invD");
	profilFenster.setAttribute("aria-label", profilDetailTitel.textContent);
	profilZurueck.focus();
});

profilZurueck.addEventListener("click", () => {
	profilDetail.hidden = true;
	profilStart.hidden = false;
	profilFenster.setAttribute("aria-label", "Profil");
	zuletztGewaehlterProfilButton?.focus();
});

document.addEventListener("click", (event) => {
	// composedPath() merkt sich, WO geklickt wurde – auch wenn das angeklickte Element
	// danach neu gezeichnet und entfernt wurde (z. B. beim Aufklappen eines Ordners).
	const klickPfad = event.composedPath();
	if (
		chatSidebar.classList.contains("is-open") &&
		!klickPfad.includes(chatSidebar) &&
		!klickPfad.includes(chatSidebarToggle)
	) {
		setzeChatSidebar(false);
	}

	const klickImAvatar = profilTaste.contains(event.target);
	const klickImFenster = profilFenster.contains(event.target);

	if (!profilFenster.hidden && !klickImAvatar && !klickImFenster) {
		setzeProfilFenster(false);
	}
});

document.addEventListener("keydown", (event) => {
	if (event.key === "Escape" && chatSidebar.classList.contains("is-open")) {
		setzeChatSidebar(false);
		chatSidebarToggle.focus();
	}

	if (event.key === "Escape" && !profilFenster.hidden) {
		setzeProfilFenster(false);
		profilTaste.focus();
	}
});

// =============================================================================
// Bestaetigungs-Fenster in der Bildschirmmitte
//
// Benutzung:  const ja = await bestaetige({ titel, text, okText });
//             -> true bei "Löschen", false bei "Abbrechen", Escape oder Klick daneben
// =============================================================================
const bestaetigungsFenster = document.getElementById("confirm-dialog");
const bestaetigungsTitel = document.getElementById("confirm-title");
const bestaetigungsText = document.getElementById("confirm-text");
const bestaetigungsOk = document.getElementById("confirm-ok");
const bestaetigungsAbbrechen = document.getElementById("confirm-cancel");
let bestaetigungsAntwort = null;   // Funktion, die das Promise aufloest

function bestaetige({ titel, text, okText = "Löschen" }) {
	// Falls noch ein Fenster offen ist: als "Abbrechen" werten
	bestaetigungsAntwort?.(false);

	bestaetigungsTitel.textContent = titel;
	bestaetigungsText.textContent = text;
	bestaetigungsOk.textContent = okText;

	return new Promise((aufloesen) => {
		bestaetigungsAntwort = aufloesen;
		bestaetigungsFenster.showModal();
		bestaetigungsAbbrechen.focus();   // sicherer Standard: Enter bricht ab
	});
}

function schliesseBestaetigung(ergebnis) {
	if (!bestaetigungsAntwort) return;
	const antworten = bestaetigungsAntwort;
	bestaetigungsAntwort = null;
	bestaetigungsFenster.close();
	antworten(ergebnis);
}

bestaetigungsOk.addEventListener("click", () => schliesseBestaetigung(true));
bestaetigungsAbbrechen.addEventListener("click", () => schliesseBestaetigung(false));

// Escape: der Browser schliesst <dialog> von selbst – wir werten es als "Abbrechen"
bestaetigungsFenster.addEventListener("cancel", (event) => {
	event.preventDefault();
	schliesseBestaetigung(false);
});

bestaetigungsFenster.addEventListener("keydown", (event) => {
	// Escape soll nur das Fenster schliessen, nicht zusaetzlich die Seitenleiste
	if (event.key === "Escape") event.stopPropagation();
});

bestaetigungsFenster.addEventListener("click", (event) => {
	// Klick auf den abgedunkelten Hintergrund bricht ab.
	// (Auch der Innenrand des Fensters gehoert zum <dialog> – deshalb die Position pruefen.)
	const rahmen = bestaetigungsFenster.getBoundingClientRect();
	const ausserhalb =
		event.clientX < rahmen.left || event.clientX > rahmen.right ||
		event.clientY < rahmen.top || event.clientY > rahmen.bottom;
	if (event.target === bestaetigungsFenster && ausserhalb) schliesseBestaetigung(false);

	// Klicks im Fenster sollen die Seitenleiste nicht schliessen
	event.stopPropagation();
});
