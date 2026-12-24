import { useEffect, useRef, useState } from "react";
import { getBackgroundById, useEffectPrefs } from "../lib/profileEffects.js";
import CustomEffectFrame from "./CustomEffectFrame.jsx";

/* Fixed backdrop behind everything: columns of coloured glyphs falling straight
   down over a flat dark field. Document-space coordinates so the rain scrolls
   with the page, pre-baked sprite atlas for fast blitting, reused column arrays
   to avoid GC churn, optional opaque-element occlusion (e.g. video player shell),
   and automatic pause when hidden or fullscreen. */

const DENSITY  = 110;
const MAX_DROPS = 420;
const SPECKS = 90;
const COLOURS = ["#5b9dff", "#f472b6", "#a855f7", "#c4b5fd", "#e8ecf6"];
const GLYPHS = "ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ0123456789:=*+<>|";
const CELL = 17;
const SPRITE = 26;
const BASE = 16;
const PAD = 2;

function pick() {
  return (Math.random() * GLYPHS.length) | 0;
}

let atlas = null;
function sheet() {
  if (atlas) return atlas;
  const ss = Math.min(window.devicePixelRatio || 1, 2);
  const cell = Math.round(SPRITE * ss);
  const stride = cell + PAD * 2;
  const canvas = document.createElement("canvas");
  // A GPU reset empties the sheet, glyphs already marked as drawn included.
  const drop = () => { if (atlas?.canvas === canvas) atlas = null; };
  canvas.addEventListener("contextlost", drop);
  canvas.addEventListener("contextrestored", drop);
  canvas.width = stride * GLYPHS.length;
  canvas.height = stride * (COLOURS.length + 1);
  const g = canvas.getContext("2d");
  g.font = `${BASE}px "JetBrains Mono", ui-monospace, monospace`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  atlas = { canvas, g, ss, cell, stride, drawn: new Uint8Array(GLYPHS.length * (COLOURS.length + 1)) };
  return atlas;
}

function blit(ctx, gi, ci, head, x, y, box) {
  const a = sheet();
  const row = head ? COLOURS.length : ci;
  const n = row * GLYPHS.length + gi;
  const sx = gi * a.stride + PAD;
  const sy = row * a.stride + PAD;
  if (!a.drawn[n]) {
    a.drawn[n] = 1;
    a.g.save();
    a.g.setTransform(a.ss, 0, 0, a.ss, sx, sy);
    a.g.beginPath();
    a.g.rect(0, 0, SPRITE, SPRITE);
    a.g.clip();
    a.g.fillStyle = head ? "#eef1f8" : COLOURS[ci];
    a.g.fillText(GLYPHS[gi], SPRITE / 2, SPRITE / 2);
    a.g.restore();
  }
  ctx.drawImage(a.canvas, sx, sy, a.cell, a.cell, x - box / 2, y - box / 2, box, box);
}

