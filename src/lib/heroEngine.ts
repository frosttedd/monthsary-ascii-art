/**
 * Hero canvas engine.
 *
 * Timeline:  title types in → subtitle types in → stems grow upward →
 *            tulips bloom one after another → idle: sway + twinkle.
 *
 * Everything is drawn as text on a fixed COLS × ROWS grid; the cell size is
 * derived from the viewport so the widest line always fits without wrapping.
 */
import {
  COLORS,
  FONT_STACK,
  HERO_TIMING,
  SUBTITLE,
  TITLE_LINES,
} from "../config";
import { renderWord } from "./art";
import { BLOOM_ORDER, BQ, TULIP_COUNT, bouquetMask, renderBouquet } from "./bouquet";
import { Raster, SpriteSheet } from "./raster";
import {
  ADVANCE,
  clamp,
  dprCap,
  fontReady,
  measureFont,
  mulberry32,
  prefersReducedMotion,
  setupCanvas,
  type GridMetrics,
} from "./grid";

interface TypedCell {
  c: number;
  r: number;
  ch: string;
  order: number;
}

interface Twinkle {
  c: number;
  r: number;
  phase: number;
  period: number;
  color: string;
}

const MAX_FONT = 22; // px — caps the hero on desktop
const SUB_SCALE = 0.6; // subtitle cell size relative to the main grid
const BQ_BASE_COLS = 39; // main columns the bouquet raster spans
const BQ_ROWS = 20; // main rows the bouquet raster spans
const STEM_ROWS = 14; // (virtual) rows the stems take to grow, for timing
const BLOOM_FRAMES = 7; // bloom length in T.bloomFrame units
const TWINKLE_SEQ = [".", "+", "*", "+", ".", " ", " ", " "];
const TWINKLE_ALPHA: Record<string, number> = { ".": 0.55, "+": 0.85, "*": 1 };

/** Build typed-cell list for a block of text rows (column-major reading order). */
function buildCells(rows: string[], col0: number, row0: number, orderBase: number) {
  const cells: TypedCell[] = [];
  const width = Math.max(...rows.map((r) => r.length));
  let n = orderBase;
  for (let c = 0; c < width; c++) {
    for (let r = 0; r < rows.length; r++) {
      const ch = rows[r][c];
      if (ch && ch !== " ") cells.push({ c: col0 + c, r: row0 + r, ch, order: n++ });
    }
  }
  return { cells, count: n - orderBase, width };
}

