// Portable pack format ("vlt-pack/v1") and style-bank manifest ("vlt-bank/v1")
// for sharing profile effects, app backgrounds, colour themes, and bundles across
// Vlt apps (FeedVlt, VidVlt, etc.). Pure JS with no React dependency.
import { PRESETS, ROLES, isHex } from "./theme.js";

export const PACK_SCHEMA = "vlt-pack/v1";
export const BANK_SCHEMA = "vlt-bank/v1";
export const PACK_KINDS = ["profile-effect", "background", "theme", "bundle"];

export const MAX_CODE_LEN = 200_000;
export const MAX_NAME_LEN = 40;
export const MAX_THEME_NAME_LEN = 32;
export const MAX_HINT_LEN = 120;
export const MAX_VARIANTS = 12;
export const MAX_VARIANT_NAME_LEN = 20;
export const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

const PRESET_IDS = new Set(PRESETS.map(p => p.id));
const ROLE_KEYS = ROLES.map(r => r.key);

const isValidId = v => typeof v === "string" && ID_RE.test(v);

export function slugifyId(text, fallback = "pack") {
  const s = String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "")
    .slice(0, 64);
  return isValidId(s) ? s : fallback;
}

export function resolveUniqueId(baseId, existingIds) {
  const taken = existingIds instanceof Set ? existingIds : new Set(existingIds || []);
  const clean = isValidId(baseId) ? baseId : slugifyId(baseId);
  if (!taken.has(clean)) return clean;
  for (let n = 2; n < 10_000; n += 1) {
    const suffix = `-${n}`;
    const candidate = `${clean.slice(0, 64 - suffix.length)}${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${clean.slice(0, 50)}-${Date.now().toString(36)}`;
}

function cleanStr(val, maxLen) {
  if (typeof val !== "string") return "";
  return val.trim().slice(0, maxLen);
}

function cleanTags(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const tag = item.trim().toLowerCase().slice(0, 24);
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
    if (out.length >= 10) break;
  }
  return out;
}

function validateCodePayload(payload, label) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, error: `${label} payload must be an object.` };
  }
  const out = {};
  for (const field of ["html", "css", "js"]) {
    const val = payload[field];
    if (val == null) {
      out[field] = "";
    } else if (typeof val !== "string") {
      return { ok: false, error: `${label} ${field} must be a string.` };
    } else if (val.length > MAX_CODE_LEN) {
      return { ok: false, error: `${label} ${field} exceeds ${MAX_CODE_LEN.toLocaleString()} characters.` };
    } else {
      out[field] = val;
    }
  }
  if (!out.html.trim() && !out.css.trim() && !out.js.trim()) {
    return { ok: false, error: `${label} must include at least one of html, css, or js.` };
  }
  return { ok: true, value: out };
}

function validateThemePayload(payload, label) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, error: `${label} payload must be an object.` };
  }
  if (!isHex(payload.base)) {
    return { ok: false, error: `${label} base colour must be a 6-digit hex colour (e.g. #4ade80).` };
  }
  const out = { base: payload.base.toLowerCase() };
  for (const key of ROLE_KEYS) {
    if (payload[key] == null || payload[key] === "") continue;
    if (!isHex(payload[key])) {
      return { ok: false, error: `${label} "${key}" colour must be a 6-digit hex colour.` };
    }
    out[key] = payload[key].toLowerCase();
  }
  return { ok: true, value: out };
}

function validateBundleEffectItem(raw, label) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: `Bundle ${label} must be an object.` };
  }
  const id = cleanStr(raw.id, 64);
  if (!ID_RE.test(id)) {
    return { ok: false, error: `Bundle ${label} has an invalid id "${raw.id ?? ""}".` };
  }
  const name = cleanStr(raw.name, MAX_NAME_LEN);
  if (!name) {
    return { ok: false, error: `Bundle ${label} is missing a name.` };
  }
  const code = validateCodePayload(raw, `Bundle ${label}`);
  if (!code.ok) return code;
  return {
    ok: true,
    value: {
      id,
      name,
      hint: cleanStr(raw.hint, MAX_HINT_LEN),
      ...code.value,
    },
  };
}

function validateBundleThemeItem(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Bundle theme must be an object." };
  }
  const id = cleanStr(raw.id, 64);
  if (!ID_RE.test(id)) {
    return { ok: false, error: `Bundle theme has an invalid id "${raw.id ?? ""}".` };
  }
  const name = cleanStr(raw.name, MAX_THEME_NAME_LEN);
  if (!name) {
    return { ok: false, error: "Bundle theme is missing a name." };
  }
  const colors = validateThemePayload(raw, "Bundle theme");
  if (!colors.ok) return colors;
  return {
    ok: true,
    value: {
      id,
      name,
      ...colors.value,
    },
  };
}

