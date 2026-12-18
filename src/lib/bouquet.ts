/**
 * Procedural, shaded tulips drawn into an ASCII Raster.
 *
 *  • tulip heads: six overlapping petals on an egg-shaped cup, lit from the
 *    upper left (diffuse + highlight), with seams, shadows and a hollow interior
 *  • stems: lit cylinders;  leaves: folded blades with a midrib and veins
 *  • a pink ribbon bow ties the bunch
 *
 * Everything is evaluated per cell, so it animates (grow, bloom, sway) for free.
 * All geometry is in "physical" units: 1 unit = one cell wide, ASP units = one cell tall.
 */
import { COLORS } from "../config";
import { ASP, Raster, clamp01, hexRGB, mixInto, smooth, tone, type RGB } from "./raster";

const RED = hexRGB(COLORS.red);
const GREEN = hexRGB(COLORS.green);
const PINK = hexRGB(COLORS.pink);
const WHITE: RGB = [255, 255, 255];
const RED_HI = mixInto(PINK, WHITE, 0.35, [0, 0, 0]);
const GREEN_HI = mixInto(GREEN, WHITE, 0.45, [0, 0, 0]);
const PINK_HI = mixInto(PINK, WHITE, 0.6, [0, 0, 0]);

const DEG = 180 / Math.PI;
const RAD = Math.PI / 180;

// light from the upper left, slightly toward the viewer
const LV = (() => {
  const v = [-0.5, 0.62, 0.6];
  const m = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / m, v[1] / m, v[2] / m];
})();
// half-vector for the highlight
const HV = (() => {
  const v = [LV[0], LV[1], LV[2] + 1];
  const m = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / m, v[1] / m, v[2] / m];
})();

const easeInOut = (t: number) => t * t * (3 - 2 * t);
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const angDiff = (a: number, b: number) => ((((a - b) % 360) + 540) % 360) - 180;

/* ==========================================================================
   Tulip head
   ========================================================================== */
const HN = 2.6; // head height in units of the head radius
interface Petal {
  c: number; // centre angle (deg) around the cup, 0 = facing the viewer
  hw: number; // half width (deg)
  layer: number; // outer petals sit above inner ones
  tip: number; // tip height (0..1 of the cup)
}
const PETALS: Petal[] = [
  { c: 0, hw: 46, layer: 2, tip: 1.0 },
  { c: 120, hw: 46, layer: 2, tip: 0.97 },
  { c: -120, hw: 46, layer: 2, tip: 0.97 },
  { c: 60, hw: 42, layer: 1, tip: 0.92 },
  { c: -60, hw: 42, layer: 1, tip: 0.92 },
  { c: 180, hw: 42, layer: 1, tip: 0.92 },
];

/** Cup radius at height u (0 base → 1 tip). `oo` = how open the bloom is. */
function profile(u: number, oo: number): number {
  const t = u < 0.38 ? (u - 0.38) / 0.38 : (u - 0.38) / 0.62;
  const egg = Math.sqrt(Math.max(0, 1 - t * t));
  const flare = oo * 0.7 * Math.pow(Math.max(0, (u - 0.42) / 0.58), 1.7);
  return (0.2 + 0.8 * egg) * (0.84 + 0.16 * oo) + flare;
}

export interface HeadOpts {
  /** base centre (physical units); y grows downward */
  x: number;
  y: number;
  /** head radius in units */
  sc: number;
  /** 0 = tight bud … 1 = fully open */
  open: number;
  /** sideways lean: units of x per unit of height */
  tilt: number;
}

const _c: RGB = [0, 0, 0];
const _t: RGB = [0, 0, 0];

