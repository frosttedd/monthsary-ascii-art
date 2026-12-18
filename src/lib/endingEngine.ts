/**
 * Ending canvas engine — a full-screen monospace-grid animation.
 *
 *   • falling hearts  ♥     • drifting petals  ~ ' `
 *   • twinkling stars . + * • tulips blooming along the bottom (loops gently)
 *
 * Plays while `shared.ended` is true, fades out when it turns false.
 * Particles are snapped to the grid and softened behind the letter text.
 */
import { COLORS, FONT_STACK } from "../config";
import { renderPlant } from "./bouquet";
import { Raster, SpriteSheet } from "./raster";
import {
  clamp,
  dprCap,
  fontReady,
  measureFont,
  mulberry32,
  prefersReducedMotion,
  setupCanvas,
  type GridMetrics,
} from "./grid";
import { shared } from "./shared";

interface Heart {
  x: number;
  y: number;
  vy: number;
  amp: number;
  freq: number;
  phase: number;
  alpha: number;
}
interface Petal {
  x: number;
  y: number;
  vx: number;
  vy: number;
  amp: number;
  phase: number;
  ch: string;
  alpha: number;
}
interface Star {
  c: number;
  r: number;
  period: number;
  phase: number;
  color: string;
}
interface TulipSpec {
  col: number; // head centre column
  stem: number; // stem rows
  delay: number; // seconds before first bloom
  leaf: -1 | 0 | 1;
}

const STAR_SEQ = [".", "+", "*", "+", ".", " ", " "];
const STAR_ALPHA: Record<string, number> = { ".": 0.5, "+": 0.8, "*": 1 };
const HEART = "♥\uFE0E"; // VS15 forces the text (not emoji) glyph
const PETALS = ["~", "'", "`", "~"];

/** The tulip strip is drawn as a fine raster: FINE × finer than the main grid, ZONE main rows tall. */
const FINE = 3;
const ZONE = 7;
const ease = (t: number) => t * t * (3 - 2 * t);

/** One gentle bloom → hold → close → bud cycle for a tulip (open amount 0..1, or -1 = not yet). */
const CYCLE = 20.5;
function tulipOpen(t: number): number {
  if (t < 0) return -1;
  const u = t % CYCLE;
  if (u < 1.4) return ease(u / 1.4);
  if (u < 16) return 1;
  if (u < 18.4) return 1 - ease((u - 16) / 2.4);
  return 0;
}

