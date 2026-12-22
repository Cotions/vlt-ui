import { test } from "node:test";
import assert from "node:assert/strict";
import {
  configureProfileEffects, createHttpEffectsApi, deleteCustomEffect, getAgentPath, getEffectById,
  refreshProfileEffects, saveCustomBackground, saveCustomEffect, setActiveBackground, setArtistEffect,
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
