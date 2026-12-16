import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {
  FRAME_RUNTIME, MSG, THEME_VARS, buildSrcDoc, diffFrameState, isFrameMessage,
  packHasScript, readThemeVars, sameAvoid, themeVarsToCss,
} from "../src/lib/effectFrame.js";
import { PHOSPHOR } from "../src/lib/theme.js";

const TOKEN = "pfx-:r1:";
// Values created inside the vm realm have foreign prototypes; compare plain copies.
const plain = v => JSON.parse(JSON.stringify(v));

test("THEME_VARS covers every var the theme engine sets", () => {
  for (const name of Object.keys(PHOSPHOR)) assert.ok(THEME_VARS.includes(name), name);
  assert.ok(THEME_VARS.includes("--accent-light"));
  assert.equal(new Set(THEME_VARS).size, THEME_VARS.length);
});

test("readThemeVars keeps set vars only and themeVarsToCss serialises them", () => {
  const style = { getPropertyValue: n => ({ "--glow": " #4ade80 ", "--glow-rgb": "74, 222, 128", "--nope": "x" })[n] || "" };
  const vars = readThemeVars(style);
  assert.deepEqual(vars, { "--glow": "#4ade80", "--glow-rgb": "74, 222, 128" });
  assert.equal(themeVarsToCss(vars), "--glow: #4ade80; --glow-rgb: 74, 222, 128;");
  assert.equal(themeVarsToCss({}), "");
});

test("sameAvoid compares by value", () => {
  assert.ok(sameAvoid(null, undefined));
  assert.ok(sameAvoid({ x1: 0, y1: 0, x2: 10, y2: 5 }, { x1: 0, y1: 0, x2: 10, y2: 5 }));
  assert.ok(!sameAvoid({ x1: 0, y1: 0, x2: 10, y2: 5 }, null));
  assert.ok(!sameAvoid({ x1: 0, y1: 0, x2: 10, y2: 5 }, { x1: 0, y1: 0, x2: 11, y2: 5 }));
});

test("packHasScript detects pack JS and inline scripts", () => {
  assert.equal(packHasScript({ js: "  \n" }), false);
  assert.equal(packHasScript({ html: "<div></div>", css: "a{}" }), false);
  assert.equal(packHasScript({ js: "ctx.root.textContent = 1" }), true);
  assert.equal(packHasScript({ html: "<SCRIPT>1</SCRIPT>" }), true);
});

test("diffFrameState only emits what changed", () => {
  const base = { w: 100, h: 50, avoid: { x1: 0, y1: 0, x2: 10, y2: 10 }, themeCss: "--glow: #fff;", themeVars: { "--glow": "#fff" } };
  assert.deepEqual(diffFrameState(null, base, TOKEN), []);
  assert.deepEqual(diffFrameState(base, { ...base, avoid: { ...base.avoid } }, TOKEN), []);
  assert.deepEqual(diffFrameState(base, { ...base, w: 120 }, TOKEN), [
    { type: MSG.SIZE, token: TOKEN, w: 120, h: 50, avoid: { x1: 0, y1: 0, x2: 10, y2: 10 } },
  ]);
  assert.deepEqual(diffFrameState(base, { ...base, themeCss: "--glow: #000;", themeVars: { "--glow": "#000" } }, TOKEN), [
    { type: MSG.THEME, token: TOKEN, css: "--glow: #000;", vars: { "--glow": "#000" } },
  ]);
  assert.equal(diffFrameState(base, { ...base, h: 60, themeCss: "" }, TOKEN).length, 2);
});

test("isFrameMessage checks the token", () => {
  assert.ok(isFrameMessage({ type: MSG.READY, token: TOKEN }, TOKEN));
  assert.ok(!isFrameMessage({ type: MSG.READY, token: "other" }, TOKEN));
  assert.ok(!isFrameMessage(null, TOKEN));
  assert.ok(!isFrameMessage("pfx-ready", TOKEN));
});