export function startHero(
  canvas: HTMLCanvasElement,
  hero: HTMLElement,
  hint: HTMLElement,
): () => void {
  const reduced = prefersReducedMotion();
  let disposed = false;
  let raf = 0;
  let visible = true;

  /* ---------- static layout (grid units) ---------- */
  const titleRows = TITLE_LINES.map((w) => renderWord(w));
  const subRows = renderWord(SUBTITLE);
  const widest = Math.max(...titleRows.map((r) => r[0].length), BQ_BASE_COLS - 4);
  let COLS = widest + 4;
  if (COLS % 2 === 0) COLS += 1;
  // the bouquet is a fine raster that spans BQ_BASE_COLS main columns, centred
  const bqCol = Math.floor((COLS - BQ_BASE_COLS) / 2);

  // rows: 0 margin | 1-3 line 1 | 4 gap | 5-7 line 2 | 8 gap | 9-10 subtitle | 11-12 gap | bouquet | margin
  const ROW_T1 = 1;
  const ROW_T2 = 5;
  const ROW_SUB = 9;
  const ROW_BQ = 13;
  const ROWS = ROW_BQ + BQ_ROWS + 1;

  const l1 = buildCells(titleRows[0], Math.floor((COLS - titleRows[0][0].length) / 2), ROW_T1, 0);
  const l2 = buildCells(titleRows[1], Math.floor((COLS - titleRows[1][0].length) / 2), ROW_T2, l1.count);
  const titleCells = [...l1.cells, ...l2.cells];
  const sub = buildCells(subRows, 0, 0, 0);

  /* ---------- timeline ---------- */
  const T = HERO_TIMING;
  const titleStart = 0.25;
  const titleEnd = titleStart + (l1.count + l2.count) * T.typeCell;
  const subStart = titleEnd + 0.12;
  const subEnd = subStart + sub.count * T.typeSubCell;
  const stemStart = subEnd + T.pauseBeforeStems;
  const stemEnd = stemStart + STEM_ROWS * T.stemRow;
  const bloomBase = stemEnd + 0.05;
  const bloomDur = BLOOM_FRAMES * T.bloomFrame;
  const introEnd = bloomBase + (TULIP_COUNT - 1) * T.bloomStagger + bloomDur;
  const bloomStart: number[] = [];
  BLOOM_ORDER.forEach((tulipIdx, i) => (bloomStart[tulipIdx] = bloomBase + i * T.bloomStagger));

  /* ---------- twinkles: placed only in empty space ---------- */
  const occStatic = new Uint8Array(COLS * ROWS);
  const markStatic = (c: number, r: number) => {
    for (let dr = -1; dr <= 1; dr++)
      for (let dc = -1; dc <= 1; dc++) {
        const cc = c + dc;
        const rr = r + dr;
        if (cc >= 0 && cc < COLS && rr >= 0 && rr < ROWS) occStatic[rr * COLS + cc] = 1;
      }
  };
  titleCells.forEach((x) => markStatic(x.c, x.r));
  // forbid the whole title / subtitle bands
  const bands: [number, number, number, number][] = [
    [ROW_T1, ROW_T1 + 2, l1.cells[0].c - 1, l1.cells[0].c + l1.width],
    [ROW_T2, ROW_T2 + 2, l2.cells[0].c - 1, l2.cells[0].c + l2.width],
    [ROW_SUB - 1, ROW_SUB + 2, 0, COLS - 1],
  ];
  // keep twinkles out of the (fully grown) bouquet, with a little sway margin
  const mask = bouquetMask();
  for (let r = 0; r < mask.rows; r++)
    for (let c = 0; c < mask.cols; c++) {
      if (mask.ink[r * mask.cols + c] < 0.05) continue;
      markStatic(
        bqCol + Math.floor(((c + 0.5) * BQ_BASE_COLS) / mask.cols),
        ROW_BQ + Math.floor(((r + 0.5) * BQ_ROWS) / mask.rows),
      );
    }
  const rng = mulberry32(1407);
  const twinkles: Twinkle[] = [];
  for (let tries = 0; tries < 900 && twinkles.length < 22; tries++) {
    const c = Math.floor(rng() * COLS);
    const r = Math.floor(rng() * ROWS);
    if (occStatic[r * COLS + c]) continue;
    if (bands.some(([r0, r1, c0, c1]) => r >= r0 && r <= r1 && c >= c0 && c <= c1)) continue;
    if (twinkles.some((q) => Math.abs(q.c - c) < 3 && Math.abs(q.r - r) < 2)) continue;
    const pick = rng();
    twinkles.push({
      c,
      r,
      phase: rng(),
      period: 3.2 + rng() * 3.6,
      color: pick < 0.22 ? COLORS.pink : pick < 0.6 ? COLORS.dim : COLORS.text,
    });
  }

  /* ---------- runtime state ---------- */
  const ctx0 = canvas.getContext("2d")!;
  let ctx = ctx0;
  let M: GridMetrics;
  let MS: GridMetrics; // subtitle metrics
  let subX = 0;
  let subY = 0;
  // bouquet raster: its own fine cell size, centred under the title
  const raster = new Raster(BQ.cols, BQ.rows);
  let sheet: SpriteSheet | null = null;
  let bqX = 0;
  let bqY = 0;
  const occ = new Uint8Array(COLS * ROWS);
  let t0 = 0;
  let lastAlpha = 1;

  function layout() {
    const dpr = dprCap();
    const w = hero.clientWidth;
    const h = hero.clientHeight;
    const hintReserve = 76;
    const availW = Math.min(w - 16, COLS * ADVANCE * MAX_FONT);
    const availH = h - hintReserve - 20;
    let fs = Math.min(availW / (COLS * ADVANCE), availH / (ROWS * 1.32), MAX_FONT);
    fs = Math.max(8, Math.floor(fs * ADVANCE * dpr) / dpr / ADVANCE); // whole device-pixel cells

    M = measureFont(ctx0, fs, dpr);
    ctx = setupCanvas(canvas, COLS * M.cw, ROWS * M.ch, dpr);

    // subtitle uses its own (smaller) cell size on the same pixel lattice
    const cwS = Math.max(1 / dpr, Math.round(M.cw * SUB_SCALE * dpr) / dpr);
    MS = measureFont(ctx, cwS / ADVANCE, dpr);
    MS.cw = cwS;
    const subW = sub.width * MS.cw;
    subX = Math.round(((COLS * M.cw - subW) / 2) * dpr) / dpr;
    subY = Math.round((ROW_SUB * M.ch + (2 * M.ch - 3 * MS.ch) / 2) * dpr) / dpr;

    // bouquet: BQ.cols × BQ.rows fine cells fill BQ_BASE_COLS × BQ_ROWS main cells
    const cwB = (BQ_BASE_COLS * M.cw) / BQ.cols;
    const chB = (BQ_ROWS * M.ch) / BQ.rows;
    sheet = new SpriteSheet(cwB, chB, dpr);
    bqX = Math.round(((COLS * M.cw - BQ_BASE_COLS * M.cw) / 2) * dpr) / dpr;
    bqY = ROW_BQ * M.ch;

    if (reduced || t0) draw(reduced ? 1e9 : (performance.now() - t0) / 1000);
  }

  function put(c: number, r: number, ch: string, color: string, alpha = 1) {
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return;
    occ[r * COLS + c] = 1;
    if (ch === " ") return;
    if (alpha !== lastAlpha) {
      ctx.globalAlpha = alpha;
      lastAlpha = alpha;
    }
    ctx.fillStyle = color;
    ctx.fillText(ch, (c + 0.5) * M.cw, r * M.ch + M.baseline);
  }

  function draw(t: number) {
    const live = t < 1e8; // false => static (reduced-motion) frame
    ctx.clearRect(0, 0, COLS * M.cw, ROWS * M.ch);
    occ.fill(0);
    lastAlpha = 1;
    ctx.globalAlpha = 1;

    /* --- subtitle (own scale) --- */
    ctx.font = `400 ${MS.fs}px ${FONT_STACK}`;
    ctx.fillStyle = COLORS.text;
    for (const cell of sub.cells) {
      if (t < subStart + cell.order * T.typeSubCell) continue;
      ctx.fillText(cell.ch, subX + (cell.c + 0.5) * MS.cw, subY + cell.r * MS.ch + MS.baseline);
    }
    for (let c = 0; c < COLS; c++) {
      occ[ROW_SUB * COLS + c] = 1;
      occ[(ROW_SUB + 1) * COLS + c] = 1;
    }

    /* --- title --- */
    ctx.font = `400 ${M.fs}px ${FONT_STACK}`;
    for (const cell of titleCells) {
      if (t < titleStart + cell.order * T.typeCell) continue;
      put(cell.c, cell.r, cell.ch, COLORS.text);
    }

    /* --- bouquet (shaded detailed-ASCII raster) --- */
    const idle = live ? clamp((t - introEnd) / 1.8) : 0;
    const amp = 3.9 * idle * idle * (3 - 2 * idle); // gentle sway, in fine cells
    raster.clear();
    renderBouquet(raster, {
      grow: live ? clamp((t - stemStart) / (stemEnd - stemStart)) : 1,
      bloom: Array.from({ length: TULIP_COUNT }, (_, i) =>
        live ? clamp((t - bloomStart[i]) / bloomDur) : 1,
      ),
      t,
      amp,
    });
    sheet!.paint(ctx, raster, bqX, bqY);

    /* --- twinkles (only into free cells) --- */
    const tw = live ? clamp((t - (introEnd - 1.2)) / 1.4) : 1;
    if (tw > 0) {
      for (const q of twinkles) {
        if (occ[q.r * COLS + q.c]) continue;
        const s = live ? (t / q.period + q.phase) % 1 : q.phase;
        const ch = TWINKLE_SEQ[Math.floor(s * TWINKLE_SEQ.length)];
        if (ch === " ") continue;
        put(q.c, q.r, ch, q.color, TWINKLE_ALPHA[ch] * tw);
      }
    }
    ctx.globalAlpha = 1;
    lastAlpha = 1;
  }

  /* ---------- hint: pulses after the intro, fades after first scroll ---------- */
  let hintDismissed = false;
  let hintShown = false;
  const showHint = () => {
    if (hintDismissed || hintShown) return;
    hintShown = true;
    hint.classList.add("show");
  };
  const onScroll = () => {
    if (window.scrollY > 12 && !hintDismissed) {
      hintDismissed = true;
      hint.classList.remove("show");
      hint.classList.add("gone");
      window.removeEventListener("scroll", onScroll);
    }
  };
  window.addEventListener("scroll", onScroll, { passive: true });

  /* ---------- loop ---------- */
  function frame(now: number) {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    if (!visible) return;
    const t = (now - t0) / 1000;
    if (t > introEnd - 0.6) showHint();
    draw(t);
  }

  const ro = new ResizeObserver(() => layout());
  const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));

  fontReady().then(() => {
    if (disposed) return;
    layout();
    ro.observe(hero);
    io.observe(hero);
    canvas.style.opacity = "1";
    if (reduced) {
      draw(1e9);
      showHint();
    } else {
      t0 = performance.now();
      raf = requestAnimationFrame(frame);
    }
  });

  return () => {
    disposed = true;
    cancelAnimationFrame(raf);
    ro.disconnect();
    io.disconnect();
    window.removeEventListener("scroll", onScroll);
  };
}
