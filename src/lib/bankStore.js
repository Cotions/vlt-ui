// A Style Bank kept on this computer. The bank's list (manifest.json) is asked
// for each time; a pack is downloaded again only when its `hash` in that list is
// one we do not have. Banks without hashes are not kept, only their list is.
import { packHash } from "./vltPack.js";

const DB = "vlt-style-banks";
const STORE = "banks";

// Up to this many missing packs are fetched one by one; more than that takes the
// bank's single file with every pack in it.
export const FEW_PACKS = 10;
const AT_ONCE = 4;

// Every pack of `manifest` we can have, as { [hash]: raw pack }, starting from
// the ones in `saved`. `fetchJson(url)` resolves to parsed JSON or throws. What
// fails to download is left out; it is tried again next time.
export async function collectPacks(manifest, saved, fetchJson) {
  const wanted = new Map(manifest.packs.filter(p => p.hash && p.url).map(p => [p.hash, p.url]));
  const packs = {};
  for (const hash of wanted.keys()) if (saved?.[hash]) packs[hash] = saved[hash];
  const missing = () => [...wanted.keys()].filter(hash => !packs[hash]);
  // Filed under what it really is, never under what was asked for: a server may
  // still be handing out the previous version for a few minutes.
  const keep = raw => {
    const hash = packHash(raw);
    if (wanted.has(hash)) packs[hash] = raw;
  };

  if (missing().length > FEW_PACKS && manifest.packsUrl) {
    try {
      const all = await fetchJson(manifest.packsUrl);
      if (Array.isArray(all?.packs)) all.packs.forEach(keep);
    } catch { /* cards still download their own pack when opened */ }
  }
  const rest = missing();
  if (rest.length <= FEW_PACKS) {
    const next = async () => {
      while (rest.length) {
        try { keep(await fetchJson(wanted.get(rest.shift()))); } catch { /* same */ }
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, next));
  }
  return { packs, complete: manifest.packs.every(p => p.pack || packs[p.hash]) };
}

// What changed between two manifests of a bank, as "2 new styles, 1 updated", or
// "" when nothing did. An update only shows when both list a hash for the pack.
export function bankNews(before, after) {
  const old = new Map(before.packs.map(p => [p.id, p]));
  const added = after.packs.filter(p => !old.has(p.id)).length;
  const updated = after.packs.filter(p => p.hash && old.get(p.id)?.hash && old.get(p.id).hash !== p.hash).length;
  const removed = before.packs.length + added - after.packs.length;
  return [
    added && `${added} new style${added === 1 ? "" : "s"}`,
    updated && `${updated} updated`,
    removed > 0 && `${removed} removed`,
  ].filter(Boolean).join(", ");
}

// --- IndexedDB: one record per bank URL, { manifest, packs } as downloaded ---

function withStore(mode, request) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(STORE, mode);
      const req = request(tx.objectStore(STORE));
      tx.oncomplete = () => { db.close(); resolve(req.result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}

// Storage can be blocked or full. The bank then just downloads as it is used.
export async function readBankCopy(url) {
  try { return (await withStore("readonly", s => s.get(url))) || null; } catch { return null; }
}

export async function writeBankCopy(url, copy) {
  try { await withStore("readwrite", s => s.put(copy, url)); return true; } catch { return false; }
}

export async function deleteBankCopy(url) {
  try { await withStore("readwrite", s => s.delete(url)); } catch { /* nothing kept */ }
}
