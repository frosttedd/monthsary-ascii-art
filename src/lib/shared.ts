/**
 * Tiny mutable bridge between the Letter (which knows scroll/typing state)
 * and the Ending canvas (which needs to know when to play and where the text is).
 * Read/written inside rAF loops, so it deliberately avoids React state.
 */
export const shared = {
  /** true once the last letter character is typed */
  ended: false,
  /** viewport rect of the letter text (for softening particles behind it) */
  textRect: { x: 0, y: 0, w: 0, h: 0 },
};