export function head(R: Raster, o: HeadOpts) {
  const ssz = 0.55 + 0.45 * smooth(0, 0.75, o.open);
  const oo = smooth(0.12, 1, o.open);
  const sc = o.sc * ssz;
  const halfW = 1.45 * sc + Math.abs(o.tilt) * HN * sc;
  const topY = o.y - HN * sc - 2;
  const hwK = 1 - 0.14 * oo;
  const notchK = 0.1 + 0.1 * oo;
  const r0 = Math.max(0, Math.floor(topY / ASP));
  const r1 = Math.min(R.rows - 1, Math.ceil((o.y + 2) / ASP));

  for (let r = r0; r <= r1; r++) {
    const py = (r + 0.5) * ASP;
    const hgt = o.y - py;
    const Y = hgt / sc;
    let u = Y / HN;
    if (u < -0.04 || u > 1.04) continue;
    if (u < 0) u = 0;
    if (u > 1) u = 1;
    const Rr = profile(u, oo);
    const du = 0.02;
    const Rp = (profile(Math.min(1, u + du), oo) - profile(Math.max(0, u - du), oo)) / ((Math.min(1, u + du) - Math.max(0, u - du)) * HN);
    const cx = o.x + o.tilt * hgt;
    const botA = clamp01(hgt / 1.4 + 0.5);
    const ao = 0.5 + 0.5 * smooth(0, 0.4, u);
    const tipT = smooth(0.6, 1, u);

    for (let c = Math.floor(cx - halfW); c <= Math.ceil(cx + halfW); c++) {
      if (c < 0 || c >= R.cols) continue;
      const X = (c + 0.5 - cx) / sc;
      const dSide = (Rr - Math.abs(X)) * sc;
      if (dSide < -0.6) continue;
      const sideA = clamp01(dSide + 0.5);
      const k = Math.max(-1, Math.min(1, X / Rr));
      const th = Math.asin(k) * DEG;

      let mode = 0;
      let aTop = 1;
      let best: Petal | null = null;
      let phi = 0;
      let hw = 0;

      /* ---- front surface ---- */
      let bestLayer = -1;
      for (const p of PETALS) {
        const d = angDiff(th, p.c);
        if (Math.abs(d) <= p.hw * hwK && p.layer > bestLayer) {
          best = p;
          bestLayer = p.layer;
          phi = d;
        }
      }
      if (best) {
        hw = best.hw * hwK;
        const pn = Math.abs(phi) / hw;
        const Hp = best.tip - notchK * Math.pow(pn, 1.7);
        const dTop = (Hp - u) * HN * sc;
        if (dTop > -0.6) {
          mode = 1;
          aTop = clamp01(dTop / 1.3 + 0.5);
        }
      }

      /* ---- inside of the far petals (visible through the opening) ---- */
      let bestB: Petal | null = null;
      if (mode === 0 && oo > 0.1) {
        const psi = 180 - th;
        let bl = -1;
        for (const p of PETALS) {
          const d = angDiff(psi, p.c);
          if (Math.abs(d) <= p.hw * hwK && p.layer > bl) {
            bestB = p;
            bl = p.layer;
            phi = d;
          }
        }
        if (bestB) {
          const hwb = bestB.hw * hwK;
          const Hp = bestB.tip - notchK * Math.pow(Math.abs(phi) / hwb, 1.7);
          const dTop = (Hp - u) * HN * sc;
          if (dTop > -0.6) {
            mode = 2;
            aTop = clamp01(dTop / 1.3 + 0.5);
          }
        }
      }
      if (mode === 0) continue;
      const a = Math.min(sideA, aTop, botA);
      if (a <= 0.02) continue;

      let ink: number;
      if (mode === 1) {
        const phiN = phi / hw;
        const te = (th + phiN * 16) * RAD; // petals are curved, not flat
        let nx = Math.sin(te);
        let ny = -Rp * 0.7;
        let nz = Math.cos(te);
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl;
        ny /= nl;
        nz /= nl;
        const diff = Math.max(0, nx * LV[0] + ny * LV[1] + nz * LV[2]);
        const spec = Math.pow(Math.max(0, nx * HV[0] + ny * HV[1] + nz * HV[2]), 16);
        ink = 0.3 + 0.85 * diff + 0.2 * Math.pow(1 - Math.abs(phiN), 2); // lit side + a highlight down each petal
        // seam where one petal overlaps the next
        ink *= 1 - 0.62 * smooth(0.8, 1, Math.abs(phiN));
        // shadow an outer petal casts on the inner one beside it
        if (best!.layer === 1) {
          for (const p of PETALS) {
            if (p.layer !== 2) continue;
            const d = Math.abs(angDiff(th, p.c)) - p.hw * hwK;
            if (d > 0 && d < 10) ink *= 0.6 + 0.4 * (d / 10);
          }
        }
        ink *= (0.62 + 0.38 * ao) * (1 + 0.07 * Math.sin(phiN * 9.4));
        ink += spec * 0.45;
        tone(RED, ink, RED_HI, _c);
        const tint = tipT * 0.4 * clamp01(ink + 0.15);
        mixInto(_c, PINK, tint, _c);
      } else {
        // inner face of the far petals: deep, warm shadow
        const nx = -k;
        const nz = Math.sqrt(Math.max(0, 1 - k * k));
        const diff = Math.max(0, nx * LV[0] + Rp * 0.5 * LV[1] + nz * LV[2]);
        ink = (0.14 + 0.5 * diff) * (0.35 + 0.65 * smooth(0.15, 0.95, u));
        tone(RED, ink, RED_HI, _c);
      }
      R.paint(r * R.cols + c, a, ink, _c);
    }
  }
}

