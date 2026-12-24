import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_THEME_ID, PHOSPHOR, PRESETS, applyTheme, contrast, creatorColorVars, isHex, palette, themeColors, tintTables,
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

test("tintTables run from black through the colour itself to white", () => {
  for (const color of ["#a33b20", "#000000", "#ffffff", "#fbbf24"]) {
    const tables = tintTables(color);
    for (const t of tables) {
      assert.ok(t.every((v, i) => v >= 0 && v <= 1 && (i === 0 || v >= t[i - 1])), color);
      assert.equal(t[0], 0);
      assert.equal(t.at(-1), 1);
    }
  }
  const [r, g, b] = tintTables("#a33b20").map(t => t[6]);
  assert.ok(r > g && g > b, "mid tones take the colour's hue");
});

test("creatorColorVars covers the whole accent group", () => {
  assert.deepEqual(Object.keys(creatorColorVars("#a33b20")).sort(), Object.keys(PHOSPHOR).sort());
  assert.equal(creatorColorVars("red"), null);
});
