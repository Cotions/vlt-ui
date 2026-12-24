import { test } from "node:test";
import assert from "node:assert/strict";
import {
  configureProfileEffects, createHttpEffectsApi, deleteCustomEffect, getAgentPath, getEffectById,
  creatorCardStyle, followsAppColor, refreshProfileEffects, resolveCreatorColor, saveCustomBackground, saveCustomEffect,
  setActiveBackground, setArtistEffect, setCreatorColor, setEffectsEnabled,
} from "../src/lib/profileEffects.js";

function browser() {
  const store = new Map();
  const calls = [];
  globalThis.localStorage = {
    getItem: k => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
  };
  globalThis.fetch = async (url, init = {}) => {
    calls.push(`${init.method || "GET"} ${url}`);
    return { ok: true, json: async () => ({}) };
  };
  return { calls, saved: key => JSON.parse(store.get(key)) };
}

test("without a transport everything stays in localStorage", async () => {
  const { calls, saved } = browser();
  configureProfileEffects({ storageKey: "t:local", api: null });
  const effect = await saveCustomEffect({ name: "Mine", css: "a{}" });
  setArtistEffect("ada", effect.id);
  const bg = await saveCustomBackground({ name: "Sky" });
  setActiveBackground(bg.id);
  const prefs = await refreshProfileEffects();
  await new Promise(resolve => setTimeout(resolve));

  assert.deepEqual(calls, []);
  assert.equal(getAgentPath(), null);
  assert.equal(getEffectById(effect.id).name, "Mine");
  assert.equal(prefs.artists.ada, effect.id);
  assert.equal(saved("t:local").background, bg.id);

  await deleteCustomEffect(effect.id);
  assert.equal(getEffectById(effect.id), null);
  assert.deepEqual(saved("t:local").artists, {});
});

test("the HTTP transport syncs and names the agent path", async () => {
  const { calls } = browser();
  configureProfileEffects({ storageKey: "t:http", api: createHttpEffectsApi({ baseUrl: "/fx" }) });
  await refreshProfileEffects();
  setArtistEffect("ada", "none");
  await new Promise(resolve => setTimeout(resolve));
  assert.deepEqual(calls, ["GET /fx", "PUT /fx"]);
  assert.equal(getAgentPath(), "/fx/agent");
});

test("a creator's colour is theirs alone, and null follows the app theme again", async () => {
  const { saved } = browser();
  configureProfileEffects({ storageKey: "t:color", api: null });
  setArtistEffect("ada", "aurora");
  setCreatorColor("ada", "#FF8800");
  let prefs = await refreshProfileEffects();
  assert.deepEqual(resolveCreatorColor(prefs, "ada"), { color: "#ff8800", whole: true });
  assert.equal(resolveCreatorColor(prefs, "bob"), null);
  assert.equal(creatorCardStyle(prefs, "bob"), undefined);
  assert.ok(creatorCardStyle(prefs, "ada")["--accent"]);
  assert.equal(prefs.artists.ada, "aurora");

  setCreatorColor("ada", "#ff8800", { whole: false });
  setCreatorColor("ada", "#00ff88");
  assert.deepEqual(saved("t:color").colors.ada, { color: "#00ff88", whole: false });

  setEffectsEnabled(false);
  assert.equal(resolveCreatorColor(await refreshProfileEffects(), "ada"), null);
  setEffectsEnabled(true);
  setCreatorColor("ada", null);
  prefs = await refreshProfileEffects();
  assert.deepEqual(prefs.colors, {});
});

test("prefs saved before colours existed, or with bad ones, still load", async () => {
  browser();
  localStorage.setItem("t:old", JSON.stringify({ artists: { ada: "aurora" }, colors: { ada: "red", bob: { color: "#zz" } } }));
  configureProfileEffects({ storageKey: "t:old", api: null });
  const prefs = await refreshProfileEffects();
  assert.equal(prefs.artists.ada, "aurora");
  assert.deepEqual(prefs.colors, {});
});

test("dragging in a colour picker saves once, and a refresh meanwhile keeps the pick", async () => {
  browser();
  const patches = [];
  let server = { colors: { ada: { color: "#111111", whole: true } } };
  configureProfileEffects({
    storageKey: "t:drag",
    api: {
      get: async () => server,
      patch: async p => { patches.push(p); server = { colors: { ada: { color: p.color, whole: p.color_whole } } }; return { state: server }; },
    },
  });
  for (const c of ["#222222", "#333333", "#444444"]) setCreatorColor("ada", c);
  assert.equal((await refreshProfileEffects()).colors.ada.color, "#444444");
  await new Promise(resolve => setTimeout(resolve, 320));
  assert.deepEqual(patches, [{ artist: "ada", color: "#444444", color_whole: true }]);
  assert.equal((await refreshProfileEffects()).colors.ada.color, "#444444");
});

test("followsAppColor tells fixed-colour effects apart", () => {
  assert.equal(followsAppColor({ css: "a { color: var(--glow) }" }), true);
  assert.equal(followsAppColor({ js: 'v["--accent-rgb"]' }), true);
  assert.equal(followsAppColor({ css: "a { color: #123456 }" }), false);
});
