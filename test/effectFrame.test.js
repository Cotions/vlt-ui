import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {
  FRAME_RUNTIME, MSG, THEME_VARS, buildSrcDoc, diffFrameState, isFrameMessage,
  packHasScript, pointerMessage, readThemeVars, sameAvoid, themeVarsToCss, tintMarkup,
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

test("tintMarkup makes one filter per colour and refuses anything else", () => {
  const markup = tintMarkup("#FF3366");
  assert.match(markup, /<filter id="pfx-tint-ff3366"/);
  assert.match(markup, /html \{ filter: url\(#pfx-tint-ff3366\) !important; \}/);
  assert.notEqual(markup, tintMarkup("#33ff66"));
  for (const bad of [null, "", "red", '#ff3366"><script>']) assert.equal(tintMarkup(bad), "");
});

test("diffFrameState sends a tint change on its own, and its removal", () => {
  const base = { w: 100, h: 50, avoid: null, themeCss: "", themeVars: {} };
  const tint = tintMarkup("#ff3366");
  assert.deepEqual(diffFrameState(base, { ...base, tint: "" }, TOKEN), []);
  assert.deepEqual(diffFrameState(base, { ...base, tint }, TOKEN), [{ type: MSG.TINT, token: TOKEN, markup: tint }]);
  assert.deepEqual(diffFrameState({ ...base, tint }, base, TOKEN), [{ type: MSG.TINT, token: TOKEN, markup: "" }]);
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

function bootFrame(pack, { w = 300, h = 120, avoid = null, rev = 0, styled = true, still = 0 } = {}) {
  const doc = buildSrcDoc({ ...pack, w, h, avoid, seed: "Nova", themeCss: "--glow: #fff;", token: TOKEN, rev, still });
  const initJson = doc.match(/<script type="application\/json" id="pfx-init">(.*?)<\/script>/)[1];
  const userScript = (doc.match(/<script>\n(window\.__pfxRun[\s\S]*?)<\/script>/) || [])[1];

  const posted = [];
  const parent = { postMessage: msg => posted.push(JSON.parse(JSON.stringify(msg))) };
  const listeners = {};
  const docListeners = {};
  const els = {
    "pfx-init": { textContent: initJson },
    "pfx-theme": { textContent: ":root { --glow: #fff; }" },
    "pfx-tint": { innerHTML: "" },
    root: { textContent: "" },
  };
  const page = { styled };
  const timers = [];
  const window = {
    parent,
    matchMedia: () => ({ matches: false }),
    // Before a frame has styles, Firefox reads every computed value as "".
    getComputedStyle: () => ({ getPropertyValue: () => (page.styled ? "block" : "") }),
    addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
  };
  const document = {
    readyState: "loading",
    getElementById: id => els[id] || null,
    addEventListener: (type, fn) => { (docListeners[type] ||= []).push(fn); },
  };
  const context = vm.createContext({ window, document, performance: { now: () => 0 }, setTimeout: fn => timers.push(fn) });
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
    page,
    tick: () => timers.splice(0).forEach(fn => fn()),
    fireDocument: type => (docListeners[type] || []).forEach(fn => fn({})),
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

test("runtime: a tint is painted over any pack without a reload, and taken off again", () => {
  const f = bootFrame({ js: "ctx.root.textContent = 'x';" });
  f.send({ type: MSG.TINT, token: TOKEN, markup: "<svg></svg>" });
  assert.equal(f.els["pfx-tint"].innerHTML, "<svg></svg>");
  f.send({ type: MSG.TINT, token: TOKEN, markup: "" });
  assert.equal(f.els["pfx-tint"].innerHTML, "");
  assert.deepEqual(f.types(), [MSG.READY]);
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

// --- Pointer (hover) feed ---------------------------------------------------

const VIEW = { w: 1000, h: 800 };
const RECT = { left: 100, top: 50, right: 400, bottom: 170, width: 300, height: 120 };
const ptr = (x, y, inside) => ({ type: MSG.POINTER, token: TOKEN, x, y, inside });

test("pointerMessage: frame coordinates while inside, only on change", () => {
  assert.deepEqual(pointerMessage(null, RECT, { x: 130, y: 60 }, VIEW, TOKEN), ptr(30, 10, true));
  assert.equal(pointerMessage({ x: 30, y: 10, inside: true }, RECT, { x: 130, y: 60 }, VIEW, TOKEN), null);
  assert.deepEqual(pointerMessage({ x: 30, y: 10, inside: true }, RECT, { x: 131, y: 60 }, VIEW, TOKEN), ptr(31, 10, true));
});

test("pointerMessage: one inside:false on leaving, then silence outside", () => {
  const inside = { x: 30, y: 10, inside: true };
  assert.deepEqual(pointerMessage(inside, RECT, { x: 500, y: 60 }, VIEW, TOKEN), ptr(400, 10, false));
  assert.equal(pointerMessage({ x: 400, y: 10, inside: false }, RECT, { x: 520, y: 60 }, VIEW, TOKEN), null);
  assert.equal(pointerMessage(null, RECT, { x: 520, y: 60 }, VIEW, TOKEN), null);
  // The right and bottom edges are outside, like a pixel grid.
  assert.equal(pointerMessage(null, RECT, { x: 400, y: 60 }, VIEW, TOKEN), null);
});

test("pointerMessage: cursor gone or frame off-screen/hidden sends inside:false once", () => {
  const inside = { x: 30, y: 10, inside: true };
  assert.deepEqual(pointerMessage(inside, null, null, VIEW, TOKEN), ptr(30, 10, false));
  assert.equal(pointerMessage(null, null, null, VIEW, TOKEN), null);
  const below = { ...RECT, top: 900, bottom: 1020 };
  assert.deepEqual(pointerMessage(inside, below, { x: 130, y: 950 }, VIEW, TOKEN), ptr(30, 10, false));
  assert.equal(pointerMessage(null, below, { x: 130, y: 950 }, VIEW, TOKEN), null);
  const hidden = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
  assert.equal(pointerMessage(null, hidden, { x: 0, y: 0 }, VIEW, TOKEN), null);
});

test("runtime: exposes ctx.onPointer and ctx.pointer (null until the first event)", () => {
  const f = bootFrame({ js: "window.kinds = [typeof ctx.onPointer, ctx.pointer, typeof ctx.onPointer(function () {})];" });
  assert.deepEqual(plain(f.window.kinds), ["function", null, "function"]);
});

test("runtime: pfx-pointer reaches onPointer handlers and ctx.pointer, without a reload", () => {
  const f = bootFrame({ js: "window.calls = []; window.off = ctx.onPointer(function (p) { window.calls.push([p.x, p.y, p.inside]); });" });
  f.send(ptr(12.5, 40, true));
  f.send(ptr(400, 40, false));
  assert.deepEqual(plain(f.window.calls), [[12.5, 40, true], [400, 40, false]]);
  assert.deepEqual(plain(f.window.ctx.pointer), { x: 400, y: 40, inside: false });
  f.window.off();
  f.send(ptr(1, 2, true));
  assert.equal(f.window.calls.length, 2);
  assert.deepEqual(plain(f.window.ctx.pointer), { x: 1, y: 2, inside: true });
  assert.deepEqual(f.types(), [MSG.READY]);

  // A script pack with no handler: ctx.pointer updates, no reload asked.
  const bare = bootFrame({ js: "ctx.root.textContent = 'x';" });
  bare.send(ptr(5, 6, true));
  assert.deepEqual(plain(bare.window.ctx.pointer), { x: 5, y: 6, inside: true });
  assert.deepEqual(bare.types(), [MSG.READY]);
});

test("runtime: pfx-pointer with a wrong token, wrong source or bad coordinates is ignored", () => {
  const f = bootFrame({ js: "window.n = 0; ctx.onPointer(function () { window.n++; });" });
  f.send({ ...ptr(1, 1, true), token: "pfx-other" });
  f.send(ptr(1, 1, true), { postMessage() {} });
  f.send(ptr("nope", 1, true));
  assert.equal(f.window.n, 0);
  assert.equal(f.window.ctx.pointer, null);
});

test("runtime: a frame without styles yet holds the pack, and pfx-ready, until it has them", () => {
  const f = bootFrame({ js: "window.runs = (window.runs || 0) + 1;" }, { styled: false });
  f.tick();
  assert.equal(f.window.runs, undefined);
  assert.deepEqual(f.types(), []);
  f.page.styled = true;
  f.tick();
  f.tick();
  assert.equal(f.window.runs, 1);
  assert.deepEqual(f.types(), ["pfx-ready"]);
});

test("runtime: a frame that never gets styles still runs its pack in the end", () => {
  const f = bootFrame({ js: "window.ran = true;" }, { styled: false });
  for (let i = 0; i < 600; i++) f.tick();
  assert.equal(f.window.ran, true);
  assert.deepEqual(f.types(), ["pfx-ready"]);
});

test("runtime: a canvas emptied by a GPU reset asks for one reload", () => {
  const f = bootFrame({ js: "ctx.onResize(function () {});" });
  f.fireDocument("contextrestored");
  f.fireDocument("contextrestored");
  assert.deepEqual(f.types(), ["pfx-ready", "pfx-reload"]);
});

test("runtime: a still runs the pack up to its moment at once, then stops", () => {
  const js = `
    window.ticks = 0; window.beats = 0; window.once = 0; window.dropped = 0;
    (function draw(t) { window.last = t; window.ticks++; window.requestAnimationFrame(draw); })(0);
    var beat = window.setInterval(function () { if (++window.beats === 3) window.clearInterval(beat); }, 100);
    window.setTimeout(function (n) { window.once += n; }, 500, 7);
    window.clearTimeout(window.setTimeout(function () { window.dropped = 1; }, 10));
    window.cancelAnimationFrame(window.requestAnimationFrame(function () { window.dropped = 2; }));
    ctx.onTheme(function () { window.themed = window.ticks; });`;
  const f = bootFrame({ js }, { still: 3000 });
  assert.deepEqual(f.types(), [MSG.READY, MSG.STILL]);
  assert.ok(f.window.last >= 2999 && f.window.last < 3040, String(f.window.last));
  assert.ok(f.window.ticks > 80 && f.window.ticks < 100, String(f.window.ticks));
  assert.deepEqual([f.window.beats, f.window.once, f.window.dropped], [3, 7, 0]);

  // Standing still, but a new theme is drawn.
  f.send({ type: MSG.THEME, token: TOKEN, css: "--glow: #000;", vars: {} });
  assert.ok(f.window.ticks > f.window.themed);
  assert.deepEqual(f.types(), [MSG.READY, MSG.STILL, MSG.STILL]);
});

test("runtime: a still reports a pack that throws while it is moved on, and finishes", () => {
  const f = bootFrame({ js: "window.requestAnimationFrame(function () { throw new Error('boom'); });" }, { still: 300 });
  assert.deepEqual(f.types(), [MSG.READY, MSG.ERROR, MSG.STILL]);
});
