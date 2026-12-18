/* ==========================================================================
   ✎  EDIT ME — everything personal lives in this file.
   ========================================================================== */

/** Who the letter is for (shown as the salutation and the hero subtitle). */
export const TO_NAME = "Bebe";

/** Who it is from (shown in the signature: "with love, <FROM_NAME>"). */
export const FROM_NAME = "[Your name]";

/**
 * The letter. One array entry = one line / paragraph.
 * Use "" for a blank line. Long entries wrap automatically.
 * The salutation ("Dear Bebe,") is added for you — don't repeat it here.
 * Scroll length grows with the letter: ~1 screen of scrolling per 250 characters.
 */
export const LETTER = [
  "[Line 1] Another month with you, and I still catch myself smiling at nothing.",
  "",
  "[Line 2] Thank you for being soft when I'm loud, calm when I'm anxious, and home wherever we are.",
  "",
  "[Line 3] I love your laugh, the way you steal my fries, and how you make ordinary days feel like little celebrations.",
  "",
  "[Line 4] I don't need big words today. I just want you to know that you are my favourite person, and I'd choose you again every single month.",
  "",
  "[Line 5] Here's to more sunsets, more dumb jokes, and more of us.",
];

/* --------------------------------------------------------------------------
   Hero text
   -------------------------------------------------------------------------- */
export const TITLE_LINES = ["HAPPY", "MONTHSARY"] as const;
export const SUBTITLE = TO_NAME;
export const SCROLL_HINT = "scroll down ↓";
export const SIGNATURE_PREFIX = "with love,";

/* --------------------------------------------------------------------------
   Palette — the ONLY colours used anywhere on the page.
   -------------------------------------------------------------------------- */
export const COLORS = {
  bg: "#000000",
  text: "#ecebe6", // soft white
  dim: "#6f6f6f", // secondary / dim gray
  red: "#ff5a5a", // tulip heads
  green: "#22c55e", // stems
  pink: "#ffa8c5", // hearts & petals
} as const;

/* --------------------------------------------------------------------------
   Typography
   -------------------------------------------------------------------------- */
export const FONT_STACK =
  '"JetBrains Mono", "IBM Plex Mono", ui-monospace, "SF Mono", "DejaVu Sans Mono", Menlo, Consolas, monospace';

/* --------------------------------------------------------------------------
   Letter behaviour
   -------------------------------------------------------------------------- */
export const LETTER_CONFIG = {
  /** Characters revealed per viewport-height of scrolling. */
  charsPerViewport: 250,
  /** Extra viewport-heights of scroll after the last character (a calm pause). */
  tailViewports: 0.45,
  /** Smoothing speed for typing (higher = snappier, lower = silkier). */
  smoothing: 9,
  /** Width of the ASCII progress bar, in characters. */
  progressSlots: 20,
};

/* --------------------------------------------------------------------------
   Hero intro timing (seconds)
   -------------------------------------------------------------------------- */
export const HERO_TIMING = {
  /** seconds per title cell while typing */
  typeCell: 0.011,
  /** seconds per subtitle cell while typing */
  typeSubCell: 0.03,
  /** pause after the subtitle before the stems start growing */
  pauseBeforeStems: 0.25,
  /** seconds per stem row while growing */
  stemRow: 0.085,
  /** delay between one tulip starting to bloom and the next */
  bloomStagger: 0.42,
  /** seconds per bloom frame */
  bloomFrame: 0.15,
};