/* ==========================================================================
   Stems & strips (leaves, ribbon tails)
   ========================================================================== */
interface StemOpts {
  xAt: (y: number) => number;
  yTop: number;
  yBot: number;
  w: number;
}

function stem(R: Raster, o: StemOpts) {
  const r0 = Math.max(0, Math.floor(o.yTop / ASP));
  const r1 = Math.min(R.rows - 1, Math.floor(o.yBot / ASP));
  for (let r = r0; r <= r1; r++) {
    const py = (r + 0.5) * ASP;
    if (py < o.yTop || py > o.yBot) continue;
    const xc = o.xAt(py);
    const slope = (o.xAt(py + 1.1) - o.xAt(py - 1.1)) / 2.2;
    const wh = o.w * Math.sqrt(1 + slope * slope);
    for (let c = Math.floor(xc - wh - 1); c <= Math.ceil(xc + wh + 1); c++) {
      if (c < 0 || c >= R.cols) continue;
      const d = c + 0.5 - xc;
      const a = clamp01(wh - Math.abs(d) + 0.5);
      if (a <= 0) continue;
      const nx = Math.max(-1, Math.min(1, d / wh));
      const nz = Math.sqrt(1 - nx * nx);
      const diff = Math.max(0, nx * -0.6 + nz * 0.8);
      const ink = 0.2 + 0.85 * diff;
      tone(GREEN, ink, GREEN_HI, _c);
      R.paint(r * R.cols + c, a, ink, _c);
    }
  }
}

interface StripOpts {
  pt: (s: number) => [number, number];
  w: (s: number) => number;
  len: number;
  send: number;
  shade: (s: number, v: number) => number;
  base: RGB;
  hi: RGB;
}

function strip(R: Raster, o: StripOpts) {
  if (o.send <= 0.01) return;
  const n = Math.ceil((o.len * o.send) / 0.4);
  for (let i = 0; i <= n; i++) {
    const s = (i / n) * o.send;
    const [x, y] = o.pt(s);
    const [x2, y2] = o.pt(Math.min(1, s + 0.01));
    let tx = x2 - x;
    let ty = y2 - y;
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl;
    ty /= tl;
    const nx = -ty;
    const ny = tx;
    const w = o.w(s);
    if (w < 0.12) continue;
    const dv = Math.min(0.5, 0.4 / w);
    for (let v = -1; v <= 1.0001; v += dv) {
      const px = x + nx * v * w;
      const py = y + ny * v * w;
      const edge = (1 - Math.abs(v)) * w;
      const a = clamp01(edge / 0.8 + 0.15);
      const ink = o.shade(s, v);
      tone(o.base, ink, o.hi, _t);
      R.splat(Math.floor(px), Math.floor(py / ASP), a, ink, _t);
    }
  }
  R.commit();
}

type P2 = [number, number];
const bez = (p0: P2, p1: P2, p2: P2, s: number): P2 => {
  const m = 1 - s;
  return [m * m * p0[0] + 2 * m * s * p1[0] + s * s * p2[0], m * m * p0[1] + 2 * m * s * p1[1] + s * s * p2[1]];
};