export function startEnding(canvas: HTMLCanvasElement): () => void {
  const reduced = prefersReducedMotion();
  let disposed = false;
  let raf = 0;
  let ctx: CanvasRenderingContext2D;
  let M: GridMetrics;
  let W = 0;
  let H = 0;
  let cols = 0;
  let rows = 0;
  let x0 = 0;
  let limit = 0; // first row of the tulip zone
  let hearts: Heart[] = [];
  let petals: Petal[] = [];
  let stars: Star[] = [];
  let tulips: TulipSpec[] = [];
  let occ = new Uint8Array(0);
  let raster = new Raster(1, 1);
  let sheet: SpriteSheet | null = null;

  let playing = false;
  let playStart = 0;
  let lastNow = 0;
  let simT = 0;
  let hideAt = 0;
  let ready = false;

  /* ---------- layout & entity setup ---------- */
  function layout() {
    const dpr = dprCap();
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    const fs = W < 500 ? 14 : W < 1000 ? 15 : 17;
    M = measureFont(canvas.getContext("2d")!, fs, dpr);
    ctx = setupCanvas(canvas, W, H, dpr, false); // CSS (100% × 100lvh) owns the size
    ctx.font = `400 ${M.fs}px ${FONT_STACK}`;
    cols = Math.floor(W / M.cw);
    rows = Math.floor(H / M.ch);
    x0 = Math.round(((W - cols * M.cw) / 2) * dpr) / dpr;
    occ = new Uint8Array(cols * rows);

    const rng = mulberry32(2024);

    // tulips along the bottom, tallest in the middle
    const n = Math.max(3, Math.floor(cols / 8));
    const spacing = 8; // exact integer pitch keeps every head on the same rhythm
    const left = Math.floor((cols - n * spacing) / 2);
    const mid = (n - 1) / 2;
    tulips = [];
    for (let i = 0; i < n; i++) {
      const k = 1 - Math.abs(i - mid) / Math.max(1, mid);
      const stem = Math.min(3, 1 + Math.round(1.6 * Math.pow(k, 0.8) + rng() * 0.8));
      tulips.push({
        col: left + i * spacing + 4,
        stem,
        delay: 0.6 + Math.abs(i - mid) * 0.38 + rng() * 0.12,
        leaf: stem >= 2 ? (i % 2 ? 1 : -1) : 0,
      });
    }
    limit = rows - ZONE;
    raster = new Raster(cols * FINE, ZONE * FINE);
    sheet = new SpriteSheet(M.cw / FINE, M.ch / FINE, dpr);

    stars = [];
    const nStars = clamp(Math.round((cols * rows) / 55), 18, 90);
    for (let i = 0; i < nStars; i++) {
      const p = rng();
      stars.push({
        c: Math.floor(rng() * cols),
        r: Math.floor(rng() * (rows - 2)),
        period: 2.6 + rng() * 4.4,
        phase: rng(),
        color: p < 0.55 ? COLORS.dim : COLORS.text,
      });
    }

    resetParticles(true);
    if (reduced && shared.ended) drawStatic();
  }

  /** Re-seed falling things. `spread` scatters them over the screen (static frame). */
  function resetParticles(spread = false) {
    const rng = mulberry32(spread ? 77 : (Math.random() * 1e9) | 0);
    const nHearts = clamp(Math.round(cols * 0.7), 14, 46);
    hearts = Array.from({ length: nHearts }, () => ({
      x: rng() * cols,
      y: spread || reduced ? rng() * limit : -rng() * rows * 1.25,
      vy: 1.7 + rng() * 2.6,
      amp: 0.5 + rng() * 1.4,
      freq: 0.45 + rng() * 0.7,
      phase: rng() * 6.28,
      alpha: 0.6 + rng() * 0.4,
    }));
    const nPetals = clamp(Math.round(cols * 0.75), 16, 52);
    petals = Array.from({ length: nPetals }, () => ({
      x: rng() * cols,
      y: spread || reduced ? rng() * limit : -rng() * rows * 1.1,
      vx: (rng() < 0.75 ? 1 : -0.6) * (0.5 + rng() * 1.6),
      vy: 0.8 + rng() * 1.1,
      amp: 0.6 + rng() * 1.2,
      phase: rng() * 6.28,
      ch: PETALS[Math.floor(rng() * PETALS.length)],
      alpha: 0.45 + rng() * 0.5,
    }));
  }

  /* ---------- drawing ---------- */
  let curAlpha = 1;
  /** Dim anything drawn behind the letter so text stays crisp & readable. */
  let rx0 = 0, ry0 = 0, rx1 = 0, ry1 = 0;
  function readTextRect() {
    const top = canvas.getBoundingClientRect().top;
    const r = shared.textRect;
    const pad = 8;
    rx0 = r.x - pad - 0;
    rx1 = r.x + r.w + pad;
    ry0 = r.y - pad - top;
    ry1 = r.y + r.h + pad - top;
  }

  function put(c: number, r: number, ch: string, color: string, alpha: number, soften = true) {
    if (c < 0 || c >= cols || r < 0 || r >= rows) return;
    const px = x0 + (c + 0.5) * M.cw;
    const py = r * M.ch;
    if (soften && px > rx0 && px < rx1 && py + M.ch > ry0 && py < ry1) alpha *= 0.3;
    if (alpha < 0.02) return;
    if (alpha !== curAlpha) {
      ctx.globalAlpha = alpha;
      curAlpha = alpha;
    }
    ctx.fillStyle = color;
    ctx.fillText(ch, px, py + M.baseline);
  }

  function drawTulips(t: number, animate: boolean) {
    raster.clear();
    for (const tp of tulips) {
      const open = animate ? tulipOpen(t - tp.delay) : 1;
      if (open < 0) continue;
      renderPlant(raster, {
        x: (tp.col + 0.5) * FINE,
        ground: raster.height,
        stem: (tp.stem * M.ch * FINE) / M.cw, // main rows → fine units
        sc: 8.2,
        open,
        leaf: tp.leaf,
        t,
        phase: tp.col * 0.7,
      });
    }
    const top = (rows - ZONE) * M.ch;
    sheet!.paint(ctx, raster, x0, top);
    ctx.globalAlpha = 1;
    curAlpha = 1;
    // stars must not twinkle through the flowers
    for (let r = 0; r < raster.rows; r++)
      for (let c = 0; c < raster.cols; c++) {
        if (raster.ink[r * raster.cols + c] < 0.05) continue;
        const mr = rows - ZONE + Math.floor(r / FINE);
        const mc = Math.floor(c / FINE);
        if (mr >= 0 && mr < rows && mc >= 0 && mc < cols) occ[mr * cols + mc] = 1;
      }
  }

  function drawStars(t: number, animate: boolean) {
    for (const s of stars) {
      if (occ[s.r * cols + s.c]) continue;
      const k = animate ? (t / s.period + s.phase) % 1 : s.phase;
      const ch = STAR_SEQ[Math.floor(k * STAR_SEQ.length)];
      if (ch === " ") continue;
      put(s.c, s.r, ch, s.color, STAR_ALPHA[ch]);
    }
  }

  function drawFalling(t: number) {
    for (const p of petals) {
      const row = Math.floor(p.y);
      const fade = clamp((limit + 2 - p.y) / 3);
      if (row < 0 || fade <= 0) continue;
      const col = Math.floor(p.x + Math.sin(t * 0.9 + p.phase) * p.amp);
      put(((col % cols) + cols) % cols, row, p.ch, COLORS.pink, p.alpha * fade);
    }
    for (const h of hearts) {
      const row = Math.floor(h.y);
      const fade = clamp((limit - h.y) / 3);
      if (row < 0 || fade <= 0) continue;
      const col = Math.floor(h.x + Math.sin(t * h.freq + h.phase) * h.amp);
      put(col, row, HEART, COLORS.pink, h.alpha * fade);
    }
  }

  function render(t: number, animate: boolean) {
    ctx.clearRect(0, 0, W, H);
    occ.fill(0);
    curAlpha = 1;
    ctx.globalAlpha = 1;
    ctx.font = `400 ${M.fs}px ${FONT_STACK}`;
    readTextRect();
    drawTulips(t, animate);
    drawStars(t, animate);
    drawFalling(t);
    ctx.globalAlpha = 1;
    curAlpha = 1;
  }

  function drawStatic() {
    render(0, false);
  }

  /* ---------- simulation ---------- */
  function step(dt: number) {
    for (const h of hearts) {
      h.y += h.vy * dt;
      if (h.y > limit + 1) {
        h.y = -Math.random() * 6;
        h.x = Math.random() * cols;
        h.vy = 1.7 + Math.random() * 2.6;
      }
    }
    for (const p of petals) {
      p.y += p.vy * dt;
      p.x += p.vx * dt;
      if (p.x > cols + 3) p.x = -3;
      if (p.x < -3) p.x = cols + 3;
      if (p.y > limit + 3) {
        p.y = -Math.random() * 5;
        p.x = Math.random() * cols;
      }
    }
  }

  function frame(now: number) {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    if (!ready) return;
    const dt = Math.min(0.05, (now - lastNow) / 1000);
    lastNow = now;

    if (shared.ended) {
      if (!playing) {
        playing = true;
        playStart = now;
        simT = 0;
        resetParticles(false);
        canvas.classList.remove("off");
        if (reduced) drawStatic();
      }
      if (now - playStart > 900) canvas.classList.add("on");
    } else if (playing) {
      playing = false;
      canvas.classList.remove("on");
      hideAt = now + 1500;
    }

    if (reduced) return; // static frame already painted
    if (!playing && now > hideAt) return; // fully faded: stop drawing
    simT += dt;
    step(dt);
    render(simT, true);
  }

  /* ---------- boot ---------- */
  const ro = new ResizeObserver(() => ready && layout());
  fontReady().then(() => {
    if (disposed) return;
    layout();
    ready = true;
    ro.observe(canvas);
    lastNow = performance.now();
    raf = requestAnimationFrame(frame);
  });

  return () => {
    disposed = true;
    cancelAnimationFrame(raf);
    ro.disconnect();
  };
}
