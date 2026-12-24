import { useEffect, useMemo, useRef, useState } from "react";
import Icon from "./Icon.jsx";
import {
  DEFAULT_EFFECT, setActiveBackground, setArtistEffect, setCreatorColor, setFallbackEffect, useEffectPrefs,
} from "../lib/profileEffects.js";
import { DEFAULT_THEME_ID, getActiveTheme, setActiveTheme } from "../lib/theme.js";

const MAX_ROWS = 40;

// One thing the new style can be used for, off until pressed and undoable after.
function UseRow({ icon, label, hint, on, onUse, onUndo }) {
  return (
    <div className="pack-use-row">
      <Icon name={icon} size={15} />
      <div className="pack-use-text">
        <span>{label}</span>
        <small>{hint}</small>
      </div>
      {on ? (
        <button type="button" className="btn-ghost" onClick={onUndo}><Icon name="check" size={13} />In use. Undo</button>
      ) : (
        <button type="button" className="btn-secondary" onClick={onUse}>Use</button>
      )}
    </div>
  );
}

function CreatorPicker({ effect, theme, loadCreators, entityLabel, prefs }) {
  const [creators, setCreators] = useState(null);
  const [error, setError] = useState(null);
  const [query, setQuery] = useState("");
  const [withColor, setWithColor] = useState(true);
  // What each creator had before, so pressing them again puts it back.
  const beforeRef = useRef(new Map());

  useEffect(() => {
    let live = true;
    Promise.resolve()
      .then(loadCreators)
      .then(list => { if (live) setCreators(list); })
      .catch(err => { if (live) setError(err.message); });
    return () => { live = false; };
  }, [loadCreators]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (creators || []).filter(c => !q || c.name.toLowerCase().includes(q));
  }, [creators, query]);

  function toggle(key) {
    if (prefs.artists[key] === effect.id) {
      const before = beforeRef.current.get(key);
      beforeRef.current.delete(key);
      setArtistEffect(key, before?.effect ?? null);
      if (before?.colorSet) setCreatorColor(key, before.color?.color ?? null, { whole: before.color?.whole });
      return;
    }
    const colorSet = Boolean(theme && withColor);
    beforeRef.current.set(key, { effect: prefs.artists[key], color: prefs.colors[key], colorSet });
    setArtistEffect(key, effect.id);
    // The theme's colour drives the effect as its author drew it, so nothing is repainted.
    if (colorSet) setCreatorColor(key, theme.base, { whole: false });
  }

  return (
    <div className="pack-use-creators">
      <div className="pack-use-head">Use on {/^[aeiou]/i.test(entityLabel) ? "an" : "a"} {entityLabel}</div>
      {!prefs.enabled && (
        <p className="pack-note">Effects on {entityLabel} pages are switched off in Settings, so it will not show until you switch them on.</p>
      )}
      {theme && (
        <label className="pack-use-color">
          <input type="checkbox" checked={withColor} onChange={e => setWithColor(e.target.checked)} />
          <span className="pfx-swatch" style={{ background: theme.base }} />
          Give them this style&rsquo;s color too
        </label>
      )}
      <input
        type="search"
        className="pack-use-search"
        placeholder={`Search ${entityLabel}s…`}
        aria-label={`Search ${entityLabel}s`}
        value={query}
        onChange={e => setQuery(e.target.value)}
      />
      {error && <div className="msg err" role="alert">Could not load the list: {error}</div>}
      {!creators && !error && <p className="pack-note">Loading…</p>}
      {creators && (
        <div className="pack-use-list">
          {matches.slice(0, MAX_ROWS).map(c => {
            const key = String(c.key);
            const on = prefs.artists[key] === effect.id;
            return (
              <button type="button" key={key} className={`pack-use-creator${on ? " is-on" : ""}`} aria-pressed={on} onClick={() => toggle(key)}>
                <span>{c.name}</span>
                {on && <Icon name="check" size={13} />}
              </button>
            );
          })}
          {matches.length === 0 && <p className="pack-note">No {entityLabel} found.</p>}
          {matches.length > MAX_ROWS && <p className="pack-note">{matches.length - MAX_ROWS} more. Type a name to narrow the list.</p>}
        </div>
      )}
    </div>
  );
}

// Shown once a pack is installed: `installed` is installPack's result, `updated`
// whether it replaced a style that was already there. Nothing
// here happens by itself; every use is its own button.
export default function PackUsePanel({ installed, updated = false, loadCreators, entityLabel, onThemeChange }) {
  const prefs = useEffectPrefs();
  const [activeTheme, setTheme] = useState(getActiveTheme);
  const [before] = useState(() => ({ theme: activeTheme, background: prefs.background, fallback: prefs.fallback }));
  const { theme, background, profileEffect } = installed;

  function applyAppTheme(next) {
    setActiveTheme(next);
    setTheme(next);
    onThemeChange?.(next);
  }

  return (
    <div className="pack-use">
      <div className="pack-use-done" role="status">
        <Icon name="check" size={15} />
        {updated ? "Updated in your styles, wherever you use it." : "Added to your styles. Nothing else has changed."}
      </div>
      {profileEffect && loadCreators && (
        <CreatorPicker effect={profileEffect} theme={theme} loadCreators={loadCreators} entityLabel={entityLabel} prefs={prefs} />
      )}
      {(profileEffect || background || theme) && <div className="pack-use-head">Or use it for everything</div>}
      {background && (
        <UseRow
          icon="layers"
          label="App background"
          hint="Behind the whole app"
          on={prefs.background === background.id}
          onUse={() => setActiveBackground(background.id)}
          onUndo={() => setActiveBackground(before.background === background.id ? null : before.background)}
        />
      )}
      {profileEffect && (
        <UseRow
          icon="sparkle"
          label={`Every ${entityLabel}`}
          hint="All who have no effect of their own"
          on={prefs.fallback === profileEffect.id}
          onUse={() => setFallbackEffect(profileEffect.id)}
          onUndo={() => setFallbackEffect(before.fallback === profileEffect.id ? DEFAULT_EFFECT : before.fallback)}
        />
      )}
      {theme && (
        <UseRow
          icon="eye"
          label="App colors"
          hint="Buttons, icons and highlights everywhere"
          on={activeTheme.id === theme.id}
          onUse={() => applyAppTheme(theme)}
          onUndo={() => applyAppTheme(before.theme.id === theme.id ? { id: DEFAULT_THEME_ID } : before.theme)}
        />
      )}
    </div>
  );
}
