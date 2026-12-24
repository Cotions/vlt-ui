// Style Banks the user has loaded, kept per browser: [{ url, name }] in the
// order they were first loaded. The bank shown last is remembered separately,
// under the same key older versions kept their only bank in.
const MAX_BANKS = 30;

const listKey = storageKey => `${storageKey}s`;

function store(storageKey, list) {
  try { localStorage.setItem(listKey(storageKey), JSON.stringify(list)); } catch { /* storage blocked */ }
  return list;
}

export function getLastBankUrl(storageKey) {
  try { return (localStorage.getItem(storageKey) || "").trim(); } catch { return ""; }
}

export function setLastBankUrl(storageKey, url) {
  try {
    if (url) localStorage.setItem(storageKey, url);
    else localStorage.removeItem(storageKey);
  } catch { /* storage blocked */ }
}

export function getSavedBanks(storageKey) {
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(listKey(storageKey))); } catch { /* unreadable: start over */ }
  const seen = new Set();
  const list = (Array.isArray(raw) ? raw : [])
    .filter(b => typeof b?.url === "string" && b.url && !seen.has(b.url) && seen.add(b.url))
    .map(b => ({ url: b.url, name: typeof b.name === "string" ? b.name : "" }));
  if (list.length || raw) return list;
  // From before there was a list: the one bank that was remembered.
  const last = getLastBankUrl(storageKey);
  return last ? [{ url: last, name: "" }] : [];
}

export function saveBank(storageKey, { url, name }) {
  const list = getSavedBanks(storageKey);
  const next = list.some(b => b.url === url)
    ? list.map(b => (b.url === url ? { url, name } : b))
    : [...list, { url, name }].slice(-MAX_BANKS);
  return store(storageKey, next);
}

export function removeBank(storageKey, url) {
  return store(storageKey, getSavedBanks(storageKey).filter(b => b.url !== url));
}

export function bankLabel({ url, name }) {
  if (name) return name;
  try {
    const u = new URL(url);
    const parts = u.pathname.split("/").filter(Boolean);
    return parts.length > 1 ? parts.slice(0, 2).join("/") : u.host;
  } catch {
    return url;
  }
}
