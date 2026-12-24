import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "./Icon.jsx";
import PackCardPreview from "./PackCardPreview.jsx";
import PackStill from "./PackStill.jsx";
import {
  followsAppColor, getAllEffects, getEffectById, resolveEffect, setArtistEffect, setCreatorColor,
} from "../lib/profileEffects.js";
import { allThemes, creatorColorVars } from "../lib/theme.js";
import { useHoverPlay } from "../lib/useHoverPlay.js";
import { useSettled } from "../lib/useSettled.js";

const MAX_SWATCHES = 15;

const asPack = effect => ({ kind: "profile-effect", id: effect.id, name: effect.name, payload: effect });

/* The creator's own colour: the app theme's, a theme's, or any other. Applied
   as it is picked. */
function ColorSection({ creatorKey, prefs, effect, entityLabel }) {
  const own = prefs.colors[creatorKey] || null;
  // Picking a colour repaints the whole effect, so it always shows, unless
  // that was switched off while this window was open.
  const [accentsOnly, setAccentsOnly] = useState(false);

  const swatches = [];
  for (const t of allThemes()) {
    const color = t.base.toLowerCase();
    if (swatches.length < MAX_SWATCHES && !swatches.some(s => s.color === color)) swatches.push({ color, name: t.name });
  }
  const isSwatch = swatches.some(s => s.color === own?.color);
  const pick = color => setCreatorColor(creatorKey, color, { whole: !accentsOnly });

  return (
    <div className="pfx-color" role="group" aria-label={`Color for this ${entityLabel}`}>
      <div className="pfx-color-head">
        <span>Color</span>
        <button type="button" className="pfx-color-reset" disabled={!own} onClick={() => setCreatorColor(creatorKey, null)}>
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
                setCreatorColor(creatorKey, own.color, { whole: e.target.checked });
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

/* One creator's style, in a window like the Style Bank: every effect to search
   and preview, and their colour. A click applies at once; Undo puts back what
   they had when it was opened. `studioAction` is the entry to the Studio. */
export default function CreatorStyleModal({ creatorKey, name, prefs, entityLabel, studioAction, onClose }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [before] = useState(() => ({ effect: prefs.artists[creatorKey] ?? null, color: prefs.colors[creatorKey] ?? null }));
  const searchRef = useRef(null);
  const { playing, start: startPlaying, stop: stopPlaying } = useHoverPlay();

  const current = prefs.artists[creatorKey] ?? null;
  const own = prefs.colors[creatorKey] ?? null;
  const effect = getEffectById(resolveEffect(prefs, creatorKey), prefs);
  const fallbackName = getEffectById(prefs.fallback, prefs)?.name || "None";
  const changed = current !== before.effect || JSON.stringify(own) !== JSON.stringify(before.color);

  // Every preview shows the creator's own colour, as their page would.
  const accent = useSettled(own && !own.whole ? own.color : null, 150);
  const themeVars = useMemo(() => creatorColorVars(accent), [accent]);
  const tint = own?.whole ? own.color : null;

  // Styles the user added come first, the newest at the top.
  const effects = useMemo(() => {
    const all = getAllEffects(prefs);
    return [...all.filter(e => e.custom).reverse(), ...all.filter(e => !e.custom)];
  }, [prefs]);
  const hasOwn = effects.some(e => e.custom);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return effects.filter(e => (
      (filter === "all" || (filter === "own") === Boolean(e.custom))
      && (!q || e.name.toLowerCase().includes(q) || (e.hint || "").toLowerCase().includes(q))
    ));
  }, [effects, filter, search]);

  useEffect(() => { searchRef.current?.focus({ preventScroll: true }); }, []);

  useEffect(() => {
    const onKey = e => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  function undo() {
    setArtistEffect(creatorKey, before.effect);
    setCreatorColor(creatorKey, before.color?.color ?? null, { whole: before.color?.whole });
  }

  const title = name ? `Style for ${name}` : `Style for this ${entityLabel}`;

  // Portalled to <body>, out of the creator's card and its colours.
  return createPortal(
    <div className="modal-overlay pack-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal pack-modal" onClick={e => e.stopPropagation()}>
        <div className="pack-modal-head">
          <div className="modal-title cstyle-title"><Icon name="sparkle" size={17} /><span>{title}</span></div>
          <button type="button" className="icon-btn-sm pack-close" onClick={onClose} aria-label="Close">
            <Icon name="close" size={15} />
          </button>
        </div>

        <div className="pack-body">
          <div className="pack-detail">
            <div className="pack-detail-main">
              <div className="pack-bank-controls">
                {hasOwn && (
                  <div className="pack-bank-filters">
                    {[["all", "All"], ["own", "Added by you"], ["builtin", "Built-in"]].map(([id, label]) => (
                      <button key={id} type="button" className={`pack-filter-chip${filter === id ? " active" : ""}`} aria-pressed={filter === id} onClick={() => setFilter(id)}>
                        {label}
                      </button>
                    ))}
                  </div>
                )}
                <input
                  ref={searchRef}
                  type="search"
                  className="pack-bank-search"
                  placeholder="Search your styles…"
                  aria-label="Search your styles"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                />
                <span className="pack-bank-count" role="status">
                  {shown.length === effects.length ? `${effects.length} styles` : `${shown.length} of ${effects.length} styles`}
                </span>
              </div>

              {shown.length === 0 && <div className="pack-bank-empty">No style matches your search.</div>}
              <div className="pack-bank-grid cstyle-grid">
                {shown.map(e => {
                  const on = e.id === current;
                  const load = () => asPack(e);
                  return (
                    <button
                      type="button"
                      key={e.id}
                      className={`pack-bank-item${on ? " is-on" : ""}`}
                      aria-pressed={on}
                      onClick={() => setArtistEffect(creatorKey, e.id)}
                      onPointerEnter={ev => { if (ev.pointerType !== "touch") startPlaying(e.id, load); }}
                      onPointerLeave={stopPlaying}
                      onFocus={() => startPlaying(e.id, load)}
                      onBlur={stopPlaying}
                    >
                      <span className="pack-bank-thumb">
                        <PackStill item={e} load={asPack} themeVars={themeVars} tint={tint} />
                        {playing?.id === e.id && <PackCardPreview pack={playing.pack} themeVars={themeVars} tint={tint} />}
                      </span>
                      <span className="pack-bank-item-name">{e.name}</span>
                      {e.hint && <span className="pack-bank-item-hint">{e.hint}</span>}
                      {on && <span className="cstyle-on"><Icon name="check" size={12} />In use</span>}
                    </button>
                  );
                })}
              </div>
            </div>

            <aside className="pack-detail-side">
              <div className="cstyle-preview">
                {effect
                  ? <PackCardPreview key={effect.id} pack={asPack(effect)} themeVars={themeVars} tint={tint} />
                  : <span className="pack-bank-nothumb">No effect</span>}
              </div>
              <div className="cstyle-now" role="status">
                <strong>{effect?.name || "No effect"}</strong>
                {current === null && <span>Same as everyone, from Settings</span>}
              </div>
              <div className="pack-bank-filters">
                <button type="button" className={`pack-filter-chip${current === null ? " active" : ""}`} aria-pressed={current === null} onClick={() => setArtistEffect(creatorKey, null)}>
                  Default ({fallbackName})
                </button>
                <button type="button" className={`pack-filter-chip${current === "none" ? " active" : ""}`} aria-pressed={current === "none"} onClick={() => setArtistEffect(creatorKey, "none")}>
                  No effect
                </button>
              </div>
              <ColorSection creatorKey={creatorKey} prefs={prefs} effect={effect} entityLabel={entityLabel} />
              {studioAction}
              <div className="modal-actions pack-detail-actions">
                <button type="button" className="btn-secondary" disabled={!changed} onClick={undo}>Undo changes</button>
                <button type="button" className="btn-primary" onClick={onClose}>Done</button>
              </div>
            </aside>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
