// Adds a validated pack to the user's own themes, backgrounds and effects.
// Installing never puts anything to use: the app theme, the app background, the
// default effect and every creator stay as they were.
import { BUILTIN_BACKGROUNDS, BUILTIN_EFFECTS } from "./effectBuiltins.js";
import {
  MAX_CUSTOM, getAllBackgrounds, getAllEffects, saveCustomBackground, saveCustomEffect,
} from "./profileEffects.js";
import { PRESETS, getCustomThemes, saveCustomThemes } from "./theme.js";
import { isPresetThemeId, resolveUniqueId } from "./vltPack.js";

function installTheme(item, collisionMode) {
  const stored = getCustomThemes();
  const has = stored.some(t => t.id === item.id);
  const id = isPresetThemeId(item.id) || (collisionMode === "copy" && has)
    ? resolveUniqueId(item.id, new Set([...PRESETS, ...stored].map(t => t.id)))
    : item.id;
  const theme = { ...item, id };
  const saved = saveCustomThemes(stored.some(t => t.id === id)
    ? stored.map(t => (t.id === id ? theme : t))
    : [...stored, theme]);
  if (!saved) throw new Error("This browser is not letting the app save themes.");
  return theme;
}

const EFFECT_KINDS = {
  background: { all: getAllBackgrounds, builtins: BUILTIN_BACKGROUNDS, save: saveCustomBackground, plural: "backgrounds" },
  profileEffect: { all: getAllEffects, builtins: BUILTIN_EFFECTS, save: saveCustomEffect, plural: "profile effects" },
};

// The id an effect or background is saved under. Throws when the list is full.
function placeEffect(part, item, collisionMode) {
  const { all, builtins, plural } = EFFECT_KINDS[part];
  const list = all();
  const taken = new Set(list.map(e => e.id));
  const builtin = builtins.some(e => e.id === item.id);
  const id = builtin || (collisionMode === "copy" && taken.has(item.id))
    ? resolveUniqueId(item.id, taken)
    : item.id;
  if (!taken.has(id) && list.length - builtins.length >= MAX_CUSTOM) {
    throw new Error(`You already have ${MAX_CUSTOM} saved ${plural}, the most there can be. Delete one in Settings first.`);
  }
  return id;
}

// The parts of any pack in a bundle's shape: { theme?, background?, profileEffect? }.
export function packParts(pack) {
  const { kind, id, name, hint, payload } = pack;
  if (kind === "theme") return { theme: { id, name, ...payload } };
  if (kind === "background") return { background: { id, name, hint, ...payload } };
  if (kind === "profile-effect") return { profileEffect: { id, name, hint, ...payload } };
  const { theme, background, profileEffect } = payload;
  return { ...(theme && { theme }), ...(background && { background }), ...(profileEffect && { profileEffect }) };
}

// Resolves to the saved { theme?, background?, profileEffect? }, with the ids
// they ended up under. `collisionMode` is "copy" or "overwrite".
export async function installPack(pack, { collisionMode = "copy" } = {}) {
  const parts = packParts(pack);
  // Every place is found before anything is saved, so a full list stops the
  // whole pack instead of leaving half of it behind.
  const ids = {};
  for (const part of ["background", "profileEffect"]) {
    if (parts[part]) ids[part] = placeEffect(part, parts[part], collisionMode);
  }
  const out = {};
  if (parts.theme) out.theme = installTheme(parts.theme, collisionMode);
  for (const part of Object.keys(ids)) {
    const { name, hint, html, css, js } = parts[part];
    out[part] = await EFFECT_KINDS[part].save({
      id: ids[part], name, hint: hint || "", html: html || "", css: css || "", js: js || "",
    });
  }
  return out;
}
