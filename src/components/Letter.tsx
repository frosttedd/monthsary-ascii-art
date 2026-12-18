import { useEffect, useMemo, useRef } from "react";
import {
  FROM_NAME,
  LETTER,
  LETTER_CONFIG,
  SIGNATURE_PREFIX,
  TO_NAME,
} from "../config";
import { clamp, prefersReducedMotion } from "../lib/grid";
import { shared } from "../lib/shared";

/**
 * Section 2 + 3 — the scroll-driven letter and its signature.
 *
 * A tall section holds a sticky, centred panel. Scroll progress (0..1) is
 * mapped to a character count, eased, and written into two spans:
 *   [typed text][▌ caret][untyped text, transparent]
 * The untyped text is still laid out (just invisible) so wrapping never jumps.
 */
export default function Letter() {
  const sectionRef = useRef<HTMLElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const blockRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLParagraphElement>(null);
  const typedRef = useRef<HTMLSpanElement>(null);
  const restRef = useRef<HTMLSpanElement>(null);
  const caretRef = useRef<HTMLSpanElement>(null);
  const sigRef = useRef<HTMLParagraphElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const barFillRef = useRef<HTMLSpanElement>(null);
  const barEmptyRef = useRef<HTMLSpanElement>(null);

  const full = useMemo(() => [`Dear ${TO_NAME},`, "", ...LETTER].join("\n"), []);
  const total = full.length;
  const reduced = useMemo(() => prefersReducedMotion(), []);
  const K = 1 + total / LETTER_CONFIG.charsPerViewport + LETTER_CONFIG.tailViewports;

  useEffect(() => {
    const section = sectionRef.current!;
    const panel = panelRef.current!;
    const view = viewRef.current!;
    const block = blockRef.current!;
    const text = textRef.current!;
    const typed = typedRef.current!;
    const rest = restRef.current!;
    const caret = caretRef.current!;
    const sig = sigRef.current!;
    const bar = barRef.current!;
    const barFill = barFillRef.current!;
    const barEmpty = barEmptyRef.current!;
    const slots = LETTER_CONFIG.progressSlots;

    let raf = 0;
    let follow = false; // text taller than panel even at min size -> follow caret
    let panelH = window.innerHeight;
    let shown = -1;
    let barFilled = -1;
    let barVisible = false;
    let ended = false;
    let lastChange = -1e9;
    let ty = 0;
    let d = 0; // eased character count
    let last = performance.now();

    rest.textContent = full;
    typed.textContent = "";

    const publishRect = () => {
      const r = block.getBoundingClientRect();
      shared.textRect = { x: r.left, y: r.top, w: r.width, h: r.height };
    };

    /** Pick the largest font size (within limits) that fits the whole letter. */
    const fit = () => {
      panelH = panel.offsetHeight;
      const maxFs = Math.min(17, Math.max(14, window.innerWidth / 23));
      let fs = maxFs;
      block.style.fontSize = `${fs}px`;
      block.style.transform = "none";
      const avail = view.clientHeight;
      while (fs > 11.5 && block.offsetHeight > avail) {
        fs -= 0.5;
        block.style.fontSize = `${fs}px`;
      }
      follow = block.offsetHeight > avail;
      view.classList.toggle("follow", follow);
      publishRect();
    };

    const setBar = (frac: number) => {
      const n = Math.round(frac * slots);
      if (n === barFilled) return;
      barFilled = n;
      barFill.textContent = "█".repeat(n);
      barEmpty.textContent = "░".repeat(slots - n);
    };

    const setText = (n: number) => {
      typed.textContent = full.slice(0, n);
      rest.textContent = full.slice(n);
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      const rect = section.getBoundingClientRect();
      const vh = window.innerHeight;

      /* progress bar visibility: appears once the letter panel is near */
      const wantBar = !reduced && rect.top < vh * 0.35 && rect.bottom > vh * 0.2;
      if (wantBar !== barVisible) {
        barVisible = wantBar;
        bar.classList.toggle("on", wantBar);
      }

      let target: number;
      if (reduced) {
        target = total;
        d = total;
      } else {
        const span = Math.max(1, (total / LETTER_CONFIG.charsPerViewport) * panelH);
        const p = clamp(-rect.top / span);
        target = p * total;
        const diff = target - d;
        d = Math.abs(diff) < 0.35 ? target : d + diff * (1 - Math.exp(-dt * LETTER_CONFIG.smoothing));
      }

      const n = Math.min(total, Math.max(0, Math.floor(d + 1e-6)));
      if (n !== shown) {
        shown = n;
        lastChange = now;
        setText(n);
        setBar(n / total);
      }
      caret.classList.toggle("typing", now - lastChange < 220);
      caret.style.display = reduced ? "none" : "";

      /* ending state — also true in reduced-motion once the panel is on screen */
      const nowEnded = reduced ? rect.top < vh * 0.55 : n >= total;
      if (nowEnded !== ended) {
        ended = nowEnded;
        shared.ended = ended;
        sig.classList.toggle("on", ended);
        publishRect();
      }

      /* tall-text fallback: keep the caret line in view */
      if (follow && !reduced) {
        const avail = view.clientHeight;
        const lineH = parseFloat(getComputedStyle(text).lineHeight) || 28;
        const want = Math.min(0, avail - (caret.offsetTop + lineH * 2.4));
        ty += (want - ty) * (1 - Math.exp(-dt * 8));
        block.style.transform = `translate3d(0,${ty.toFixed(1)}px,0)`;
      } else if (ty !== 0) {
        ty = 0;
        block.style.transform = "none";
      }
    };

    fit();
    setBar(0);
    const ro = new ResizeObserver(fit);
    ro.observe(panel);
    window.addEventListener("resize", fit);
    document.fonts?.ready.then(fit);
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("resize", fit);
      shared.ended = false;
    };
  }, [full, total, reduced]);

  return (
    <>
      {/* thin ASCII progress bar */}
      <div ref={barRef} className="bar" aria-hidden="true">
        <span className="bar-dim">[</span>
        <span ref={barFillRef} className="bar-fill" />
        <span ref={barEmptyRef} className="bar-dim" />
        <span className="bar-dim">]</span>
      </div>

      <section
        ref={sectionRef}
        className={`letter${reduced ? " reduced" : ""}`}
        style={{ ["--k" as string]: K }}
        aria-label={`A letter for ${TO_NAME}`}
      >
        <div ref={panelRef} className="panel">
          <div ref={viewRef} className="view">
            <div ref={blockRef} className="block">
              {/* animated, visual-only copy */}
              <p ref={textRef} className="letter-text" aria-hidden="true">
                <span ref={typedRef} />
                <span ref={caretRef} className="caret">▌</span>
                <span ref={restRef} className="rest" />
              </p>
              {/* real text for screen readers */}
              <p className="sr-only">{full}</p>
              <p ref={sigRef} className="sig">
                {SIGNATURE_PREFIX} {FROM_NAME} <span className="heart">♥</span>
              </p>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
