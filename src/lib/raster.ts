/**
 * Detailed-ASCII raster.
 *
 * Instead of hand-placed glyphs, the flowers are *shaded* into a fine grid of
 * cells: every cell gets a brightness ("ink") and a colour. Brightness picks a
 * character from a density ramp (` .'^:-+/tfjxXO0#&@`) so that light, shadow,
 * petal seams and highlights all read as texture made purely of text.
 */
import { FONT_STACK } from "../config";
import { ADVANCE } from "./grid";

/** A monospace cell is ~2.2× taller than wide; the raster works in square-ish "physical" units. */
export const ASP = 2.2;

export type RGB = [number, number, number];

export const hexRGB = (h: string): RGB => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function mixInto(a: RGB, b: RGB, t: number, out: RGB): RGB {
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
  return out;
}

/** Shade a palette colour: dark core → base → soft highlight. Writes into `out`. */
export function tone(base: RGB, s: number, hi: RGB, out: RGB): RGB {
  const t = Math.pow(clamp01(s), 0.8);
  const k = 0.4 + 0.6 * t;
  out[0] = base[0] * k;
  out[1] = base[1] * k;
  out[2] = base[2] * k;
  if (s > 0.82) {
    const h = clamp01((s - 0.82) * 2.4);
    out[0] += (hi[0] - out[0]) * h;
    out[1] += (hi[1] - out[1]) * h;
    out[2] += (hi[2] - out[2]) * h;
  }
  return out;
}

/** Cheap deterministic per-cell noise in [0,1). */
export function hash2(c: number, r: number): number {
  let h = Math.imul(c | 0, 374761393) ^ Math.imul(r | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export class Raster {
  readonly n: number;
  readonly ink: Float32Array;
  readonly cov: Float32Array;
  readonly rgb: Float32Array;
  // scratch layer (keeps the strongest sample per cell for one primitive)
  private sA: Float32Array;
  private sInk: Float32Array;
  private sRgb: Float32Array;
  private touched: Int32Array;
  private nt = 0;

  constructor(
    readonly cols: number,
    readonly rows: number,
  ) {
    this.n = cols * rows;
    this.ink = new Float32Array(this.n);
    this.cov = new Float32Array(this.n);
    this.rgb = new Float32Array(this.n * 3);
    this.sA = new Float32Array(this.n);
    this.sInk = new Float32Array(this.n);
    this.sRgb = new Float32Array(this.n * 3);
    this.touched = new Int32Array(this.n);
  }

  /** Height in physical units. */
  get height() {
    return this.rows * ASP;
  }

  clear() {
    this.ink.fill(0);
    this.cov.fill(0);
    this.nt = 0;
    this.sA.fill(0);
  }

  /** Blend one sample (coverage `a`, brightness `ink`, colour `c`) over the cell. */
  paint(i: number, a: number, ink: number, c: RGB) {
    if (a <= 0.01) return;
    if (a > 1) a = 1;
    const cv = this.cov[i];
    const nc = cv + a * (1 - cv);
    this.ink[i] = this.ink[i] * (1 - a) + ink * a;
    const k = a / nc;
    const j = i * 3;
    this.rgb[j] += (c[0] - this.rgb[j]) * k;
    this.rgb[j + 1] += (c[1] - this.rgb[j + 1]) * k;
    this.rgb[j + 2] += (c[2] - this.rgb[j + 2]) * k;
    this.cov[i] = nc;
  }

  /** Scratch sample; call commit() once the primitive is finished. */
  splat(c: number, r: number, a: number, ink: number, col: RGB) {
    if (c < 0 || c >= this.cols || r < 0 || r >= this.rows || a <= 0.03) return;
    const i = r * this.cols + c;
    const cur = this.sA[i];
    if (a <= cur) return;
    if (cur === 0) this.touched[this.nt++] = i;
    this.sA[i] = a;
    this.sInk[i] = ink;
    const j = i * 3;
    this.sRgb[j] = col[0];
    this.sRgb[j + 1] = col[1];
    this.sRgb[j + 2] = col[2];
  }

  commit() {
    const tmp: RGB = [0, 0, 0];
    for (let k = 0; k < this.nt; k++) {
      const i = this.touched[k];
      const j = i * 3;
      tmp[0] = this.sRgb[j];
      tmp[1] = this.sRgb[j + 1];
      tmp[2] = this.sRgb[j + 2];
      this.paint(i, this.sA[i], this.sInk[i], tmp);
      this.sA[i] = 0;
    }
    this.nt = 0;
  }
}

/* --------------------------------------------------------------------------
   Character ramp: sparse → dense. All plain ASCII (present in the subset font).
   -------------------------------------------------------------------------- */
const RAMP = " .'`^\",:;-~_!i+<>l1/\\|()tfjrxnuvczIJLY?XUTZ0OQCGoakbdpqwm%#&8BWM@$";
const RAMP_LEN = RAMP.length;

/** Pre-rendered, tinted glyph sprites → thousands of cells per frame stay cheap. */
export class SpriteSheet {
  private cache = new Map<number, HTMLCanvasElement>();
  private sw: number;
  private sh: number;
  private fs: number;

  constructor(
    readonly cw: number,
    readonly ch: number,
    readonly dpr: number,
  ) {
    this.fs = cw / ADVANCE;
    this.sw = Math.ceil(cw * dpr) + 2;
    this.sh = Math.ceil(ch * dpr) + 2;
  }

  private sprite(ci: number, q: number): HTMLCanvasElement {
    const key = ci * 32768 + q;
    let s = this.cache.get(key);
    if (s) return s;
    s = document.createElement("canvas");
    s.width = this.sw;
    s.height = this.sh;
    const g = s.getContext("2d")!;
    const dec = (v: number) => (v << 3) | (v >> 2);
    g.fillStyle = `rgb(${dec((q >> 10) & 31)},${dec((q >> 5) & 31)},${dec(q & 31)})`;
    g.font = `400 ${this.fs * this.dpr}px ${FONT_STACK}`;
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    g.fillText(RAMP[ci], this.sw / 2, this.sh / 2 + 0.365 * this.fs * this.dpr);
    this.cache.set(key, s);
    return s;
  }

  /** Draw a raster whose top-left corner sits at (ox, oy) in CSS px. */
  paint(ctx: CanvasRenderingContext2D, R: Raster, ox: number, oy: number) {
    const { cols, rows, ink, rgb } = R;
    const dpr = this.dpr;
    const wCss = this.sw / dpr;
    const hCss = this.sh / dpr;
    ctx.imageSmoothingEnabled = false;
    for (let r = 0; r < rows; r++) {
      const y = Math.round((oy + (r + 0.5) * this.ch - hCss / 2) * dpr) / dpr;
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        const v = ink[i];
        if (v < 0.07) continue;
        let idx = Math.floor(Math.pow(v > 1 ? 1 : v, 0.85) * (RAMP_LEN - 1) + (hash2(c, r) - 0.5) * 2.6);
        if (idx < 1) idx = 1;
        else if (idx >= RAMP_LEN) idx = RAMP_LEN - 1;
        const j = i * 3;
        const q =
          ((Math.min(255, rgb[j]) >> 3) << 10) |
          ((Math.min(255, rgb[j + 1]) >> 3) << 5) |
          (Math.min(255, rgb[j + 2]) >> 3);
        const x = Math.round((ox + (c + 0.5) * this.cw - wCss / 2) * dpr) / dpr;
        ctx.drawImage(this.sprite(idx, q), x, y, wCss, hCss);
      }
    }
  }
}
