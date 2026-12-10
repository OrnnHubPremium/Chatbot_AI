/* =============================================================
   Design-Register: HIER neue Designs eintragen.

   Ein neues Design hinzufügen:
   1. themes/<id>.css anlegen (Vorlage: eine vorhandene Datei kopieren)
   2. unten einen Eintrag mit gleicher id ergänzen
   Das Dropdown füllt sich automatisch.

   palette = Farben/Look des Flappy-Spiels in diesem Design
   paletteDunkel (optional) = Abweichungen, wenn das System im Dunkelmodus ist
   ============================================================= */

export const STANDARD = "standard";

export const THEMEN = [
  {
    id: "standard",
    name: "Standard",
    palette: {
      kind: "bird", sky: ["#cfe0ff", "#eaf1ff"], deco: "clouds", pipe: "#2b55c8", pipeEdge: "#1a3a96",
      ground: "#c8d2e6", groundTop: "#2b55c8", bird: "#f5b942", wing: "#e08e1a",
      scoreFont: "700 44px 'Source Sans 3', sans-serif", uiFont: "600 15px 'Source Sans 3', sans-serif", lh: 22
    },
    paletteDunkel: { sky: ["#1b2740", "#101827"], ground: "#263248" }
  },
  {
    id: "minecraft",
    name: "Minecraft",
    palette: {
      kind: "block", sky: ["#79b5ff", "#b9dcff"], deco: "clouds", pipe: "#7d7d7d", pipeEdge: "#4a4a4a",
      ground: "#866043", groundTop: "#5d9b2f", bird: "#f4c20d", wing: "#c99a0a",
      scoreFont: "56px VT323, monospace", uiFont: "22px VT323, monospace", lh: 22
    }
  },
  {
    id: "pixel",
    name: "Pixel-Art",
    palette: {
      kind: "block", sky: ["#29adff", "#83d0ff"], deco: "clouds", pipe: "#00e436", pipeEdge: "#008751",
      ground: "#c8512a", groundTop: "#ffa300", bird: "#ffec27", wing: "#ff77a8",
      scoreFont: "24px 'Press Start 2P', monospace", uiFont: "10px 'Press Start 2P', monospace", lh: 20
    }
  },
  {
    id: "doom",
    name: "Doom",
    palette: {
      kind: "skull", sky: ["#12030a", "#7a1306"], deco: "embers", pipe: "#4a1c12", pipeEdge: "#ff4a1a", glow: "#ff4a1a",
      ground: "#1b0a08", groundTop: "#ff6a1a", bird: "#eadfc4", wing: "#ff8a1f",
      scoreFont: "700 56px Teko, sans-serif", uiFont: "600 22px Teko, sans-serif", lh: 22
    }
  },
  {
    id: "lol",
    name: "League of Legends",
    palette: {
      kind: "block", sky: ["#091428", "#0a323c"], deco: "embers", pipe: "#1e2328", pipeEdge: "#c8aa6e", glow: "#0ac8b9",
      ground: "#010a13", groundTop: "#c8aa6e", bird: "#0ac8b9", wing: "#c8aa6e",
      scoreFont: "700 40px Cinzel, serif", uiFont: "600 14px Cinzel, serif", lh: 22
    }
  }
];

/* Farbvarianten fürs Standard-Design. Neue Farbe: Eintrag hier + Block in themes/standard.css */
export const FARBEN = [
  { id: "blau", name: "Blau" },
  { id: "gruen", name: "Grün" },
  { id: "rot", name: "Rot" },
  { id: "violett", name: "Violett" }
];

/* Seitenbilder. Neues Set: Eintrag hier + Regel in css/bilder.css */
export const BILDER = [
  { id: "auto", name: "Bild: passend zum Design" },
  { id: "keine", name: "Bild: keine" },
  { id: "minecraft", name: "Bild: Minecraft" },
  { id: "pixel", name: "Bild: Pixel-Art" },
  { id: "doom", name: "Bild: Doom" },
  { id: "lol", name: "Bild: League of Legends" }
];