test("buildSrcDoc escapes closing tags and embeds init data", () => {
  const doc = buildSrcDoc({
    html: "<i></i>",
    css: "a{} </style><b>",
    js: "var s = '</script><img>';",
    w: 300, h: 120, avoid: { x1: 0, y1: 0, x2: 40, y2: 40, extra: 1 },
    seed: "</script>Nova", themeCss: "--glow: #fff;", token: TOKEN, rev: 3,
  });
  assert.equal((doc.match(/<\/style>/g) || []).length, 3); // theme, base, user css
  assert.ok(!doc.includes("'</script><img>'"));
  assert.ok(doc.includes("<\\/script><img>"));
  const init = JSON.parse(doc.match(/<script type="application\/json" id="pfx-init">(.*?)<\/script>/)[1]);
  assert.deepEqual(init, {
    w: 300, h: 120, avoid: { x1: 0, y1: 0, x2: 40, y2: 40 },
    seed: "</script>Nova", token: TOKEN, rev: 3, script: true,
  });
  assert.ok(doc.includes('<style id="pfx-theme">:root { --glow: #fff; }</style>'));
  assert.ok(!doc.includes("sandbox"));
});

test("buildSrcDoc omits the pack script element for CSS-only packs", () => {
  const doc = buildSrcDoc({ css: "a{}", w: 1, h: 1, themeCss: "", token: TOKEN });
  assert.ok(!doc.includes("__pfxRun(function"));
  assert.match(doc, /"script":false/);
});

// --- In-frame runtime, run against a tiny fake DOM --------------------------

function bootFrame(pack, { w = 300, h = 120, avoid = null, rev = 0 } = {}) {
  const doc = buildSrcDoc({ ...pack, w, h, avoid, seed: "Nova", themeCss: "--glow: #fff;", token: TOKEN, rev });
  const initJson = doc.match(/<script type="application\/json" id="pfx-init">(.*?)<\/script>/)[1];
  const userScript = (doc.match(/<script>\n(window\.__pfxRun[\s\S]*?)<\/script>/) || [])[1];

  const posted = [];
  const parent = { postMessage: msg => posted.push(JSON.parse(JSON.stringify(msg))) };
  const listeners = {};
  const docListeners = {};
  const els = {
    "pfx-init": { textContent: initJson },
    "pfx-theme": { textContent: ":root { --glow: #fff; }" },
    root: { textContent: "" },
  };
  const window = {
    parent,
    matchMedia: () => ({ matches: false }),
    addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
  };
  const document = {
    readyState: "loading",
    getElementById: id => els[id] || null,
    addEventListener: (type, fn) => { (docListeners[type] ||= []).push(fn); },
  };
  const context = vm.createContext({ window, document });
  const fire = (type, event) => (listeners[type] || []).forEach(fn => fn(event));
  // Mirror the browser: a SyntaxError in one <script> doesn't stop the others.
  const run = src => {
    try { vm.runInContext(src, context); } catch (err) { fire("error", { error: err, message: err.message }); }
  };
  run(FRAME_RUNTIME);
  if (userScript) run(userScript);
  document.readyState = "interactive";
  (docListeners.DOMContentLoaded || []).forEach(fn => fn());

  return {
    posted,
    window,
    els,
    send: (data, source = parent) => fire("message", { source, data }),
    unload: () => fire("beforeunload", {}),
    types: () => posted.map(m => m.type),
  };
}

test("runtime: pack JS gets ctx, may return early and declare onResize", () => {
  const f = bootFrame({
    js: "function onResize() {}\nwindow.seen = [ctx.w, ctx.h, ctx.seed, typeof rng(), typeof ctx.starPath(4)];\nif (true) return;\nwindow.after = 1;",
  });
  assert.deepEqual(plain(f.window.seen), [300, 120, "Nova", "function", "string"]);
  assert.equal(f.window.after, undefined);
  assert.deepEqual(f.posted, [{ type: MSG.READY, token: TOKEN, rev: 0 }]);
});

