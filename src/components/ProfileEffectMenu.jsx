import { useEffect, useRef, useState } from "react";
import Icon from "./Icon.jsx";
import EffectStudio from "./EffectStudio.jsx";
import { getAllEffects, getEffectById, saveCustomEffect, setArtistEffect } from "../lib/profileEffects.js";
import { STARTER_TEMPLATES } from "../lib/effectBuiltins.js";

/* Corner sparkle button on a creator's banner for picking or customizing their
   profile effect. Supports either:
   - renderStudioAction / onOpenStudio (e.g. navigate to Settings -> Appearance)
   - inline Studio modal (default when neither is supplied, or inlineStudio=true). */
export default function ProfileEffectMenu({
  artistKey,
  artist,
  prefs,
  entityLabel = "creator",
  agentPath = "/api/profile-effects/agent",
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
