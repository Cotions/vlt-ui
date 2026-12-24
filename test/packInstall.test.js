import { test } from "node:test";
import assert from "node:assert/strict";
import { installPack } from "../src/lib/packInstall.js";
import {
  MAX_CUSTOM, configureProfileEffects, refreshProfileEffects, saveCustomEffect, setArtistEffect, setFallbackEffect,
} from "../src/lib/profileEffects.js";
import { configureThemeStorage, getActiveId, getCustomThemes } from "../src/lib/theme.js";
import { validatePack } from "../src/lib/vltPack.js";

function browser(name) {
  const store = new Map();
  globalThis.localStorage = {
    getItem: k => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
  };
  configureThemeStorage({ activeKey: `${name}:theme`, customKey: `${name}:themes` });
  configureProfileEffects({ storageKey: `${name}:fx`, api: null });
}

const bundle = validatePack({
  schema: "vlt-pack/v1", id: "loom", kind: "bundle", name: "Loom",
  payload: {
    theme: { id: "loom-theme", name: "Loom", base: "#aa3322" },
    background: { id: "loom-bg", name: "Loom sky", css: "a{}" },
    profileEffect: { id: "loom-fx", name: "Loom", css: "b{}" },
  },
}).pack;

test("installing adds every part and puts none of them to use", async () => {
  browser("i1");
  setFallbackEffect("aurora");
  setArtistEffect("ada", "stardust");
  const before = await refreshProfileEffects();
  const saved = await installPack(bundle);
  const after = await refreshProfileEffects();

  assert.deepEqual([saved.theme.id, saved.background.id, saved.profileEffect.id], ["loom-theme", "loom-bg", "loom-fx"]);
  assert.deepEqual(getCustomThemes().map(t => t.id), ["loom-theme"]);
  assert.deepEqual(after.custom.map(e => e.id), ["loom-fx"]);
  assert.deepEqual(after.custom_backgrounds.map(e => e.id), ["loom-bg"]);
  assert.equal(getActiveId(), "phosphor");
  for (const key of ["enabled", "fallback", "background", "artists", "colors"]) assert.deepEqual(after[key], before[key], key);
});

test("a second install makes a copy or updates in place, as asked", async () => {
  browser("i2");
  await installPack(bundle);
  const copy = await installPack(bundle, { collisionMode: "copy" });
  assert.notEqual(copy.profileEffect.id, "loom-fx");
  assert.equal((await refreshProfileEffects()).custom.length, 2);
  await installPack(bundle, { collisionMode: "overwrite" });
  assert.equal((await refreshProfileEffects()).custom.length, 2);
  assert.equal(getCustomThemes().length, 2);
});

test("a full list refuses the pack and leaves nothing half installed", async () => {
  browser("i3");
  for (let i = 0; i < MAX_CUSTOM; i++) await saveCustomEffect({ id: `fx-${i}`, name: "x" });
  await assert.rejects(installPack(bundle), /100 saved profile effects/);
  assert.deepEqual(getCustomThemes(), []);
  assert.deepEqual((await refreshProfileEffects()).custom_backgrounds, []);
});