// --- Variants: several looks of one style (day, night, rain, ...) in one pack ---
//
// `variants` is [{ id, name, hint?, payload? }]. The first one is the pack exactly
// as it is, so an app that knows nothing about variants still shows that look. Each
// other one lists in `payload` only what differs, field by field within each part
// (null removes a field).

const BUNDLE_PARTS = ["theme", "background", "profileEffect"];

// "Quiet Bay" + "Night" as "Quiet Bay · Night", shortening the first part to fit.
function variantName(name, variant, maxLen) {
  const suffix = ` · ${variant.name}`;
  return `${name.slice(0, maxLen - suffix.length).trimEnd()}${suffix}`;
}

function variantId(id, variant) {
  return `${id.slice(0, 63 - variant.id.length)}-${variant.id}`;
}

// The look's code learns which one it is from a constant at its top. The first
// look has none, so packs read it as: typeof VARIANT === "string" ? VARIANT : "day".
function variantPart(base, changes, variant) {
  const out = Object.fromEntries(Object.entries({ ...base, ...changes }).filter(([, v]) => v != null));
  if (typeof out.js === "string" && out.js.trim()) out.js = `const VARIANT = ${JSON.stringify(variant.id)};\n${out.js}`;
  return out;
}

// One look of a pack, as a pack of its own with nothing left to choose. Its parts
// get their own ids and names, so several looks can be installed side by side.
// An unknown or missing `id` gives the first look.
export function packVariant(pack, id) {
  const at = pack.variants ? pack.variants.findIndex(v => v.id === id) : -1;
  if (at < 1) return pack;
  const variant = pack.variants[at];
  const changes = variant.payload || {};
  const payload = {};
  if (pack.kind === "bundle") {
    for (const part of BUNDLE_PARTS) {
      const base = pack.payload[part];
      if (!base && !changes[part]) continue;
      const own = { id: `${pack.id}-${part}`.slice(0, 64), name: pack.name, ...base };
      payload[part] = {
        ...variantPart(own, changes[part], variant),
        id: variantId(own.id, variant),
        // A look may name its own theme or scene; otherwise the look's name is added.
        name: changes[part]?.name || variantName(own.name, variant, part === "theme" ? MAX_THEME_NAME_LEN : MAX_NAME_LEN),
      };
    }
  } else {
    Object.assign(payload, variantPart(pack.payload, changes, variant));
  }
  const look = {
    ...pack,
    id: variantId(pack.id, variant),
    name: variantName(pack.name, variant, pack.kind === "theme" ? MAX_THEME_NAME_LEN : MAX_NAME_LEN),
    hint: variant.hint || pack.hint,
    payload,
  };
  delete look.variants;
  return look;
}

function validateVariants(raw, pack) {
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > MAX_VARIANTS) {
    return { ok: false, error: `Variants must be a list of 2 to ${MAX_VARIANTS} looks.` };
  }
  const seen = new Set();
  const variants = [];
  for (const [i, item] of raw.entries()) {
    const id = cleanStr(item?.id, 64);
    if (!/^[a-z0-9][a-z0-9-]{0,19}$/.test(id) || seen.has(id)) {
      return { ok: false, error: `Variant ${i + 1} has an invalid or repeated id "${item?.id ?? ""}".` };
    }
    seen.add(id);
    const name = cleanStr(item.name, MAX_VARIANT_NAME_LEN);
    if (!name) return { ok: false, error: `Variant "${id}" is missing a name.` };
    const variant = { id, name, hint: cleanStr(item.hint, MAX_HINT_LEN) };
    if (i === 0) {
      if (item.payload != null) {
        return { ok: false, error: `Variant "${id}" is the first, so it is the pack itself and cannot have a payload.` };
      }
    } else {
      const changes = item.payload ?? {};
      const parts = pack.kind === "bundle" ? Object.values(changes) : [changes];
      if ([changes, ...parts].some(c => !c || typeof c !== "object" || Array.isArray(c))) {
        return { ok: false, error: `Variant "${id}" payload must be an object.` };
      }
      variant.payload = changes;
    }
    variants.push(variant);
  }
  // Each look has to be a sound pack by itself.
  for (const variant of variants.slice(1)) {
    const res = validatePack(packVariant({ ...pack, variants }, variant.id));
    if (!res.ok) return { ok: false, error: `Variant "${variant.id}": ${res.error}` };
  }
  return { ok: true, value: variants };
}

