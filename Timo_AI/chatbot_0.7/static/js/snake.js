/* Snake-Wartespiel (Canvas). Sammle "ziel" Äpfel in einem Durchlauf.
   Stößt die Schlange an, geht es wieder bei 0 los.
   Steuerung: Pfeiltasten / WASD, Wischen oder Tippen. */

import { aktuellePalette } from "./theme-switcher.js";

export function starteSnake(canvas, ziel, cb) {
  const W = 320, H = 420, C = 20, COLS = W / C, ROWS = H / C, STEP = 0.13;
  const DIRS = {
    links: { x: -1, y: 0 }, rechts: { x: 1, y: 0 },
    hoch: { x: 0, y: -1 }, runter: { x: 0, y: 1 }
  };
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  canvas.style.touchAction = "none"; // Wischen soll nicht scrollen
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  let schlange, richtung, warteschlange, apfel, score, state, deadAt = 0;
  let acc = 0, t = 0, last = 0, raf = 0, laeuftNoch = true;

  function neuerApfel() {
    const frei = [];
    for (let x = 0; x < COLS; x++) {
      for (let y = 0; y < ROWS; y++) {
        if (!schlange.some(s => s.x === x && s.y === y)) frei.push({ x, y });
      }
    }
    apfel = frei[Math.floor(Math.random() * frei.length)];
  }

  function reset() {
    schlange = [{ x: 5, y: 10 }, { x: 4, y: 10 }, { x: 3, y: 10 }];
    richtung = DIRS.rechts;
    warteschlange = [];
    score = 0;
    acc = 0;
    state = "ready";
    neuerApfel();
    cb.onScore(0);
  }

  function start() {
    if (state === "ready") state = "run";
    else if (state === "dead" && performance.now() - deadAt > 450) reset();
  }

  function lenke(d) {
    if (state === "dead") { start(); return; }
    if (state === "won") return;
    const ref = warteschlange.length ? warteschlange[warteschlange.length - 1] : richtung;
    if (d.x === -ref.x && d.y === -ref.y) return; // nicht direkt zurück
    if (d.x !== ref.x || d.y !== ref.y) {
      if (warteschlange.length < 2) warteschlange.push(d);
    }
    if (state === "ready") state = "run";
  }

  function schritt() {
    if (warteschlange.length) richtung = warteschlange.shift();
    const kopf = { x: schlange[0].x + richtung.x, y: schlange[0].y + richtung.y };
    const frisst = kopf.x === apfel.x && kopf.y === apfel.y;
    const koerper = frisst ? schlange : schlange.slice(0, -1);
    const raus = kopf.x < 0 || kopf.y < 0 || kopf.x >= COLS || kopf.y >= ROWS;
    if (raus || koerper.some(s => s.x === kopf.x && s.y === kopf.y)) {
      state = "dead";
      deadAt = performance.now();
      return;
    }
    schlange.unshift(kopf);
    if (frisst) {
      score++;
      cb.onScore(score);
      if (score >= ziel) { state = "won"; cb.onGoal(); return; }
      neuerApfel();
    } else {
      schlange.pop();
    }
  }

  function update(dt) {
    t += dt;
    if (state !== "run") return;
    acc += dt;
    while (acc >= STEP && state === "run") {
      acc -= STEP;
      schritt();
    }
  }

  /* Zeichnen */

  function banner(P, zeilen) {
    const h = zeilen.length * P.lh + 18;
    const y0 = Math.round(H * 0.58);
    ctx.fillStyle = "rgba(0,0,0,0.6)";
    ctx.fillRect(20, y0, W - 40, h);
    ctx.fillStyle = "#ffffff";
    ctx.font = P.uiFont;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    zeilen.forEach((z, i) => ctx.fillText(z, W / 2, y0 + 9 + P.lh / 2 + i * P.lh));
  }

  function draw() {
    const P = aktuellePalette();
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, P.sky[0]);
    g.addColorStop(1, P.sky[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // dezentes Schachbrett
    ctx.fillStyle = "rgba(0,0,0,0.06)";
    for (let x = 0; x < COLS; x++) {
      for (let y = 0; y < ROWS; y++) {
        if ((x + y) % 2) ctx.fillRect(x * C, y * C, C, C);
      }
    }

    // Apfel
    const r = 7 + Math.sin(t * 6) * 0.8;
    ctx.fillStyle = P.bird;
    ctx.strokeStyle = "rgba(0,0,0,0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(apfel.x * C + C / 2, apfel.y * C + C / 2, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Körper
    for (const s of schlange) {
      ctx.fillStyle = P.groundTop;
      ctx.fillRect(s.x * C + 1, s.y * C + 1, C - 2, C - 2);
      ctx.strokeStyle = "rgba(0,0,0,0.45)";
      ctx.lineWidth = 2;
      ctx.strokeRect(s.x * C + 2, s.y * C + 2, C - 4, C - 4);
    }

    // Kopf mit Augen
    const k = schlange[0];
    const cx = k.x * C + C / 2, cy = k.y * C + C / 2;
    ctx.fillStyle = "rgba(255,255,255,0.28)";
    ctx.fillRect(k.x * C + 1, k.y * C + 1, C - 2, C - 2);
    for (const seite of [-1, 1]) {
      const ex = cx + richtung.x * 3 - richtung.y * 4 * seite;
      const ey = cy + richtung.y * 3 + richtung.x * 4 * seite;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath(); ctx.arc(ex, ey, 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#1a1a1a";
      ctx.beginPath(); ctx.arc(ex + richtung.x, ey + richtung.y, 1.5, 0, Math.PI * 2); ctx.fill();
    }

    if (state === "ready") banner(P, ["Wischen, Pfeiltasten", "oder Tippen zum Starten"]);
    else if (state === "dead") banner(P, ["Autsch! Zurück auf 0", "Tippen für neuen Versuch"]);
    else if (state === "won") banner(P, ["Geschafft!", "Antwort wird fertig …"]);
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    update(dt);
    draw();
    if (laeuftNoch) raf = requestAnimationFrame(frame);
  }

  /* Steuerung */
  const TASTEN = {
    ArrowLeft: "links", KeyA: "links", ArrowRight: "rechts", KeyD: "rechts",
    ArrowUp: "hoch", KeyW: "hoch", ArrowDown: "runter", KeyS: "runter"
  };
  const onKey = e => {
    if (e.target instanceof HTMLTextAreaElement) return;
    if (TASTEN[e.code]) { e.preventDefault(); lenke(DIRS[TASTEN[e.code]]); }
    else if (e.code === "Space") { e.preventDefault(); if (!e.repeat) start(); }
  };

  let ox = null, oy = null, gewischt = false;
  const onDown = e => {
    e.preventDefault();
    ox = e.clientX; oy = e.clientY; gewischt = false;
    if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId);
  };
  const onMove = e => {
    if (ox === null) return;
    const dx = e.clientX - ox, dy = e.clientY - oy;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    lenke(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? DIRS.rechts : DIRS.links)
                                      : (dy > 0 ? DIRS.runter : DIRS.hoch));
    ox = e.clientX; oy = e.clientY; gewischt = true;
  };
  const onUp = () => {
    if (ox !== null && !gewischt) start();
    ox = null;
  };

  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  document.addEventListener("keydown", onKey);

  reset();
  last = performance.now();
  raf = requestAnimationFrame(frame);

  return {
    stop() {
      laeuftNoch = false;
      cancelAnimationFrame(raf);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      document.removeEventListener("keydown", onKey);
    }
  };
}
