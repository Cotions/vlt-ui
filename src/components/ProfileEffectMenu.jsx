import { useCallback, useState } from "react";
import CreatorStyleModal from "./CreatorStyleModal.jsx";
import Icon from "./Icon.jsx";
import EffectStudio from "./EffectStudio.jsx";
import { getEffectById, saveCustomEffect, setArtistEffect } from "../lib/profileEffects.js";
import { STARTER_TEMPLATES } from "../lib/effectBuiltins.js";

/* Corner sparkle button on a creator's banner. Opens the window for picking
   their profile effect and colour (CreatorStyleModal), whose Studio entry is:
   - renderStudioAction / onOpenStudio (e.g. navigate to Settings -> Appearance)
   - an inline Studio (default when neither is supplied, or inlineStudio=true).
   `name` is what the creator is called; it defaults to `artist`. */
export default function ProfileEffectMenu({
  artistKey,
  artist,
  name = artist,
  prefs,
  entityLabel = "creator",
  agentPath,
  onOpenStudio,
  renderStudioAction,
  inlineStudio,
}) {
  const [open, setOpen] = useState(false);
  const [studio, setStudio] = useState(null);
  const close = useCallback(() => setOpen(false), []);

  const key = String(artistKey ?? artist);
  const current = prefs.artists[key] ?? null;

  function openInlineStudio() {
    close();
    const activeEff = getEffectById(current ?? prefs.fallback, prefs);
    if (activeEff?.custom) {
      setStudio(activeEff);
    } else if (activeEff) {
      setStudio({
        name: `${activeEff.name} (${name || key})`.slice(0, 40),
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
  const studioAction = renderStudioAction ? renderStudioAction({ close, Icon }) : (
    <button
      type="button"
      className="pfx-option pfx-option-studio"
      onClick={() => {
        if (useInline) openInlineStudio();
        else { close(); onOpenStudio?.(); }
      }}
    >
      <span className="pfx-option-check"><Icon name="code" size={12} /></span>
      <span className="pfx-option-text">
        <span className="pfx-option-label">{useInline ? "Customize in Studio…" : "Open Effects Studio…"}</span>
        <span className="pfx-option-hint">{useInline ? "Tweak or create an effect live" : "Create or tweak custom designs"}</span>
      </span>
    </button>
  );

  return (
    <div className="pfx-menu">
      <button
        type="button"
        className={`pfx-toggle${open ? " active" : ""}`}
        onClick={() => setOpen(true)}
        title={`Style for this ${entityLabel}`}
        aria-label={`Style for this ${entityLabel}`}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <Icon name="sparkle" size={14} />
      </button>
      {open && (
        <CreatorStyleModal
          creatorKey={key}
          name={name}
          prefs={prefs}
          entityLabel={entityLabel}
          studioAction={studioAction}
          onClose={close}
        />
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
