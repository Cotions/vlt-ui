import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  MSG, buildSrcDoc, diffFrameState, isFrameMessage, normalizeAvoid, readThemeVars, themeVarsToCss, tintMarkup,
} from "../lib/effectFrame.js";
import { refreshFramePointer, registerFramePointer } from "../lib/framePointer.js";

function readHostTheme() {
  const vars = readThemeVars(getComputedStyle(document.documentElement));
  return { vars, css: themeVarsToCss(vars) };
}

function overlayTheme(host, own) {
  if (!own) return host;
  const vars = { ...host.vars, ...own };
  return { vars, css: themeVarsToCss(vars) };
}

// Snapshot the frame document is built from. It only changes when the pack
// content/seed changes or the running frame asks for a reload, so size and
// theme changes reach a live frame by postMessage instead of a full reload.
function makeBoot({ effect, seed, w, h, avoid, theme, tint, still }, rev) {
  return {
    rev,
    html: effect?.html || "",
    css: effect?.css || "",
    js: effect?.js || "",
    seed: String(seed ?? ""),
    w,
    h,
    avoid: normalizeAvoid(avoid),
    themeCss: theme.css,
    themeVars: theme.vars,
    tint,
    still,
  };
}

// Sandboxed transparent iframe that runs any HTML/CSS/JS profile effect.
// `themeVars` (keep its identity stable) replaces some of the app's theme
// colours for this frame alone; `tint` repaints everything in it in one colour.
// `still` (ms, fixed) shows the effect stopped at that moment; onStill() is
// called once it is drawn.
export default function CustomEffectFrame({ effect, seed, w, h, avoid, onError, themeVars = null, tint: tintColor = null, still = 0, onStill }) {
  const token = `pfx-${useId()}`;
  const frameRef = useRef(null);
  const [hostTheme, setHostTheme] = useState(readHostTheme);
  const theme = useMemo(() => overlayTheme(hostTheme, themeVars), [hostTheme, themeVars]);
  const tint = useMemo(() => tintMarkup(tintColor), [tintColor]);
  const [visible, setVisible] = useState(() => (typeof document === "undefined" ? true : !document.hidden));

  useEffect(() => {
    const onVis = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  // A still costs nothing while the tab is hidden, so it is not rebuilt for that.
  const live = Boolean((visible || still) && effect && w && h);
  const [boot, setBoot] = useState(() => (live ? makeBoot({ effect, seed, w, h, avoid, theme, tint, still }, 0) : null));

  // Rebuild only when the pack itself changes (by content, not object identity).
  if (!live) {
    if (boot) setBoot(null);
  } else if (
    !boot
    || boot.html !== (effect.html || "")
    || boot.css !== (effect.css || "")
    || boot.js !== (effect.js || "")
    || boot.seed !== String(seed ?? "")
  ) {
    setBoot(makeBoot({ effect, seed, w, h, avoid, theme, tint, still }, (boot?.rev ?? -1) + 1));
  }

  const latestRef = useRef(null);
  const bootRef = useRef(boot);
  const sentRef = useRef(null); // what the running frame has; null until pfx-ready
  const onErrorRef = useRef(onError);
  const onStillRef = useRef(onStill);

  const push = () => {
    const win = frameRef.current?.contentWindow;
    const sent = sentRef.current;
    const next = latestRef.current;
    if (!win || !sent || !next || sent.rev !== bootRef.current?.rev) return;
    for (const msg of diffFrameState(sent, next, token)) win.postMessage(msg, "*");
    sentRef.current = { ...next, rev: sent.rev };
  };
  const pushRef = useRef(push);
  const pointerRef = useRef(null);

  // Hover feed: the shared host listener posts pfx-pointer to this frame once
  // it is ready (see framePointer.js).
  useEffect(() => {
    if (still) return undefined;
    const entry = {
      token,
      frame: () => frameRef.current,
      ready: () => Boolean(sentRef.current),
      post: msg => frameRef.current?.contentWindow?.postMessage(msg, "*"),
    };
    pointerRef.current = entry;
    const off = registerFramePointer(entry);
    return () => { off(); pointerRef.current = null; };
  }, [token, still]);

  useLayoutEffect(() => {
    bootRef.current = boot;
    if (!boot || sentRef.current?.rev !== boot.rev) sentRef.current = null;
  }, [boot]);

  useLayoutEffect(() => {
    latestRef.current = { w, h, avoid: normalizeAvoid(avoid), themeCss: theme.css, themeVars: theme.vars, tint };
    onErrorRef.current = onError;
    onStillRef.current = onStill;
    pushRef.current = push;
  });

  // Forward size/avoid/theme changes into the running frame (no-op when unchanged).
  useEffect(() => { pushRef.current(); });

  // Stay in sync when the user switches or previews a theme; ignore unrelated
  // class/style mutations that leave the theme vars untouched.
  useEffect(() => {
    const sync = () => {
      const next = readHostTheme();
      setHostTheme(prev => (prev.css === next.css ? prev : next));
    };
    sync();
    const mo = new MutationObserver(sync);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "class"] });
    return () => mo.disconnect();
  }, []);

  useEffect(() => {
    const onMsg = e => {
      const win = frameRef.current?.contentWindow;
      if (!win || e.source !== win || !isFrameMessage(e.data, token)) return;
      const data = e.data;
      if (data.type === MSG.ERROR) {
        onErrorRef.current?.(data.message);
        return;
      }
      if (data.type === MSG.STILL) {
        onStillRef.current?.();
        return;
      }
      const current = bootRef.current;
      if (!current || data.rev !== current.rev) return;
      if (data.type === MSG.READY) {
        sentRef.current = { ...current };
        pushRef.current();
        // A fresh document knows nothing of the cursor yet.
        if (pointerRef.current) pointerRef.current.last = null;
        refreshFramePointer();
      } else if (data.type === MSG.RELOAD) {
        // The pack can't take this change live (no ctx.onResize / ctx.onTheme
        // handler): rebuild the frame from the latest values, like before.
        sentRef.current = null;
        const next = latestRef.current;
        setBoot(b => (b && b.rev === data.rev
          ? { ...b, ...next, rev: b.rev + 1 }
          : b));
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [token]);

  const srcDoc = useMemo(() => (boot ? buildSrcDoc({ ...boot, token }) : ""), [boot, token]);

  if (!live || !srcDoc) return null;
  return (
    <iframe
      ref={frameRef}
      className="pfx-frame"
      title=""
      aria-hidden="true"
      tabIndex={-1}
      // Hover reaches the pack by message; the frame itself never takes events.
      style={{ pointerEvents: "none" }}
      sandbox="allow-scripts"
      srcDoc={srcDoc}
    />
  );
}