interface LeafOpts {
  p0: P2;
  p1: P2;
  p2: P2;
  wmax: number;
  side: number; // -1 / 1: which way the blade folds
  grow: number;
  dim: number;
  sway: (y: number) => number;
}

function leaf(R: Raster, o: LeafOpts) {
  const len = Math.hypot(o.p2[0] - o.p0[0], o.p2[1] - o.p0[1]) * 1.15;
  strip(R, {
    pt: (s) => {
      const p = bez(o.p0, o.p1, o.p2, s);
      return [p[0] + o.sway(p[1]), p[1]];
    },
    w: (s) => o.wmax * Math.pow(Math.sin(Math.PI * Math.pow(Math.min(1, s), 0.62)), 0.85),
    len,
    send: clamp01(o.grow),
    base: GREEN,
    hi: GREEN_HI,
    shade: (s, v) => {
      const nx = o.side * v * 0.85;
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx));
      const diff = Math.max(0, nx * -0.6 + nz * 0.8);
      let ink = 0.2 + 0.85 * diff;
      if (Math.abs(v) < 0.1) ink = 0.2 + 0.75 * (1 - Math.abs(v) * 4); // midrib catches light
      ink *= 1 + 0.08 * Math.sin(s * 64 + Math.abs(v) * 13);
      ink *= 0.68 + 0.32 * smooth(0, 0.4, s);
      return ink * o.dim;
    },
  });
}

/* ==========================================================================
   Ribbon bow
   ========================================================================== */
function bow(R: Raster, cx: number, cy: number, k: number, sway: (y: number) => number) {
  if (k <= 0.01) return;
  const col: RGB = [0, 0, 0];

  // tails first (behind the knot)
  const tail = (dir: number, reach: number, len: number) => {
    const p0: P2 = [cx + dir * 1.2, cy + 2];
    const p1: P2 = [cx + dir * 4, cy + 11 * k];
    const p2: P2 = [cx + dir * reach * k, cy + len * k];
    strip(R, {
      pt: (s) => {
        const p = bez(p0, p1, p2, s);
        return [p[0] + sway(p[1]), p[1]];
      },
      w: (s) => 1.5 + 1.1 * s,
      len: len * 1.1,
      send: 1,
      base: PINK,
      hi: PINK_HI,
      shade: (s, v) => {
        const nx = dir * v * 0.8;
        const nz = Math.sqrt(Math.max(0, 1 - nx * nx));
        return (0.3 + 0.85 * Math.max(0, nx * -0.6 + nz * 0.8)) * (0.85 + 0.15 * Math.sin(s * 14));
      },
    });
  };
  tail(-1, 13, 24);
  tail(1, 11, 21);

  // loops
  const loop = (dir: number) => {
    const A = 11 * k;
    const B = 5.6 * k;
    const ox = cx + dir * 11 * k;
    const oy = cy - 3.5 * k;
    const ang = dir * -24 * RAD;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const rin = 0.42;
    for (let r = Math.max(0, Math.floor((oy - A) / ASP)); r <= Math.min(R.rows - 1, Math.ceil((oy + A) / ASP)); r++) {
      const py = (r + 0.5) * ASP - oy;
      for (let c = Math.max(0, Math.floor(ox - A - 1)); c <= Math.min(R.cols - 1, Math.ceil(ox + A + 1)); c++) {
        const px = c + 0.5 - ox;
        const lx = px * ca + py * sa;
        const ly = -px * sa + py * ca;
        const rho = Math.hypot(lx / A, ly / B);
        const a = clamp01((1 - rho) * B + 0.5) * clamp01((rho - rin) * B + 0.5);
        if (a <= 0.02) continue;
        const dl = Math.hypot(lx / A, ly / B) || 1;
        const ink = 0.42 + 0.55 * Math.max(0, (-lx / A / dl) * 0.5 + (-ly / B / dl) * 0.7) * (rho > 0.6 ? 1 : 0.6);
        tone(PINK, ink, PINK_HI, col);
        R.paint(r * R.cols + c, a, ink, col);
      }
    }
  };
  loop(-1);
  loop(1);

  // band
  const wb = 7;
  for (let r = Math.max(0, Math.floor((cy - 5) / ASP)); r <= Math.min(R.rows - 1, Math.ceil((cy + 6) / ASP)); r++) {
    const py = (r + 0.5) * ASP;
    for (let c = Math.floor(cx - wb - 1); c <= Math.ceil(cx + wb + 1); c++) {
      if (c < 0 || c >= R.cols) continue;
      const dx = c + 0.5 - cx;
      const yc = cy + 1.4 * (1 - (dx / wb) * (dx / wb));
      const a = clamp01(2.9 - Math.abs(py - yc) + 0.5) * clamp01(wb - Math.abs(dx) + 0.5);
      if (a <= 0.02) continue;
      const nx = Math.max(-1, Math.min(1, dx / wb));
      const diff = Math.max(0, nx * -0.6 + Math.sqrt(1 - nx * nx) * 0.8);
      const ink = 0.3 + 0.75 * diff + (py < yc ? 0.08 : -0.05);
      tone(PINK, ink, PINK_HI, col);
      R.paint(r * R.cols + c, a, ink, col);
    }
  }

  // knot
  const kr = 3.8 * k;
  for (let r = Math.max(0, Math.floor((cy - kr - 2) / ASP)); r <= Math.min(R.rows - 1, Math.ceil((cy + kr + 2) / ASP)); r++) {
    const py = (r + 0.5) * ASP - (cy + 0.2);
    for (let c = Math.max(0, Math.floor(cx - kr - 1)); c <= Math.min(R.cols - 1, Math.ceil(cx + kr + 1)); c++) {
      const px = c + 0.5 - cx;
      const rho = Math.hypot(px / kr, py / (kr * 1.05));
      const a = clamp01((1 - rho) * kr + 0.5);
      if (a <= 0.02) continue;
      const nx = px / kr;
      const ny = py / kr;
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      const ink = 0.35 + 0.8 * Math.max(0, nx * LV[0] + ny * LV[1] + nz * LV[2]);
      tone(PINK, ink, PINK_HI, col);
      R.paint(r * R.cols + c, a, ink, col);
    }
  }
}