test("runtime: legacy JS pack asks for a reload once on resize and theme change", () => {
  const f = bootFrame({ js: "ctx.root.textContent = ctx.w;" }, { rev: 2 });
  f.send({ type: MSG.SIZE, token: TOKEN, w: 500, h: 200, avoid: null });
  f.send({ type: MSG.THEME, token: TOKEN, css: "--glow: #000;", vars: { "--glow": "#000" } });
  assert.equal(f.window.ctx.w, 500);
  assert.equal(f.els["pfx-theme"].textContent, ":root { --glow: #000; }");
  assert.deepEqual(f.posted.slice(1), [{ type: MSG.RELOAD, token: TOKEN, rev: 2, reason: "size" }]);
});

test("runtime: onResize handlers get live size updates without a reload", () => {
  const f = bootFrame({ js: "window.calls = []; ctx.onResize(function (s) { window.calls.push([s.w, s.h, s.avoid && s.avoid.x2, ctx.w]); });" });
  f.send({ type: MSG.SIZE, token: TOKEN, w: 640, h: 180, avoid: { x1: 0, y1: 0, x2: 90, y2: 60 } });
  assert.deepEqual(plain(f.window.calls), [[640, 180, 90, 640]]);
  assert.deepEqual(plain(f.window.ctx.avoid), { x1: 0, y1: 0, x2: 90, y2: 60 });
  assert.deepEqual(f.types(), [MSG.READY]);
});

test("runtime: unsubscribing the last onResize handler restores the reload fallback", () => {
  const f = bootFrame({ js: "window.off = ctx.onResize(function () {});" });
  f.window.off();
  f.send({ type: MSG.SIZE, token: TOKEN, w: 640, h: 180, avoid: null });
  assert.deepEqual(f.types(), [MSG.READY, MSG.RELOAD]);
});

test("runtime: theme swaps vars in place; onTheme packs and CSS-only packs don't reload", () => {
  const css = bootFrame({ css: ".x { color: var(--glow); }" });
  css.send({ type: MSG.THEME, token: TOKEN, css: "--glow: #123456;", vars: { "--glow": "#123456" } });
  assert.equal(css.els["pfx-theme"].textContent, ":root { --glow: #123456; }");
  css.send({ type: MSG.SIZE, token: TOKEN, w: 10, h: 10, avoid: null });
  assert.deepEqual(css.types(), [MSG.READY]);

  const js = bootFrame({ js: "ctx.onTheme(function (t) { window.glow = t.vars['--glow']; });" });
  js.send({ type: MSG.THEME, token: TOKEN, css: "--glow: #abcdef;", vars: { "--glow": "#abcdef" } });
  assert.equal(js.window.glow, "#abcdef");
  assert.deepEqual(js.types(), [MSG.READY]);
});

test("runtime: ignores messages with a wrong token, wrong source or bad size", () => {
  const f = bootFrame({ js: "window.n = 0; ctx.onResize(function () { window.n++; });" });
  f.send({ type: MSG.SIZE, token: "pfx-other", w: 1, h: 1 });
  f.send({ type: MSG.SIZE, token: TOKEN, w: 1, h: 1 }, { postMessage() {} });
  f.send({ type: MSG.SIZE, token: TOKEN, w: 0, h: 1 });
  assert.equal(f.window.n, 0);
  assert.equal(f.window.ctx.w, 300);
});

test("runtime: errors are reported, including syntax errors and handler throws", () => {
  const thrown = bootFrame({ js: "ctx.onResize(function () { throw new Error('boom'); }); throw new Error('start');" });
  thrown.send({ type: MSG.SIZE, token: TOKEN, w: 1, h: 1 });
  assert.deepEqual(thrown.posted.filter(m => m.type === MSG.ERROR).map(m => m.message), ["start", "boom"]);

  const syntax = bootFrame({ js: "let = = ;" });
  assert.deepEqual(syntax.types(), [MSG.ERROR, MSG.READY]);
});

test("runtime: onCleanup handlers run on unload", () => {
  const f = bootFrame({ js: "window.done = 0; ctx.onCleanup(function () { window.done++; }); ctx.onCleanup(function () { throw 1; });" });
  f.unload();
  assert.equal(f.window.done, 1);
});
