import { useEffect, useRef } from "react";
import { SCROLL_HINT, SUBTITLE, TITLE_LINES } from "../config";
import { startHero } from "../lib/heroEngine";

/** Section 1 — ASCII title, subtitle and the blooming bouquet (all on one canvas). */
export default function Hero() {
  const heroRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hintRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return startHero(canvasRef.current!, heroRef.current!, hintRef.current!);
  }, []);

  return (
    <section ref={heroRef} className="hero">
      <canvas
        ref={canvasRef}
        className="hero-canvas"
        role="img"
        aria-label={`${TITLE_LINES.join(" ")}, ${SUBTITLE}. A bouquet of five red tulips blooming.`}
      />
      <div ref={hintRef} className="hint" aria-hidden="true">
        <span>{SCROLL_HINT}</span>
      </div>
    </section>
  );
}
