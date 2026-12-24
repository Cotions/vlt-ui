import { useEffect, useRef, useState } from "react";
import Icon from "./Icon.jsx";
import EffectStudio from "./EffectStudio.jsx";
import {
  followsAppColor, getAllEffects, getEffectById, resolveEffect, saveCustomEffect, setArtistEffect, setCreatorColor,
} from "../lib/profileEffects.js";
import { allThemes } from "../lib/theme.js";
import { STARTER_TEMPLATES } from "../lib/effectBuiltins.js";

const MAX_SWATCHES = 15;

/* The creator's own colour: the app theme's, a theme's, or any other. Applied
   as it is picked, so the card behind the menu is the preview. */
function ColorSection({ artistKey, prefs, entityLabel }) {
  const own = prefs.colors[artistKey] || null;
  // Picking a colour repaints the whole effect, so it always shows, unless
  // that was switched off while this menu was open.
  const [accentsOnly, setAccentsOnly] = useState(false);
  const effect = getEffectById(resolveEffect(prefs, artistKey), prefs);

  const swatches = [];
  for (const t of allThemes()) {
    const color = t.base.toLowerCase();
    if (swatches.length < MAX_SWATCHES && !swatches.some(s => s.color === color)) swatches.push({ color, name: t.name });
  }
  const isSwatch = swatches.some(s => s.color === own?.color);
  const pick = color => setCreatorColor(artistKey, color, { whole: !accentsOnly });

  return (
    <div className="pfx-color" role="group" aria-label={`Color for this ${entityLabel}`}>
      <div className="pfx-color-head">
        <span>Color</span>
        <button type="button" className="pfx-color-reset" disabled={!own} onClick={() => setCreatorColor(artistKey, null)}>
          {own ? "Follow app theme" : "Following app theme"}
        </button>
      </div>
      <div className="pfx-swatches">
        {swatches.map(s => (
          <button
            type="button"
            key={s.color}
            className={`pfx-swatch${own?.color === s.color ? " is-on" : ""}`}
            style={{ background: s.color }}
            aria-pressed={own?.color === s.color}
            aria-label={s.name}
            title={s.name}
            onClick={() => pick(s.color)}
          />
        ))}
        <label
          className={`pfx-swatch pfx-swatch-any${own && !isSwatch ? " is-on" : ""}`}
          style={own && !isSwatch ? { background: own.color } : undefined}
          title="Any color"
        >
          <input type="color" aria-label="Any color" value={own?.color || "#a78bfa"} onChange={e => pick(e.target.value)} />
        </label>
      </div>
      {own && effect && (
        <>
          <label className="pfx-color-whole">
            <input
              type="checkbox"
              checked={own.whole}
              onChange={e => {
                setAccentsOnly(!e.target.checked);
                setCreatorColor(artistKey, own.color, { whole: e.target.checked });
              }}
            />
            Recolor the whole effect
          </label>
          {!own.whole && (
            <p className="pfx-color-note">
              {followsAppColor(effect)
                ? "Only the parts drawn in the app color change. In some effects that is very little."
                : `${effect.name} has fixed colors, so only the text and buttons on the card change.`}
            </p>
          )}
        </>
      )}
    </div>
  );
}

/* Corner sparkle button on a creator's banner for picking or customizing their
   profile effect and colour. Supports either:
   - renderStudioAction / onOpenStudio (e.g. navigate to Settings -> Appearance)
   - inline Studio modal (default when neither is supplied, or inlineStudio=true). */
