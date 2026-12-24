import { LUMA, isHex, tintTables } from "./theme.js";

// Pure helpers for the sandboxed effect iframe (CustomEffectFrame): the srcdoc
// builder, the in-frame runtime source and the host <-> frame message protocol.
// No React and no DOM access here so it can be unit-tested with `node --test`.
//
// Protocol (every message carries the frame's `token`; both sides also check
// `event.source`):
//   host -> frame  { type: "pfx-size",  token, w, h, avoid }
//   host -> frame  { type: "pfx-theme", token, css, vars }
//   host -> frame  { type: "pfx-tint",  token, markup }  "" for the pack's own colours, see tintMarkup
//   host -> frame  { type: "pfx-pointer", token, x, y, inside }  hover only, see pointerMessage
//   frame -> host  { type: "pfx-ready",  token, rev }          after the pack JS ran
//   frame -> host  { type: "pfx-reload", token, rev, reason }  pack can't take the change live
//   frame -> host  { type: "pfx-error",  token, message }
//   frame -> host  { type: "pfx-still",  token }               a still has been drawn

export const MSG = Object.freeze({
  SIZE: "pfx-size",
  THEME: "pfx-theme",
  TINT: "pfx-tint",
  POINTER: "pfx-pointer",
  READY: "pfx-ready",
  RELOAD: "pfx-reload",
  ERROR: "pfx-error",
  STILL: "pfx-still",
});

// Theme CSS custom properties copied from the host document into the sandboxed
// effect iframe so user CSS & JS always match the active theme. Keep in step with
// the "Runtime Contract" section of vlt-styles/AGENTS.md.
export const THEME_VARS = Object.freeze([
  "--bg", "--surface", "--surface-2", "--border", "--edge",
  "--text", "--text-dim", "--muted",
  "--accent", "--accent-hover", "--accent-bright", "--accent-light", "--accent-text", "--accent-rgb",
  "--glow", "--glow-rgb", "--on-accent", "--on-glow",
]);

// `style` is anything with getPropertyValue (a CSSStyleDeclaration in the browser).
export function readThemeVars(style) {
  const vars = {};
  for (const name of THEME_VARS) {
    const val = String(style?.getPropertyValue?.(name) ?? "").trim();
    if (val) vars[name] = val;
  }
  return vars;
}

export function themeVarsToCss(vars) {
  return Object.entries(vars || {})
    .map(([name, val]) => `${name}: ${val};`)
    .join(" ");
}

export function sameAvoid(a, b) {
  if (!a || !b) return !a && !b;
  return a.x1 === b.x1 && a.y1 === b.y1 && a.x2 === b.x2 && a.y2 === b.y2;
}

export function normalizeAvoid(avoid) {
  if (!avoid || typeof avoid !== "object") return null;
  const { x1, y1, x2, y2 } = avoid;
  return { x1, y1, x2, y2 };
}

// True when the pack runs any script. Such packs may have read ctx.w/h or theme
// colours once at start, so they need a reload unless they registered handlers.
export function packHasScript(effect) {
  return Boolean(String(effect?.js || "").trim()) || /<script[\s>]/i.test(String(effect?.html || ""));
}

// What the running frame should be told, given what it already has (`sent`) and
// the host's current values (`next`). Both are { w, h, avoid, themeCss, themeVars, tint }.
export function diffFrameState(sent, next, token) {
  const out = [];
  if (!sent || !next) return out;
  if (sent.w !== next.w || sent.h !== next.h || !sameAvoid(sent.avoid, next.avoid)) {
    out.push({ type: MSG.SIZE, token, w: next.w, h: next.h, avoid: normalizeAvoid(next.avoid) });
  }
  if (sent.themeCss !== next.themeCss) {
    out.push({ type: MSG.THEME, token, css: next.themeCss, vars: { ...(next.themeVars || {}) } });
  }
  if ((sent.tint || "") !== (next.tint || "")) {
    out.push({ type: MSG.TINT, token, markup: next.tint || "" });
  }
  return out;
}

const LUMA_ROW = `${LUMA.join(" ")} 0 0`;