/* ==========================================================================
   The bouquet (hero)
   ========================================================================== */
export const BQ = { cols: 112, rows: 58 };
const BQ_H = BQ.rows * ASP;
const CX = BQ.cols / 2;
const CONV = 100; // y where every stem meets
const BOW_Y = 100.5;

const TULIPS = [
  { dx: -38, by: 64, sc: 12, lean: -0.14 },
  { dx: -19, by: 50, sc: 12.6, lean: -0.06 },
  { dx: 0, by: 40, sc: 13.6, lean: 0 },
  { dx: 19, by: 50, sc: 12.6, lean: 0.06 },
  { dx: 38, by: 64, sc: 12, lean: 0.14 },
];
const TRUNK = [-2.6, -1.3, 0, 1.3, 2.6];
const DRAW_ORDER = [0, 4, 1, 3, 2]; // outer first, centre in front
/** order the tulips bloom in: centre first, then outward */
export const BLOOM_ORDER = [2, 1, 3, 0, 4];
export const TULIP_COUNT = TULIPS.length;

export interface BouquetState {
  /** stems + leaves growing up from the bottom, 0..1 */
  grow: number;
  /** per-tulip bloom amount, 0..1 (0 = not there yet) */
  bloom: number[];
  t: number;
  /** sway amplitude in cells (0 = still) */
  amp: number;
}

