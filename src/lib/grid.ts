/**
 * Fixed character-grid helpers shared by both canvases.
 *
 * Every glyph is drawn into an integer cell (col,row). Cell size is snapped to
 * whole device pixels so box-drawing characters line up with zero seams.
 */
import { FONT_STACK } from "../config";

/** JetBrains Mono advance width is exactly 0.6em. */
export const ADVANCE = 0.6;

export interface GridMetrics {
  /** CSS-px cell width / height (snapped to device pixels) */
  cw: number;
  ch: number;
  /** font size in CSS px */
  fs: number;
  /** distance from top of the cell to the alphabetic baseline */
  baseline: number;
  dpr: number;
}

/** Measure the font's true line box so cells are exactly one line tall. */
export function measureFont(
  ctx: CanvasRenderingContext2D,
  fs: number,
  dpr: number,
): GridMetrics {
  ctx.font = `400 ${fs}px ${FONT_STACK}`;
  const m = ctx.measureText("M");
  const asc = m.fontBoundingBoxAscent ?? fs * 1.02;
  const desc = m.fontBoundingBoxDescent ?? fs * 0.3;
  const snap = (v: number) => Math.round(v * dpr) / dpr;
  const ch = snap(asc + desc);
  return { cw: snap(fs * ADVANCE), ch, fs, baseline: snap(asc), dpr };
}

/** Size a canvas for crisp rendering and return its 2D context. */
export function setupCanvas(
  canvas: HTMLCanvasElement,
  cssW: number,
  cssH: number,
  dpr: number,
  pinCssSize = true,
): CanvasRenderingContext2D {
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  if (pinCssSize) {
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
  }
  const ctx = canvas.getContext("2d", { alpha: true })!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  return ctx;
}

/** Wait (briefly) for the web font so the first canvas paint is correct. */
export async function fontReady(): Promise<void> {
  if (!("fonts" in document)) return;
  const sample = "HAPPY╔═╗║╠╣╦╩╚╝█▌~'`.*+";
  try {
    await Promise.race([
      document.fonts.load(`400 20px "JetBrains Mono"`, sample),
      new Promise((r) => setTimeout(r, 1800)),
    ]);
    await document.fonts.ready;
  } catch {
    /* fall back to whatever monospace is available */
  }
}

/** Tiny seeded PRNG so layouts are stable between frames / resizes. */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** Max device-pixel-ratio we bother with (3x phones gain nothing for text). */
export const dprCap = () => Math.min(window.devicePixelRatio || 1, 2);