// Repaints a whole effect in shades of one colour, whatever colours it is drawn
// in: brightness in, that colour out. It has to live inside the frame, because
// browsers do not run the page's own SVG filters over a sandboxed iframe. Its id
// carries the colour, so a new colour is always a new filter.
export function tintMarkup(color) {
  if (!isHex(color)) return "";
  const id = `pfx-tint-${color.slice(1).toLowerCase()}`;
  const [r, g, b] = tintTables(color).map(t => t.join(" "));
  return `<svg width="0" height="0" aria-hidden="true"><filter id="${id}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">`
    + `<feColorMatrix type="matrix" values="${LUMA_ROW} ${LUMA_ROW} ${LUMA_ROW} 0 0 0 1 0"/>`
    + `<feComponentTransfer><feFuncR type="table" tableValues="${r}"/><feFuncG type="table" tableValues="${g}"/><feFuncB type="table" tableValues="${b}"/></feComponentTransfer>`
    + `</filter></svg><style>html { filter: url(#${id}) !important; }</style>`;
}

// The pfx-pointer message to send one frame for the cursor's latest position,
// or null when it needs none. `prev` is the last pointer message the frame got
// (null before any), `rect` the frame's getBoundingClientRect() (null to skip
// reading it), `point` the cursor's client position (null once it left the
// window), `view` the viewport size { w, h }. x and y are CSS pixels from the
// frame's top-left corner. A frame hears about the cursor only while it is
// inside the frame, plus one inside:false when it leaves the frame, the frame
// goes off-screen or the cursor leaves the window.
export function pointerMessage(prev, rect, point, view, token) {
  const shown = Boolean(rect) && rect.width > 0 && rect.height > 0
    && rect.right > 0 && rect.bottom > 0 && rect.left < view.w && rect.top < view.h;
  const left = prev?.inside ? { type: MSG.POINTER, token, x: prev.x, y: prev.y, inside: false } : null;
  if (!point || !shown) return left;
  const x = point.x - rect.left;
  const y = point.y - rect.top;
  if (!(x >= 0 && y >= 0 && x < rect.width && y < rect.height)) {
    return prev?.inside ? { ...left, x, y } : null;
  }
  if (prev?.inside && prev.x === x && prev.y === y) return null;
  return { type: MSG.POINTER, token, x, y, inside: true };
}

export function isFrameMessage(data, token) {
  return Boolean(data) && typeof data === "object" && data.token === token && typeof data.type === "string";
}

export function escapeCloseTag(str, tag) {
  return String(str || "").replace(new RegExp(`</${tag}`, "gi"), `<\\/${tag}`);
}

