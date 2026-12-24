import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import PackCardPreview from "./PackCardPreview.jsx";
import { packParts } from "../lib/packInstall.js";
import { themeColors } from "../lib/theme.js";
import { createTurns } from "../lib/turns.js";

const takeTurn = createTurns(3, 1500);

function ThemeStill({ theme }) {
  const c = themeColors(theme);
  return (
    <span className="pack-still-theme" style={{ background: `radial-gradient(circle at 20% 0%, rgba(${c["--glow-rgb"]}, 0.28), transparent 65%)` }}>
      <span className="theme-orb" style={{ "--orb-a": c["--glow"], "--orb-b": c["--accent"] }} />
      <span className="pack-swatch-chip" style={{ background: c["--accent"], color: c["--on-accent"] }}>Button</span>
      <span className="pack-swatch-chip" style={{ background: c["--glow"], color: c["--on-glow"] }}>Glow</span>
    </span>
  );
}

/* A card's picture: the style itself, stopped a few seconds in, so it costs
   nothing once drawn. Only cards on or near the screen have one.
   - load(item): resolves to the pack, or null to show `placeholder` instead
   - themeVars: left out, a bundle is drawn in its own theme */
export default function PackStill({ item, load, themeVars, tint, placeholder }) {
  const ref = useRef(null);
  const loadRef = useRef(load);
  const doneRef = useRef(null);
  const [near, setNear] = useState(false);
  const [loaded, setLoaded] = useState(null); // { item, pack }
  const [turn, setTurn] = useState(false);

  useEffect(() => { loadRef.current = load; });

  useEffect(() => {
    const el = ref.current;
    const io = new IntersectionObserver(
      entries => setNear(entries[entries.length - 1].isIntersecting),
      { root: el.closest(".pack-body"), rootMargin: "250px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!near) return undefined;
    let live = true;
    Promise.resolve(item)
      .then(i => loadRef.current(i))
      .then(pack => { if (live) setLoaded({ item, pack }); })
      .catch(() => { if (live) setLoaded({ item, pack: null }); });
    return () => { live = false; };
  }, [near, item]);

  const pack = loaded?.item === item ? loaded.pack : null;
  const parts = useMemo(() => (pack ? packParts(pack) : {}), [pack]);
  const moving = Boolean(parts.background || parts.profileEffect);
  const waits = near && moving;
  useEffect(() => {
    if (!waits) return undefined;
    const done = takeTurn(() => setTurn(true));
    doneRef.current = done;
    return () => { done(); setTurn(false); };
  }, [waits]);
  const onStill = useCallback(() => doneRef.current?.(), []);

  const ownVars = useMemo(() => (parts.theme ? themeColors(parts.theme) : null), [parts]);

  return (
    <span ref={ref} className="pack-still">
      {parts.theme && !moving && <ThemeStill theme={parts.theme} />}
      {waits && turn && (
        <PackCardPreview pack={pack} themeVars={themeVars === undefined ? ownVars : themeVars} tint={tint} still onStill={onStill} />
      )}
      {loaded && !pack && placeholder && <span className="pack-bank-nothumb">{placeholder}</span>}
    </span>
  );
}