function NativeCyberRain({ occludeSelector = null, minFrameMs = 9.5 }) {
  const rootRef   = useRef(null);
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let cx = -999, cy = -999;
    function onMove(e) { cx = e.clientX; cy = e.clientY; }
    window.addEventListener("pointermove", onMove, { passive: true });

    const ctx = canvas.getContext("2d");
    let w = 0, h = 0, fieldH = 0, raf = 0, last = 0;

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width  = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function reset(d, i, first, t) {
      const depth = 0.2 + Math.random() * 0.8;
      d.depth = depth;
      d.x = first ? ((i * 0.6180339887) % 1) * w : Math.random() * w;
      d.len = 6 + Math.round(depth * 14);
      d.y = first ? Math.random() * fieldH : -CELL * d.len - Math.random() * h * 0.3;
      d.speed = 40 + depth * 130;
      d.colour = (Math.random() * COLOURS.length) | 0;
      d.chars = d.chars || [];
      d.next = d.next || [];
      d.chars.length = d.next.length = d.len;
      for (let j = 0; j < d.len; j++) {
        d.chars[j] = pick();
        d.next[j] = t + Math.random() * 1.2;
      }
      d.hit = 0;
    }

    const drops = [];
    function measure(t) {
      const doc = Math.max(
        document.documentElement.scrollHeight,
        document.body ? document.body.scrollHeight : 0,
        h,
      );
      fieldH = doc;
      const want = Math.min(MAX_DROPS, Math.round(DENSITY * (fieldH / h)));
      while (drops.length > want) drops.pop();
      while (drops.length < want) {
        const d = {};
        reset(d, drops.length, true, t);
        drops.push(d);
      }
    }

    resize();
    measure(0);

    const specks = Array.from({ length: SPECKS }, () => ({
      x: 0, y: 0, vy: 0, life: 0, born: 1, ch: 0, colour: 0,
    }));
    let speckAt = 0;

    function shed(x, y, colour, depth) {
      const n = 2 + Math.round(depth * 3);
      for (let i = 0; i < n; i++) {
        const p = specks[speckAt = (speckAt + 1) % SPECKS];
        p.x = x + (i - n / 2) * 3;
        p.y = y + i * 6;
        p.vy = 30 + Math.random() * 50 * depth;
        p.ch = pick();
        p.born = p.life = 1.1 + Math.random() * 1.1;
        p.colour = colour;
      }
    }

    const INSET = 12 + 3 * 18;
    let shell = null;
    function cover() {
      if (!occludeSelector) return null;
      if (shell === null || (shell && !shell.isConnected)) shell = document.querySelector(occludeSelector) || false;
      const el = shell;
      if (!el || el.getAnimations?.().some(a => a.playState !== "finished")) return null;
      const r = el.getBoundingClientRect();
      if (r.width <= INSET * 2 || r.height <= INSET * 2) return null;
      return { l: r.left + INSET, t: r.top + INSET, r: r.right - INSET, b: r.bottom - INSET };
    }

    let sinceMeasure = 0;
    let drawnScroll = -1;

    function frame(now) {
      raf = requestAnimationFrame(frame);
      const scroll = window.scrollY || window.pageYOffset || 0;
      if (last && now - last < minFrameMs && scroll === drawnScroll) return;
      if (document.fullscreenElement) { last = 0; return; }
      drawnScroll = scroll;
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 0.016;
      last = now;
      const t = now / 1000;

      sinceMeasure += dt;
      if (sinceMeasure > 0.4) { sinceMeasure = 0; shell = null; measure(t); }

      const worldCy = cy + scroll;
      const hide = cover();

      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";

      for (const d of drops) {
        d.y += d.speed * dt;

        const tail = d.y - CELL * (d.len - 1);
        if (tail > fieldH + CELL) { reset(d, 0, false, t); continue; }

        d.hit = Math.max(0, d.hit - dt * 0.9);

        const headY = d.y - scroll;
        if (headY < -CELL || tail - scroll > h + CELL) continue;

        const near = Math.abs(cx - d.x) < 22 &&
                     worldCy > tail - CELL && worldCy < d.y + CELL;
        if (d.hit < 0.25 && near) {
          d.hit = 1;
          shed(d.x, worldCy, d.colour, d.depth);
        }

        const scale = (10 + d.depth * 6) / BASE;
        const box = SPRITE * scale;
        const dim = 0.09 + d.depth * 0.2;
        const behind = hide && d.x - box / 2 >= hide.l && d.x + box / 2 <= hide.r;

        for (let i = 0; i < d.len; i++) {
          const y = headY - i * CELL;

          if (t > d.next[i]) {
            d.next[i] = t + (i === 0 ? 0.7 : 0.22) + Math.random() * (i === 0 ? 0.9 : 0.7);
            d.chars[i] = pick();
          }

          if (y < -CELL) break;
          if (y > h + CELL) continue;
          if (behind && y - box / 2 >= hide.t && y + box / 2 <= hide.b) continue;
          const head = i === 0;
          const fade = 1 - i / d.len;
          ctx.globalAlpha = Math.min(0.9,
            (head ? dim * 2.6 : dim * fade * fade) + d.hit * (head ? 0.35 : 0.16));
          blit(ctx, d.chars[i], d.colour, head && d.hit < 0.2, d.x, y, box);
        }
      }

      const speckBox = SPRITE * (11 / BASE);
      for (const p of specks) {
        if (p.life <= 0) continue;
        p.life -= dt;
        p.y += p.vy * dt;
        p.vy *= Math.max(0, 1 - dt * 0.4);
        const y = p.y - scroll;
        if (y < -speckBox || y > h + speckBox) continue;
        const k = Math.max(0, p.life / p.born);
        ctx.globalAlpha = k * k * 0.5;
        blit(ctx, p.ch, p.colour, false, p.x, y, speckBox);
      }

      ctx.globalAlpha = 1;
    }

    if (!reduced) raf = requestAnimationFrame(frame);

    function onVisibility() {
      if (document.hidden || document.fullscreenElement) { cancelAnimationFrame(raf); raf = 0; }
      else if (!raf && !reduced) { last = 0; raf = requestAnimationFrame(frame); }
    }

    function onResize() { resize(); measure(performance.now() / 1000); }

    // After a GPU reset the canvas comes back empty and unscaled.
    function onRestored() { atlas = null; onResize(); }

    canvas.addEventListener("contextrestored", onRestored);
    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("fullscreenchange", onVisibility);
    return () => {
      canvas.removeEventListener("contextrestored", onRestored);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("fullscreenchange", onVisibility);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [occludeSelector, minFrameMs]);

  return (
    <div className="cyber-bg" ref={rootRef} aria-hidden="true">
      <canvas className="cyber-rain" ref={canvasRef} />
      <div className="cyber-grain" />
      <div className="cyber-vignette" />
    </div>
  );
}

function CustomAppBackground({ bg }) {
  const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useEffect(() => {
    let t = 0;
    const onResize = () => {
      clearTimeout(t);
      t = setTimeout(() => setSize({ w: window.innerWidth, h: window.innerHeight }), 150);
    };
    window.addEventListener("resize", onResize);
    return () => { clearTimeout(t); window.removeEventListener("resize", onResize); };
  }, []);

  return (
    <div className="cyber-bg" aria-hidden="true">
      <CustomEffectFrame
        key={`${bg.id}:${bg.html?.length}:${bg.css?.length}:${bg.js?.length}`}
        effect={bg}
        seed="app-bg"
        w={size.w}
        h={size.h}
        avoid={null}
      />
      <div className="cyber-grain" />
      <div className="cyber-vignette" />
    </div>
  );
}

export default function CyberBackground({ occludeSelector = null, minFrameMs = 9.5 } = {}) {
  const prefs = useEffectPrefs();
  const bgId = prefs.background || "cyber-rain";
  if (bgId === "none") return null;
  if (bgId === "cyber-rain") return <NativeCyberRain occludeSelector={occludeSelector} minFrameMs={minFrameMs} />;
  const bg = getBackgroundById(bgId, prefs);
  if (!bg) return <NativeCyberRain occludeSelector={occludeSelector} minFrameMs={minFrameMs} />;
  return <CustomAppBackground bg={bg} />;
}