export default function ProfileEffectMenu({
  artistKey,
  artist,
  prefs,
  entityLabel = "creator",
  agentPath,
  onOpenStudio,
  renderStudioAction,
  inlineStudio,
  menuClassName = "pfx-dropdown",
  optionClassName = "pfx-option",
  checkClassName = "pfx-option-check",
  textClassName = "pfx-option-text",
  labelClassName = "pfx-option-label",
  hintClassName = "pfx-option-hint",
  sepClassName = "pfx-dropdown-sep",
}) {
  const [open, setOpen] = useState(false);
  const [studio, setStudio] = useState(null);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    function onDown(e) { if (!wrapRef.current?.contains(e.target)) setOpen(false); }
    function onKey(e) { if (e.key === "Escape") setOpen(false); }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const rawKey = artistKey ?? artist;
  const key = String(rawKey);
  const current = prefs.artists[key] ?? null;
  const fallbackName = getEffectById(prefs.fallback, prefs)?.name || "None";
  const effects = getAllEffects(prefs);
  const options = [
    { value: null, label: "Default", hint: `Follow Settings (${fallbackName})` },
    ...effects.map(e => ({ value: e.id, label: e.name, hint: e.hint || (e.custom ? "Custom effect" : "") })),
    { value: "none", label: "None", hint: `No effect for this ${entityLabel}` },
  ];

  function pick(value) {
    setOpen(false);
    setArtistEffect(key, value);
  }

  function openInlineStudio() {
    setOpen(false);
    const activeEff = getEffectById(current ?? prefs.fallback, prefs);
    if (activeEff?.custom) {
      setStudio(activeEff);
    } else if (activeEff) {
      setStudio({
        name: `${activeEff.name} (${key})`.slice(0, 40),
        hint: activeEff.hint || "",
        html: activeEff.html || "",
        css: activeEff.css || "",
        js: activeEff.js || "",
      });
    } else {
      const blank = STARTER_TEMPLATES[0];
      setStudio({ name: "", hint: "", html: blank.html, css: blank.css, js: blank.js });
    }
  }

  async function handleSave(draft) {
    const saved = await saveCustomEffect(draft);
    setArtistEffect(key, saved.id);
    setStudio(null);
  }

  const useInline = inlineStudio ?? (!onOpenStudio && !renderStudioAction);

  return (
    <div className="pfx-menu" ref={wrapRef}>
      <button
        type="button"
        className={`pfx-toggle${open ? " active" : ""}`}
        onClick={() => setOpen(o => !o)}
        title={`Profile effect for this ${entityLabel}`}
        aria-label={`Profile effect for this ${entityLabel}`}
        aria-expanded={open}
      >
        <Icon name="sparkle" size={14} />
      </button>
      {open && (
        <div className={menuClassName} role="menu">
          <ColorSection artistKey={key} prefs={prefs} entityLabel={entityLabel} />
          <div className={sepClassName} />
          {options.map(o => (
            <button
              type="button"
              key={o.value ?? "default"}
              role="menuitemradio"
              aria-checked={o.value === current}
              className={`${optionClassName}${o.value === current ? " is-on" : ""}`}
              onClick={() => pick(o.value)}
            >
              <span className={checkClassName}>{o.value === current && <Icon name="check" size={12} />}</span>
              <span className={textClassName}>
                <span className={labelClassName}>{o.label}</span>
                {o.hint && <span className={hintClassName}>{o.hint}</span>}
              </span>
            </button>
          ))}
          <div className={sepClassName} />
          {renderStudioAction ? (
            renderStudioAction({ close: () => setOpen(false), Icon })
          ) : (
            <button
              type="button"
              className={`${optionClassName} pfx-option-studio`}
              onClick={() => {
                if (useInline) openInlineStudio();
                else { setOpen(false); onOpenStudio?.(); }
              }}
            >
              <span className={checkClassName}><Icon name="code" size={12} /></span>
              <span className={textClassName}>
                <span className={labelClassName}>{useInline ? "Customize in Studio…" : "Open Effects Studio…"}</span>
                <span className={hintClassName}>{useInline ? "Tweak or create an effect live" : "Create or tweak custom designs"}</span>
              </span>
            </button>
          )}
        </div>
      )}
      {studio && (
        <EffectStudio
          agentPath={agentPath}
          initial={studio}
          onSave={handleSave}
          onCancel={() => setStudio(null)}
        />
      )}
    </div>
  );
}