export function validatePack(raw) {
  const res = validateLook(raw);
  if (!res.ok || raw.variants == null) return res;
  const variants = validateVariants(raw.variants, res.pack);
  if (!variants.ok) return variants;
  return { ok: true, pack: { ...res.pack, variants: variants.value } };
}

function validateLook(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Pack must be a JSON object." };
  }
  if (raw.schema !== PACK_SCHEMA) {
    return { ok: false, error: `Unsupported pack schema "${raw.schema ?? ""}" (expected "${PACK_SCHEMA}").` };
  }
  if (!PACK_KINDS.includes(raw.kind)) {
    return { ok: false, error: `Unsupported pack kind "${raw.kind ?? ""}".` };
  }
  const id = cleanStr(raw.id, 64);
  if (!ID_RE.test(id)) {
    return { ok: false, error: `Invalid pack id "${raw.id ?? ""}". Use letters, numbers, "-" or "_".` };
  }
  const maxName = raw.kind === "theme" ? MAX_THEME_NAME_LEN : MAX_NAME_LEN;
  const name = cleanStr(raw.name, maxName);
  if (!name) {
    return { ok: false, error: "Pack is missing a name." };
  }

  const base = {
    schema: PACK_SCHEMA,
    id,
    kind: raw.kind,
    name,
    hint: cleanStr(raw.hint, MAX_HINT_LEN),
    author: cleanStr(raw.author, 64),
    version: cleanStr(raw.version, 32),
    tags: cleanTags(raw.tags),
  };

  if (raw.kind === "profile-effect" || raw.kind === "background") {
    const code = validateCodePayload(raw.payload, raw.kind);
    if (!code.ok) return code;
    return { ok: true, pack: { ...base, payload: code.value } };
  }

  if (raw.kind === "theme") {
    const colors = validateThemePayload(raw.payload, "Theme");
    if (!colors.ok) return colors;
    return { ok: true, pack: { ...base, payload: colors.value } };
  }

  // bundle
  const p = raw.payload;
  if (!p || typeof p !== "object" || Array.isArray(p)) {
    return { ok: false, error: "Bundle payload must be an object." };
  }
  const bundlePayload = {};
  if (p.theme != null) {
    const t = validateBundleThemeItem(p.theme);
    if (!t.ok) return t;
    bundlePayload.theme = t.value;
  }
  if (p.background != null) {
    const b = validateBundleEffectItem(p.background, "background");
    if (!b.ok) return b;
    bundlePayload.background = b.value;
  }
  if (p.profileEffect != null) {
    const fx = validateBundleEffectItem(p.profileEffect, "profileEffect");
    if (!fx.ok) return fx;
    bundlePayload.profileEffect = fx.value;
  }
  if (!bundlePayload.theme && !bundlePayload.background && !bundlePayload.profileEffect) {
    return { ok: false, error: "Bundle must contain at least one of theme, background, or profileEffect." };
  }
  return { ok: true, pack: { ...base, payload: bundlePayload } };
}

function resolveHttpUrl(rawUrl, baseUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) return null;
  try {
    const parsed = baseUrl ? new URL(rawUrl, baseUrl) : new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    return parsed.href;
  } catch {
    return null;
  }
}

// Short fingerprint of a pack's JSON (cyrb53). A bank lists it as an entry's
// `hash`, so apps can tell which packs changed. Not a security check.
export function packHash(raw) {
  const text = JSON.stringify(raw) ?? "";
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(16).padStart(14, "0");
}

