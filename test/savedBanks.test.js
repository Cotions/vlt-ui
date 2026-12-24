import { test } from "node:test";
import assert from "node:assert/strict";
import { bankLabel, getLastBankUrl, getSavedBanks, removeBank, saveBank, setLastBankUrl } from "../src/lib/savedBanks.js";

function browser(initial = {}) {
  const store = new Map(Object.entries(initial));
  globalThis.localStorage = {
    getItem: k => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k),
  };
}

test("the one bank older versions remembered becomes the first saved bank", () => {
  browser({ "t:url": "https://a.example/m.json" });
  assert.deepEqual(getSavedBanks("t:url"), [{ url: "https://a.example/m.json", name: "" }]);
  saveBank("t:url", { url: "https://b.example/m.json", name: "B" });
  assert.deepEqual(getSavedBanks("t:url").map(b => b.url), ["https://a.example/m.json", "https://b.example/m.json"]);
});

test("saving again renames in place; a removed bank stays removed", () => {
  browser();
  saveBank("t:url", { url: "https://a.example/m.json", name: "" });
  assert.equal(saveBank("t:url", { url: "https://a.example/m.json", name: "A" }).length, 1);
  setLastBankUrl("t:url", "https://a.example/m.json");
  assert.deepEqual(removeBank("t:url", "https://a.example/m.json"), []);
  assert.deepEqual(getSavedBanks("t:url"), []);
  setLastBankUrl("t:url", "");
  assert.equal(getLastBankUrl("t:url"), "");
});

test("damaged storage reads as no banks", () => {
  browser({ "t:urls": "{oops" });
  assert.deepEqual(getSavedBanks("t:url"), []);
  browser({ "t:urls": '[null, {"url": 3}, {"url": "https://a.example/m.json"}]' });
  assert.equal(getSavedBanks("t:url").length, 1);
});

test("a bank without a name is labelled from its address", () => {
  assert.equal(bankLabel({ url: "https://raw.githubusercontent.com/Cotions/vlt-styles/main/manifest.json", name: "" }), "Cotions/vlt-styles");
  assert.equal(bankLabel({ url: "https://a.example/m.json", name: "" }), "a.example");
});