// Runs inside the iframe, before the pack's own script. It exposes
// window.__pfxRun(fn) for the pack script and posts pfx-ready once the document
// (and so the pack script) has run. Written in ES5 for old embedded engines.
export const FRAME_RUNTIME = String.raw`(function () {
  var INIT = JSON.parse(document.getElementById("pfx-init").textContent);
  var cleanups = [];
  var resizeHandlers = [];
  var themeHandlers = [];
  var pointerHandlers = [];
  var reloadAsked = false;
  function post(msg) {
    msg.token = INIT.token;
    try { window.parent.postMessage(msg, "*"); } catch (_) {}
  }
  function reportError(err) {
    var msg;
    try { msg = err && err.message ? err.message : String(err); } catch (_) { msg = "Unknown error"; }
    post({ type: "pfx-error", message: msg });
  }
  window.addEventListener("error", function (e) { reportError(e.error || e.message); });
  window.addEventListener("unhandledrejection", function (e) { reportError(e.reason); });

  function rng(str) {
    var s = 1;
    var src = str == null ? INIT.seed : String(str);
    for (var i = 0; i < src.length; i++) s = (s * 31 + src.charCodeAt(i)) % 2147483647 || 1;
    return function () { return (s = (s * 16807) % 2147483647) / 2147483647; };
  }
  function starPath(s) {
    var k = s * 0.12;
    return "M0 " + (-s) + "C" + k + " " + (-k) + " " + k + " " + (-k) + " " + s + " 0C" + k + " " + k + " " + k + " " + k + " 0 " + s + "C" + (-k) + " " + k + " " + (-k) + " " + k + " " + (-s) + " 0C" + (-k) + " " + (-k) + " " + (-k) + " " + (-k) + " 0 " + (-s) + "Z";
  }
  function register(list) {
    return function (fn) {
      if (typeof fn !== "function") return function () {};
      list.push(fn);
      return function () {
        var i = list.indexOf(fn);
        if (i >= 0) list.splice(i, 1);
      };
    };
  }
  function emit(list, arg) {
    var fns = list.slice();
    for (var i = 0; i < fns.length; i++) {
      try { fns[i](arg); } catch (err) { reportError(err); }
    }
  }
  function askReload(reason) {
    if (reloadAsked) return;
    reloadAsked = true;
    post({ type: "pfx-reload", rev: INIT.rev, reason: reason });
  }

  // A still: the pack runs on a clock of our own, which is moved on by
  // INIT.still ms as fast as the pack can draw and then left standing.
  var realTimeout = setTimeout;
  function holdClock() {
    var realNow = performance.now.bind(performance);
    var start = realNow(), now = start, date = Date.now();
    var jobs = [], frames = [], lastId = 0;
    function drop(list) {
      return function (id) {
        for (var i = list.length - 1; i >= 0; i--) if (list[i].id === id) list.splice(i, 1);
      };
    }
    function timer(repeats) {
      return function (fn, wait) {
        var ms = Math.max(repeats ? 10 : 0, Number(wait) || 0);
        jobs.push({ id: ++lastId, fn: fn, at: now + ms, every: repeats ? ms : 0, args: [].slice.call(arguments, 2) });
        return lastId;
      };
    }
    function call(fn, args) {
      if (typeof fn !== "function") return;
      try { fn.apply(window, args); } catch (err) { reportError(err); }
    }
    performance.now = function () { return now; };
    Date.now = function () { return Math.round(date + now - start); };
    window.setTimeout = timer(false);
    window.setInterval = timer(true);
    window.clearTimeout = window.clearInterval = drop(jobs);
    window.requestAnimationFrame = function (fn) { frames.push({ id: ++lastId, fn: fn }); return lastId; };
    window.cancelAnimationFrame = function (id) {
      for (var i = 0; i < frames.length; i++) if (frames[i].id === id) frames[i].fn = null;
    };
    function step() {
      now += 1000 / 30;
      var due = jobs.filter(function (j) { return j.at <= now; }).sort(function (a, b) { return a.at - b.at; });
      for (var i = 0; i < due.length; i++) {
        if (jobs.indexOf(due[i]) < 0) continue; // cleared by an earlier one
        if (due[i].every) due[i].at = now + due[i].every;
        else jobs.splice(jobs.indexOf(due[i]), 1);
        call(due[i].fn, due[i].args);
      }
      var batch = frames;
      frames = [];
      for (var k = 0; k < batch.length; k++) call(batch[k].fn, [now]);
    }
    return function advance(ms, done) {
      var end = now + ms;
      (function slice() {
        var began = realNow();
        while (now < end && realNow() - began < 10) step();
        if (now < end) realTimeout(slice, 0);
        else done();
      })();
    };
  }
  var advance = INIT.still ? holdClock() : null;
  function settle(ms) {
    advance(ms, function () {
      var list = document.getAnimations ? document.getAnimations() : [];
      for (var i = 0; i < list.length; i++) {
        try { list[i].pause(); list[i].currentTime = INIT.still; } catch (_) {}
      }
      post({ type: "pfx-still" });
    });
  }

  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }
  // Firefox starts a frame added while its tab is coming back into view before
  // the frame has any styles: every computed value reads as "". A pack started
  // then would find no theme colours and keep its own fallback ones.
  function styled() {
    var cs = window.getComputedStyle(document.documentElement);
    return !!(cs && cs.getPropertyValue("display"));
  }
  function whenStyled(fn) {
    var tries = 0;
    (function check() {
      // Give up after about 2s: a frame that is never shown never gets styles.
      if (styled() || tries++ >= 500) fn();
      else realTimeout(check, 4);
    })();
  }

  var ctx = {
    root: document.getElementById("root"),
    w: INIT.w,
    h: INIT.h,
    avoid: INIT.avoid,
    seed: INIT.seed,
    rng: rng,
    starPath: starPath,
    reducedMotion: prefersReducedMotion(),
    onCleanup: function (fn) { if (typeof fn === "function") cleanups.push(fn); },
    onResize: register(resizeHandlers),
    onTheme: register(themeHandlers),
    // Hover only: the frame never takes clicks. Last position, or null.
    pointer: null,
    onPointer: register(pointerHandlers),
  };
  window.ctx = ctx;

  window.addEventListener("message", function (e) {
    if (e.source !== window.parent) return;
    var d = e.data;
    if (!d || typeof d !== "object" || d.token !== INIT.token) return;
    if (d.type === "pfx-size") {
      var w = Number(d.w), h = Number(d.h);
      if (!(w > 0) || !(h > 0)) return;
      ctx.w = w;
      ctx.h = h;
      ctx.avoid = d.avoid || null;
      if (resizeHandlers.length) emit(resizeHandlers, { w: ctx.w, h: ctx.h, avoid: ctx.avoid });
      else if (INIT.script) askReload("size");
      if (advance) settle(70); // draws what the handler asked for
    } else if (d.type === "pfx-theme") {
      var el = document.getElementById("pfx-theme");
      if (el) el.textContent = ":root { " + String(d.css || "") + " }";
      if (themeHandlers.length) emit(themeHandlers, { vars: d.vars || {} });
      else if (INIT.script) askReload("theme");
      if (advance) settle(70);
    } else if (d.type === "pfx-tint") {
      // Painted over the pack's output, so the pack needs no handler or reload.
      var tint = document.getElementById("pfx-tint");
      if (tint) tint.innerHTML = String(d.markup || "");
    } else if (d.type === "pfx-pointer") {
      var px = Number(d.x), py = Number(d.y);
      if (!isFinite(px) || !isFinite(py)) return;
      ctx.pointer = { x: px, y: py, inside: !!d.inside };
      // Nothing to reload for: a pack without a handler just reads ctx.pointer.
      if (pointerHandlers.length) emit(pointerHandlers, { x: px, y: py, inside: !!d.inside });
    }
  });

  window.addEventListener("beforeunload", function () {
    for (var i = 0; i < cleanups.length; i++) {
      try { cleanups[i](); } catch (_) {}
    }
  });

  // After a GPU reset the browser hands canvases back empty, and packs draw most
  // of their picture only once: start over.
  document.addEventListener("contextrestored", function () { askReload("context"); }, true);

  var loaded = document.readyState !== "loading";
  var ran = true; // false while a pack script waits to start
  function ready() {
    if (!loaded || !ran) return;
    post({ type: "pfx-ready", rev: INIT.rev });
    if (advance) settle(INIT.still);
  }

  window.__pfxRun = function (fn) {
    window.__pfxRun = null;
    ran = false;
    whenStyled(function () {
      ctx.reducedMotion = prefersReducedMotion();
      try { fn.call(window, ctx, rng, starPath); } catch (err) { reportError(err); }
      ran = true;
      ready();
    });
  };

  if (loaded) ready();
  else document.addEventListener("DOMContentLoaded", function () { loaded = true; ready(); });
})();`;

