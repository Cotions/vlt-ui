import assert from "node:assert/strict";
import { test } from "node:test";
import { FEW_PACKS, bankNews, collectPacks } from "../src/lib/bankStore.js";
import { packHash, validateManifest } from "../src/lib/vltPack.js";

const BASE = "https://bank.test/manifest.json";
const raw = (i, v = 1) => ({ schema: "vlt-pack/v1", id: `p-${i}`, kind: "theme", name: `P ${i}`, payload: { base: "#112233", v } });

function bank(packs, extra = {}) {
  const res = validateManifest({
    schema: "vlt-bank/v1",
    packsUrl: "all-packs.json",
    packs: packs.map(p => ({ id: p.id, kind: p.kind, name: p.name, url: `packs/${p.id}.json`, hash: packHash(p) })),
    ...extra,
  }, BASE);
  assert.ok(res.ok, res.error);
  return res.manifest;
}

// Serves `packs`, counting what is asked for.
function server(packs, all = packs) {
  const asked = [];
  const fetchJson = async url => {
    asked.push(url.replace("https://bank.test/", ""));
    if (url.endsWith("all-packs.json")) {
      if (!all) throw new Error("HTTP 404");
      return { packs: all };
    }
    const hit = packs.find(p => url.endsWith(`/${p.id}.json`));
    if (!hit) throw new Error("HTTP 404");
    return hit;
  };
  return { asked, fetchJson };
}
const many = Array.from({ length: 30 }, (_, i) => raw(i));

test("packHash depends on content only", () => {
  assert.match(packHash(raw(1)), /^[0-9a-f]{14}$/);
  assert.equal(packHash(raw(1)), packHash(JSON.parse(JSON.stringify(raw(1), null, 2))));
  assert.notEqual(packHash(raw(1)), packHash(raw(1, 2)));
});

test("a first visit takes the whole bank in one download", async () => {
  const s = server(many);
  const res = await collectPacks(bank(many), null, s.fetchJson);
  assert.deepEqual(s.asked, ["all-packs.json"]);
  assert.equal(Object.keys(res.packs).length, 30);
  assert.ok(res.complete);
});

test("nothing new: nothing downloaded", async () => {
  const saved = Object.fromEntries(many.map(p => [packHash(p), p]));
  const s = server(many);
  const res = await collectPacks(bank(many), saved, s.fetchJson);
  assert.deepEqual(s.asked, []);
  assert.deepEqual(res.packs, saved);
});

test("only new and changed packs are downloaded, and removed ones are dropped", async () => {
  const saved = Object.fromEntries(many.map(p => [packHash(p), p]));
  const next = [raw(0, 2), ...many.slice(1, 29), raw(99)]; // 0 changed, 29 gone, 99 new
  const s = server(next);
  const res = await collectPacks(bank(next), saved, s.fetchJson);
  assert.deepEqual(s.asked.sort(), ["packs/p-0.json", "packs/p-99.json"]);
  assert.deepEqual(Object.keys(res.packs).sort(), next.map(packHash).sort());
  assert.ok(res.complete);
});

test("an outdated answer is not filed under the new hash", async () => {
  const s = server([raw(0, 1)]);
  const res = await collectPacks(bank([raw(0, 2)]), null, s.fetchJson);
  assert.deepEqual(res, { packs: {}, complete: false });
});

test("without the single file a big bank is not fetched card by card", async () => {
  assert.ok(many.length > FEW_PACKS);
  for (const [manifest, asked] of [[bank(many), ["all-packs.json"]], [bank(many, { packsUrl: undefined }), []]]) {
    const s = server(many, null);
    const res = await collectPacks(manifest, null, s.fetchJson);
    assert.deepEqual(s.asked, asked);
    assert.deepEqual(res, { packs: {}, complete: false });
  }
});

test("a bank without hashes asks for nothing up front", async () => {
  const manifest = bank(many);
  manifest.packs.forEach(p => { p.hash = ""; });
  const s = server(many);
  assert.deepEqual(await collectPacks(manifest, null, s.fetchJson), { packs: {}, complete: false });
  assert.deepEqual(s.asked, []);
});

test("bankNews counts new, updated and removed packs", () => {
  const before = bank([raw(1), raw(2), raw(3)]);
  assert.equal(bankNews(before, before), "");
  assert.equal(bankNews(before, bank([raw(1), raw(2), raw(3), raw(4)])), "1 new style");
  assert.equal(bankNews(before, bank([raw(1, 2), raw(2), raw(4), raw(5)])), "2 new styles, 1 updated, 1 removed");
  // A bank that only now starts listing hashes has not changed its styles.
  const plain = { packs: before.packs.map(p => ({ ...p, hash: undefined })) };
  assert.equal(bankNews(plain, before), "");
});