export function renderBouquet(R: Raster, st: BouquetState) {
  const { grow, t, amp } = st;
  const sway = (ph: number) => (y: number) =>
    amp > 0 ? amp * Math.sin(t * 1.15 - (y / 6.4) * 0.11 + ph) * Math.pow(Math.max(0, (BQ_H - y) / BQ_H), 1.4) : 0;
  const clipY = BQ_H - grow * (BQ_H - 2);
  const leafSway = sway(1.1);
  const lg = Math.pow(clamp01(grow), 0.85);

  /* back leaves */
  leaf(R, { p0: [CX - 3, 114], p1: [CX - 22, 100], p2: [CX - 42, 76], wmax: 4.4, side: -1, grow: lg, dim: 0.78, sway: leafSway });
  leaf(R, { p0: [CX + 3, 116], p1: [CX + 24, 103], p2: [CX + 44, 82], wmax: 4.2, side: 1, grow: lg, dim: 0.78, sway: leafSway });

  /* stems */
  const heads: { x: number; y: number; tilt: number }[] = [];
  TULIPS.forEach((tp, i) => {
    const sw = sway(i * 0.35);
    const side = Math.sign(tp.dx) || 1;
    const d = Math.abs(tp.dx);
    const xAt = (y: number) => {
      if (y >= CONV) return CX + TRUNK[i] + sw(y);
      const u = clamp01((y - tp.by) / (CONV - tp.by));
      return CX + TRUNK[i] * u + side * d * (1 - easeInOut(u)) + sw(y);
    };
    const hx = xAt(tp.by);
    const hh = HN * tp.sc;
    // the stem already curves, so the head only gets the lean + the sway difference
    heads[i] = { x: hx, y: tp.by, tilt: tp.lean + (sw(tp.by - hh) - sw(tp.by)) / hh };
    stem(R, { xAt, yTop: Math.max(tp.by - 1, clipY), yBot: BQ_H, w: 1.7 });
  });

  /* ribbon */
  if (clipY <= BOW_Y + 3) bow(R, CX, BOW_Y, smooth(0.78, 1, grow), sway(0.7));

  /* heads */
  for (const i of DRAW_ORDER) {
    const b = st.bloom[i];
    if (b <= 0) continue;
    const tp = TULIPS[i];
    head(R, { x: heads[i].x, y: heads[i].y, sc: tp.sc, open: easeOut(clamp01(b)), tilt: heads[i].tilt });
  }

  /* front leaves */
  leaf(R, { p0: [CX - 1, 127], p1: [CX - 28, 118], p2: [CX - 46, 106], wmax: 4.2, side: -1, grow: lg, dim: 1, sway: leafSway });
  leaf(R, { p0: [CX + 1, 127], p1: [CX + 26, 119], p2: [CX + 44, 100], wmax: 4, side: 1, grow: lg, dim: 1, sway: leafSway });
}

/** Cells that are occupied once fully grown (used to keep twinkles out of the art). */
export function bouquetMask(): Raster {
  const R = new Raster(BQ.cols, BQ.rows);
  renderBouquet(R, { grow: 1, bloom: TULIPS.map(() => 1), t: 0, amp: 0 });
  return R;
}

/* ==========================================================================
   A single potted-in-the-grass tulip (ending)
   ========================================================================== */
export interface PlantOpts {
  /** stem centre x, and the y of the ground line */
  x: number;
  ground: number;
  stem: number;
  sc: number;
  open: number;
  leaf: -1 | 0 | 1;
  t: number;
  phase: number;
}

export function renderPlant(R: Raster, o: PlantOpts) {
  const amp = 0.9;
  const top = o.ground - o.stem;
  const sw = (y: number) => amp * Math.sin(o.t * 0.9 + o.phase) * Math.pow(Math.max(0, (o.ground - y) / Math.max(1, o.stem + HN * o.sc)), 1.3);
  if (o.leaf) {
    leaf(R, {
      p0: [o.x, o.ground - 0.5],
      p1: [o.x + o.leaf * 8, o.ground - o.stem * 0.2 - 3],
      p2: [o.x + o.leaf * 14, o.ground - Math.min(o.stem + 2, 16)],
      wmax: 2.6,
      side: o.leaf,
      grow: smooth(0.2, 0.8, o.open),
      dim: 1,
      sway: sw,
    });
  }
  stem(R, { xAt: (y) => o.x + sw(y), yTop: top - 1, yBot: o.ground, w: 1.45 });
  const hh = HN * o.sc;
  head(R, { x: o.x + sw(top), y: top, sc: o.sc, open: easeOut(clamp01(o.open)), tilt: (sw(top - hh) - sw(top)) / hh });
}
