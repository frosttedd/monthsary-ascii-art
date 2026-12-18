import { useEffect, useRef } from "react";
import { startEnding } from "../lib/endingEngine";

/** Section 3 — full-screen ASCII celebration, fixed behind the letter. */
export default function Ending() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => startEnding(ref.current!), []);
  return <canvas ref={ref} className="ending-canvas" aria-hidden="true" />;
}
