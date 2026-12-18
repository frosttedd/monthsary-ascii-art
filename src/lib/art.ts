/**
 * Hand-crafted ASCII lettering: a compact figlet-style double-line face.
 * (The flowers live in bouquet.ts / raster.ts as shaded, detailed ASCII.)
 */

/* --------------------------------------------------------------------------
   Lettering — a compact 3-row double-line face (3 cols wide per glyph)
   -------------------------------------------------------------------------- */
const GLYPHS: Record<string, [string, string, string]> = {
  A: ["╔═╗", "╠═╣", "╩ ╩"],
  B: ["╔╗ ", "╠╩╗", "╚═╝"],
  C: ["╔═╗", "║  ", "╚═╝"],
  D: ["╔╦╗", " ║║", "═╩╝"],
  E: ["╔══", "╠═ ", "╚══"],
  F: ["╔══", "╠═ ", "╩  "],
  G: ["╔═╗", "║ ╦", "╚═╝"],
  H: ["╦ ╦", "╠═╣", "╩ ╩"],
  I: [" ╦ ", " ║ ", " ╩ "],
  J: ["  ╦", "  ║", "╚═╝"],
  K: ["╦╔═", "╠╩╗", "╩ ╩"],
  L: ["╦  ", "║  ", "╩═╝"],
  M: ["╔╦╗", "║║║", "╩ ╩"],
  N: ["╔╗╔", "║║║", "╝╚╝"],
  O: ["╔═╗", "║ ║", "╚═╝"],
  P: ["╔═╗", "╠═╝", "╩  "],
  Q: ["╔═╗", "║ ║", "╚═╩"],
  R: ["╦═╗", "╠╦╝", "╩╚═"],
  S: ["╔═╗", "╚═╗", "╚═╝"],
  T: ["╔╦╗", " ║ ", " ╩ "],
  U: ["╦ ╦", "║ ║", "╚═╝"],
  V: ["╦ ╦", "║ ║", " ╚╝"],
  W: ["╦ ╦", "║║║", "╚╩╝"],
  X: ["╚╗╔", " ╠╣", "╔╝╚"],
  Y: ["╦ ╦", "╚╦╝", " ╩ "],
  Z: ["╔═╗", " ╔╝", "╚═╝"],
  // lowercase overrides (everything else falls back to its capital)
  b: ["║  ", "╠═╗", "╚═╝"],
  e: ["╔═╗", "╠══", "╚═╝"],
  "!": [" ║ ", " ║ ", " . "],
  "-": ["   ", "═══", "   "],
  " ": ["   ", "   ", "   "],
};

/** Render a word into 3 equal-width text rows. */
export function renderWord(word: string, gap = 1): string[] {
  const rows = ["", "", ""];
  [...word].forEach((raw, i) => {
    const g = GLYPHS[raw] ?? GLYPHS[raw.toUpperCase()] ?? GLYPHS[" "];
    for (let r = 0; r < 3; r++) rows[r] += (i ? " ".repeat(gap) : "") + g[r];
  });
  return rows;
}