export function validateManifest(raw, baseUrl = "") {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Manifest must be a JSON object." };
  }
  if (raw.schema !== BANK_SCHEMA) {
    return { ok: false, error: `Unsupported bank manifest schema "${raw.schema ?? ""}" (expected "${BANK_SCHEMA}").` };
  }
  if (!Array.isArray(raw.packs)) {
    return { ok: false, error: "Manifest is missing a packs array." };
  }

  const seen = new Set();
  const packs = [];
  for (const item of raw.packs) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const id = cleanStr(item.id, 64);
    if (!ID_RE.test(id) || seen.has(id) || !PACK_KINDS.includes(item.kind)) continue;
    const name = cleanStr(item.name, MAX_NAME_LEN);
    if (!name) continue;
    const url = item.url ? resolveHttpUrl(item.url, baseUrl) : null;
    const inline = item.pack ? validatePack(item.pack) : null;
    if (!url && !inline?.ok) continue;
    seen.add(id);
    packs.push({
      id,
      kind: item.kind,
      name,
      hint: cleanStr(item.hint, MAX_HINT_LEN),
      author: cleanStr(item.author, 64),
      version: cleanStr(item.version, 32),
      tags: cleanTags(item.tags),
      // The names of the looks to choose from, for the card. Empty when it has one.
      variants: Array.isArray(item.variants)
        ? item.variants.map(v => cleanStr(v, MAX_VARIANT_NAME_LEN)).filter(Boolean).slice(0, MAX_VARIANTS)
        : [],
      url,
      hash: /^[0-9a-f]{14}$/.test(item.hash) ? item.hash : "",
      pack: inline?.ok ? inline.pack : null,
      preview: item.preview ? resolveHttpUrl(item.preview, baseUrl) : null,
    });
  }

  return {
    ok: true,
    manifest: {
      schema: BANK_SCHEMA,
      name: cleanStr(raw.name, 64) || "Style Bank",
      description: cleanStr(raw.description, 200),
      // One file with every pack in it, { packs: [...] }, for a first download.
      packsUrl: raw.packsUrl ? resolveHttpUrl(raw.packsUrl, baseUrl) : null,
      packs,
    },
  };
}

export function exportEffectPack(effect, kind = "profile-effect", meta = {}) {
  const safeKind = kind === "background" ? "background" : "profile-effect";
  const id = isValidId(effect?.id) ? effect.id : slugifyId(effect?.name, safeKind);
  return {
    schema: PACK_SCHEMA,
    id,
    kind: safeKind,
    name: cleanStr(effect?.name, MAX_NAME_LEN) || "Untitled effect",
    hint: cleanStr(effect?.hint, MAX_HINT_LEN),
    author: cleanStr(meta.author, 64),
    version: cleanStr(meta.version, 32) || "1.0.0",
    tags: cleanTags(meta.tags),
    payload: {
      html: String(effect?.html || ""),
      css: String(effect?.css || ""),
      js: String(effect?.js || ""),
    },
  };
}

export function exportThemePack(theme, meta = {}) {
  const rawId = isValidId(theme?.id) ? theme.id : slugifyId(theme?.name, "theme");
  const id = PRESET_IDS.has(rawId) ? `${rawId}-custom` : rawId;
  const payload = { base: String(theme?.base || "#4ade80").toLowerCase() };
  for (const key of ROLE_KEYS) {
    if (isHex(theme?.[key])) payload[key] = theme[key].toLowerCase();
  }
  return {
    schema: PACK_SCHEMA,
    id,
    kind: "theme",
    name: cleanStr(theme?.name, MAX_THEME_NAME_LEN) || "Custom theme",
    hint: cleanStr(meta.hint, MAX_HINT_LEN),
    author: cleanStr(meta.author, 64),
    version: cleanStr(meta.version, 32) || "1.0.0",
    tags: cleanTags(meta.tags),
    payload,
  };
}

export function exportBundlePack({ name, hint, theme, background, profileEffect }, meta = {}) {
  const bundleName = cleanStr(name, MAX_NAME_LEN) || "Custom Style";
  const id = isValidId(meta.id) ? meta.id : slugifyId(bundleName, "style-bundle");
  const payload = {};

  if (theme) {
    const tPack = exportThemePack(theme);
    payload.theme = { id: tPack.id, name: tPack.name, ...tPack.payload };
  }
  if (background) {
    const bPack = exportEffectPack(background, "background");
    payload.background = { id: bPack.id, name: bPack.name, hint: bPack.hint, ...bPack.payload };
  }
  if (profileEffect) {
    const fxPack = exportEffectPack(profileEffect, "profile-effect");
    payload.profileEffect = { id: fxPack.id, name: fxPack.name, hint: fxPack.hint, ...fxPack.payload };
  }

  return {
    schema: PACK_SCHEMA,
    id,
    kind: "bundle",
    name: bundleName,
    hint: cleanStr(hint, MAX_HINT_LEN),
    author: cleanStr(meta.author, 64),
    version: cleanStr(meta.version, 32) || "1.0.0",
    tags: cleanTags(meta.tags),
    payload,
  };
}

export function isPresetThemeId(id) {
  return PRESET_IDS.has(id);
}

export function downloadPackFile(pack) {
  const json = JSON.stringify(pack, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${slugifyId(pack?.id || pack?.name, "vlt-pack")}.vlt-pack.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
