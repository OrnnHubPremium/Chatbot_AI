/* Flappy-Spiel für den Spiel-Modus (Canvas).
   Farben und Figur kommen aus der Palette des aktiven Designs (js/themes.js). */

import { aktuellePalette } from "./theme-switcher.js";

export function starteFlappy(canvas, ziel, cb) {
  const W = 320, H = 420, GROUND = 44;
  const G = 1500, FLAP = -400, SPEED = 130, GAP = 138, PW = 54, SPACING = 185, BX = 90, BR = 12;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  let bird, pipes, score, state, deadAt = 0, dist = 0, t = 0, last = 0, raf = 0, laeuftNoch = true;

  function neuePipe(x) {
    const min = 60, max = H - GROUND - GAP - 60;
    pipes.push({ x, gapY: min + Math.random() * (max - min), passed: false });
  }

  function reset() {
    bird = { y: H * 0.45, v: 0 };
    pipes = [];
    score = 0;
    dist = 0;
    state = "ready";
    neuePipe(W + 120);
    cb.onScore(0);
  }

  function flap() {
    if (state === "ready") { state = "run"; bird.v = FLAP; }
    else if (state === "run") { bird.v = FLAP; }
    else if (state === "dead" && performance.now() - deadAt > 450) { reset(); }
  }

  function update(dt) {
    t += dt;
    if (state === "ready" || state === "won") {
      bird.y = H * 0.45 + Math.sin(t * 4) * 6;
      return;
    }
    if (state === "dead") {
      bird.v += G * dt;
      bird.y = Math.min(bird.y + bird.v * dt, H - GROUND - BR);
      return;
    }

    bird.v += G * dt;
    bird.y += bird.v * dt;
    if (bird.y < BR) { bird.y = BR; bird.v = 0; }
    dist += SPEED * dt;
    for (const p of pipes) p.x -= SPEED * dt;
    while (pipes.length && pipes[0].x + PW < -10) pipes.shift();
    const letzte = pipes[pipes.length - 1];
    if (letzte.x < W) neuePipe(letzte.x + SPACING);

    for (const p of pipes) {
      if (!p.passed && p.x + PW < BX - BR) {
        p.passed = true;
        score++;
        cb.onScore(score);
        if (score >= ziel) { state = "won"; cb.onGoal(); return; }
      }
    }

    const r = BR - 2;
    let hit = bird.y + r > H - GROUND;
    for (const p of pipes) {
      if (BX + r > p.x && BX - r < p.x + PW && (bird.y - r < p.gapY || bird.y + r > p.gapY + GAP)) hit = true;
    }
    if (hit) { state = "dead"; deadAt = performance.now(); }
  }

  /* Zeichnen */

  function ellipse(x, y, rx, ry, farbe) {
    ctx.fillStyle = farbe;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function zeichnePipe(P, x, y, h, oben) {
    x = Math.round(x);
    if (h <= 0) return;
    ctx.fillStyle = P.pipe;
    ctx.fillRect(x + 3, y, PW - 6, h);
    ctx.fillStyle = P.pipeEdge;
    ctx.fillRect(x + 3, y, 4, h);
    ctx.fillRect(x + PW - 7, y, 4, h);
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    ctx.fillRect(x + 11, y, 6, h);
    const ch = 18, cy = oben ? y + h - ch : y;
    ctx.fillStyle = P.pipe;
    ctx.fillRect(x, cy, PW, ch);
    ctx.strokeStyle = P.pipeEdge;
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 1.5, cy + 1.5, PW - 3, ch - 3);
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    ctx.fillRect(x + 7, cy + 4, 6, ch - 8);
  }

  function zeichneDeko(P) {
    if (P.deco === "clouds") {
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      for (let i = 0; i < 4; i++) {
        const span = W + 100;
        const x = (((i * 130 - dist * 0.25) % span) + span) % span - 50;
        const y = 40 + i * 62;
        ctx.fillRect(Math.round(x), y, 56, 14);
        ctx.fillRect(Math.round(x) + 10, y - 9, 30, 11);
      }
    } else {
      for (let i = 0; i < 16; i++) {
        const x = (i * 53 + Math.sin(t * 0.8 + i) * 14 + 400) % W;
        const y = (H - GROUND) - (((t * (24 + (i % 4) * 10)) + i * 47) % (H - GROUND));
        ctx.fillStyle = "rgba(255,160,60," + (0.25 + (i % 3) * 0.2) + ")";
        ctx.beginPath();
        ctx.arc(x, y, 1.5 + (i % 3) * 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function zeichneVogel(P) {
    ctx.save();
    ctx.translate(BX, bird.y);
    const winkel = state === "dead" ? 1.2 : Math.max(-0.45, Math.min(1.0, bird.v / 600));
    ctx.rotate(winkel);
    const fl = Math.sin(t * (state === "run" ? 22 : 8));

    if (P.kind === "bird") {
      ellipse(0, 0, 15, 12, P.bird);
      ellipse(2, 5, 9, 5, "rgba(255,255,255,0.35)");
      ellipse(-4, 2, 8, 5 + fl * 2, P.wing);
      ellipse(7, -4, 4.5, 4.5, "#ffffff");
      ellipse(8.5, -4, 2, 2, "#18202e");
      ctx.fillStyle = "#f0662b";
      ctx.beginPath();
      ctx.moveTo(13, -1); ctx.lineTo(23, 2); ctx.lineTo(13, 5);
      ctx.closePath();
      ctx.fill();
    } else if (P.kind === "block") {
      ctx.fillStyle = P.bird;
      ctx.fillRect(-13, -11, 26, 22);
      ctx.fillStyle = P.wing;
      ctx.fillRect(-10, Math.round(fl * 2), 12, 8);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(4, -8, 8, 8);
      ctx.fillStyle = "#1a1a1a";
      ctx.fillRect(8, -6, 4, 4);
      ctx.fillStyle = "#ff8a1f";
      ctx.fillRect(13, -1, 9, 7);
      ctx.strokeStyle = "#1a1a1a";
      ctx.lineWidth = 2;
      ctx.strokeRect(-12, -10, 24, 20);
    } else {
      ctx.shadowColor = "#ff6a1a";
      ctx.shadowBlur = 12;
      ctx.fillStyle = "#ff8a1f";
      ctx.beginPath();
      ctx.moveTo(-8, -9); ctx.lineTo(-30 - fl * 4, -3); ctx.lineTo(-10, 0); ctx.lineTo(-28 - fl * 3, 8); ctx.lineTo(-8, 8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#ffd24a";
      ctx.beginPath();
      ctx.moveTo(-8, -5); ctx.lineTo(-20 - fl * 2, 0); ctx.lineTo(-8, 4);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;
      ellipse(0, -1, 13, 12, P.bird);
      ctx.fillStyle = P.bird;
      ctx.fillRect(-7, 7, 14, 7);
      ellipse(-4.5, -3, 3.6, 3.6, "#120706");
      ellipse(4.5, -3, 3.6, 3.6, "#120706");
      ellipse(-4.5, -3, 1.6, 1.6, "#ff6a1a");
      ellipse(4.5, -3, 1.6, 1.6, "#ff6a1a");
      ctx.fillStyle = "#2a1a10";
      for (const x of [-4, -1, 2]) ctx.fillRect(x, 9, 1.5, 5);
    }
    ctx.restore();
  }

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
    zeichneDeko(P);

    if (P.glow) { ctx.shadowColor = P.glow; ctx.shadowBlur = 14; }
    for (const p of pipes) {
      zeichnePipe(P, p.x, 0, p.gapY, true);
      zeichnePipe(P, p.x, p.gapY + GAP, H - GROUND - (p.gapY + GAP), false);
    }
    ctx.shadowBlur = 0;

    ctx.fillStyle = P.ground;
    ctx.fillRect(0, H - GROUND, W, GROUND);
    ctx.fillStyle = "rgba(0,0,0,0.12)";
    for (let x = -(dist % 24); x < W; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, H - GROUND + 8); ctx.lineTo(x + 12, H - GROUND + 8);
      ctx.lineTo(x + 4, H); ctx.lineTo(x - 8, H);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = P.groundTop;
    ctx.fillRect(0, H - GROUND, W, 8);

    zeichneVogel(P);

    ctx.font = P.scoreFont;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.lineWidth = 5;
    ctx.strokeStyle = "rgba(0,0,0,0.55)";
    ctx.strokeText(String(score), W / 2, 70);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(String(score), W / 2, 70);

    if (state === "ready") banner(P, ["Tippen oder Leertaste", "zum Starten"]);
    else if (state === "dead") banner(P, ["Autsch! Zurück auf 0", "Tippen für neuen Versuch"]);
    else if (state === "won") banner(P, ["Geschafft!", "Antwort wird fertig …"]);
  }

  function frame(now) {
    const dt = Math.min(0.033, (now - last) / 1000 || 0);
    last = now;
    update(dt);
    draw();
    if (laeuftNoch) raf = requestAnimationFrame(frame);
  }

  /* Steuerung */
  const onPointer = e => { e.preventDefault(); flap(); };
  const onKey = e => {
    if ((e.code === "Space" || e.code === "ArrowUp") && !(e.target instanceof HTMLTextAreaElement)) {
      e.preventDefault();
      if (!e.repeat) flap();
    }
  };
  canvas.addEventListener("pointerdown", onPointer);
  document.addEventListener("keydown", onKey);

  reset();
  last = performance.now();
  raf = requestAnimationFrame(frame);

  return {
    stop() {
      laeuftNoch = false;
      cancelAnimationFrame(raf);
      canvas.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    }
  };
}