// The pack script runs in its own function scope (so it may `return` early and
// declare names like `onResize` freely) and in its own <script> element (so a
// syntax error in it is reported instead of killing the runtime).
// `still` (ms) shows the pack stopped at that moment instead of playing.
export function buildSrcDoc({ html, css, js, w, h, avoid, seed, themeCss, tint, token, rev = 0, still = 0 }) {
  const safeCss = escapeCloseTag(css, "style");
  const safeJs = escapeCloseTag(js, "script");
  const init = {
    w,
    h,
    avoid: normalizeAvoid(avoid),
    seed: String(seed ?? ""),
    token,
    rev,
    script: packHasScript({ html, js }),
    ...(still ? { still } : {}),
  };
  // JSON in a non-executed <script>; escape "<" so no value can close the tag.
  const initJson = JSON.stringify(init).replace(/</g, "\\u003c");
  // The pack's code sits in its own block: it may declare its own rng or
  // starPath (const { rng } = ctx) without clashing with the parameters.
  const userScript = safeJs.trim()
    ? `<script>
window.__pfxRun && window.__pfxRun(function (ctx, rng, starPath) {
{
${safeJs}
}
});
</script>`
    : "";

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style id="pfx-theme">:root { ${escapeCloseTag(themeCss, "style")} }</style>
<style>
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0; padding: 0; width: 100%; height: 100%;
    overflow: hidden; background: transparent; pointer-events: none;
  }
  #root { position: relative; width: 100%; height: 100%; overflow: hidden; }
</style>
<style id="user-css">${safeCss}</style>
</head>
<body>
<div id="root">${html || ""}</div>
<div id="pfx-tint" style="position:absolute;width:0;height:0;overflow:hidden">${tint || ""}</div>
<script type="application/json" id="pfx-init">${initJson}</script>
<script>
${FRAME_RUNTIME}
</script>
${userScript}
</body>
</html>`;
}
