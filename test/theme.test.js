import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_THEME_ID, PHOSPHOR, PRESETS, applyTheme, contrast, isHex, palette, themeColors,
} from "../src/lib/theme.js";

test("all preset themes derive accessible button contrast", () => {
  for (const preset of PRESETS) {
    const c = themeColors(preset);
    assert.ok(isHex(c["--accent"]));
    assert.ok(isHex(c["--on-accent"]));
    assert.ok(contrast(c["--accent"], c["--on-accent"]) >= 4.5, `${preset.id} button contrast`);
  }
});

test("phosphor uses exact PHOSPHOR palette", () => {
  const phosphor = PRESETS.find(p => p.id === DEFAULT_THEME_ID);
  assert.deepEqual(themeColors(phosphor), PHOSPHOR);
});

test("custom pinned colours are respected by palette()", () => {
  const p = palette({ id: "custom", name: "Custom", base: "#f472b6", glow: "#22d3ee" });
  assert.equal(p["--glow"], "#22d3ee");
});

test("a theme switched in another tab is applied in this one", t => {
  const store = {};
  const vars = {};
  const listeners = [];
  globalThis.localStorage = { getItem: k => store[k] ?? null };
  globalThis.window = { addEventListener: (type, fn) => { if (type === "storage") listeners.push(fn); } };
  globalThis.document = { documentElement: { style: {
    setProperty: (k, v) => { vars[k] = v; },
    removeProperty: k => { delete vars[k]; },
  } } };
  t.after(() => { delete globalThis.localStorage; delete globalThis.window; delete globalThis.document; });

  const ember = PRESETS.find(p => p.id === "ember");
  applyTheme(PRESETS[0]);
  applyTheme(PRESETS[0]);
  assert.equal(listeners.length, 1);
  store["vlt:theme"] = "ember";
  listeners[0]({ key: "something-else" });
  assert.deepEqual(vars, {});
  listeners[0]({ key: "vlt:theme" });
  assert.equal(vars["--accent"], palette(ember)["--accent"]);
});
