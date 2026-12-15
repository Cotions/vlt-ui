import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_THEME_ID, PHOSPHOR, PRESETS, contrast, isHex, palette, themeColors,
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
