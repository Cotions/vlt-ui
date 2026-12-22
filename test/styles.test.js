import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PHOSPHOR } from "../src/lib/theme.js";

const src = new URL("../src/", import.meta.url);
const read = path => readFileSync(new URL(path, src), "utf8");
const css = name => read(`styles/${name}.css`).replace(/\/\*[\s\S]*?\*\//g, "");

const tokens = css("tokens");
const controls = css("controls");
const all = tokens + controls + css("effects") + css("pack");
const components = readdirSync(new URL("components/", src)).map(f => read(`components/${f}`)).join("\n");

// Hooks with no rule of their own: they inherit, or exist for hosts to target.
const UNSTYLED = new Set(["pack-close", "pack-preview-box"]);

test("every class the components use has a rule in the shipped CSS", () => {
  const defined = new Set([...all.matchAll(/\.([a-zA-Z][\w-]*)/g)].map(m => m[1]));
  const used = new Set();
  const add = text => text.split(/\s+/).filter(Boolean).forEach(c => used.add(c));
  for (const [, value] of components.matchAll(/\w*[cC]lassName\s*=\s*"([^"]*)"/g)) add(value);
  // Template literals: the static words, not the ${...} parts.
  for (const [, value] of components.matchAll(/className=\{`((?:[^`$]|\$\{[^}]*\})*)`\}/g)) {
    add(value.replace(/\$\{[^}]*\}/g, " "));
  }
  assert.ok(used.has("pfx-studio") && used.has("pfx-option") && used.has("pack-bank-item"), "the scan finds classes");
  assert.deepEqual([...used].filter(c => !defined.has(c) && !UNSTYLED.has(c)).sort(), []);
});

test("every custom property used without a fallback has a default", () => {
  const defaults = new Set([...tokens.matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1]));
  const inline = new Set(["--orb-a", "--orb-b"]); // set by ThemeSwatchPreview
  const missing = [...all.matchAll(/var\((--[\w-]+)\s*\)/g)].map(m => m[1])
    .filter(name => !defaults.has(name) && !inline.has(name));
  assert.deepEqual([...new Set(missing)], []);
});

test("the default accent group matches the Phosphor theme", () => {
  for (const [name, value] of Object.entries(PHOSPHOR)) assert.ok(tokens.includes(`${name}: ${value};`), name);
});

// A host's own `.btn-primary` or `:root` must win over these, in any load order.
test("tokens and controls have zero specificity", () => {
  for (const [, selector] of (tokens + controls).matchAll(/([^{}]+)\{[^{}]*\}/g)) {
    let rest = selector;
    while (/:where\([^()]*\)/.test(rest) || /:not\([^()]*\)/.test(rest)) {
      rest = rest.replace(/:not\([^()]*\)/g, "").replace(/:where\([^()]*\)/g, "");
    }
    assert.equal(rest.replace(/[\s,]/g, ""), "", selector.trim());
  }
});
