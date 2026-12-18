import { useEffect } from "react";
import { COLORS, FONT_STACK } from "./config";
import Ending from "./components/Ending";
import Hero from "./components/Hero";
import Letter from "./components/Letter";

/** Push the palette + font from config.ts into CSS variables. */
function applyTheme() {
  const s = document.documentElement.style;
  s.setProperty("--bg", COLORS.bg);
  s.setProperty("--text", COLORS.text);
  s.setProperty("--dim", COLORS.dim);
  s.setProperty("--red", COLORS.red);
  s.setProperty("--green", COLORS.green);
  s.setProperty("--pink", COLORS.pink);
  s.setProperty("--font", FONT_STACK);
}
applyTheme();

export default function App() {
  useEffect(() => {
    // Always start at the top, even after a refresh mid-letter.
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    window.scrollTo(0, 0);
  }, []);

  return (
    <>
      <Ending />
      <main className="page">
        <Hero />
        <Letter />
      </main>
    </>
  );
}
