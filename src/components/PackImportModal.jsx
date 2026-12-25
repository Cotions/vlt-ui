import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "./Icon.jsx";
import CustomEffectFrame from "./CustomEffectFrame.jsx";
import PackCardPreview from "./PackCardPreview.jsx";
import PackStill from "./PackStill.jsx";
import PackUsePanel from "./PackUsePanel.jsx";
import { bankNews, collectPacks, deleteBankCopy, readBankCopy, writeBankCopy } from "../lib/bankStore.js";
import { installPack } from "../lib/packInstall.js";
import {
  bankLabel, getLastBankUrl, getSavedBanks, removeBank, saveBank, setLastBankUrl,
} from "../lib/savedBanks.js";
import { themeColors } from "../lib/theme.js";
import { useElementWidth } from "../lib/useElementWidth.js";
import { useHoverPlay } from "../lib/useHoverPlay.js";
import {
  isPresetThemeId, packVariant, validateManifest, validatePack,
} from "../lib/vltPack.js";

const KIND_LABELS = {
  "profile-effect": "Profile effect",
  background: "Background",
  theme: "Theme",
  bundle: "Style bundle",
};

const BANK_FILTERS = [
  { id: "all", label: "All" },
  { id: "bundle", label: "Bundles" },
  { id: "profile-effect", label: "Effects" },
  { id: "background", label: "Backgrounds" },
  { id: "theme", label: "Themes" },
];

function ThemeSwatchPreview({ theme }) {
  const c = themeColors(theme);
  return (
    <div className="pack-theme-preview">
      <div className="pack-theme-swatches">
        <span className="theme-orb" style={{ "--orb-a": c["--glow"], "--orb-b": c["--accent"] }} />
        <span className="pack-swatch-chip" style={{ background: `linear-gradient(180deg, ${c["--accent-hover"]}, ${c["--accent"]})`, color: c["--on-accent"] }}>
          Button
        </span>
        <span className="pack-swatch-chip" style={{ background: c["--accent-light"], color: c["--accent-text"], border: `1px solid ${c["--accent"]}` }}>
          Highlight
        </span>
        <span className="pack-swatch-chip" style={{ background: c["--glow"], color: c["--on-glow"] }}>
          Glow
        </span>
      </div>
      <div className="pack-theme-meta">
        <strong>{theme.name}</strong>
        <span>{theme.base}</span>
      </div>
    </div>
  );
}

const BANNER_H = 148;
const BANNER_AVOID = { x1: 0, x2: 260, y1: 0, y2: 112 };

function backgroundHeight(w) {
  return Math.round(Math.min(380, Math.max(170, w * 0.42)));
}

function EffectPreviewBox({ effect, kind, onError, themeVars }) {
  const [ref, w] = useElementWidth();

  if (kind === "background") {
    const h = backgroundHeight(w);
    return (
      <div ref={ref} className="pfx-mock-app pack-preview-box" style={{ width: "100%", height: h, ...themeVars }}>
        <div className="pfx">
          <CustomEffectFrame
            effect={effect}
            seed="app-bg"
            w={w}
            h={h}
            avoid={null}
            onError={onError}
            themeVars={themeVars}
          />
        </div>
        <div className="pfx-mock-app-head" aria-hidden="true">
          <span className="pfx-mock-dot" />
          <span className="pfx-mock-bar" style={{ width: 72 }} />
          <span className="pfx-mock-bar" style={{ width: 42, marginLeft: "auto" }} />
        </div>
        <div className="pfx-mock-app-body" aria-hidden="true">
          <div className="pfx-mock-app-side">
            <div className="pfx-mock-nav is-on" />
            <div className="pfx-mock-nav" />
            <div className="pfx-mock-nav" />
          </div>
          <div className="pfx-mock-app-grid">
            <div className="pfx-mock-tile" />
            <div className="pfx-mock-tile" />
            <div className="pfx-mock-tile" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={ref} className="pfx-mock-banner pack-preview-box" style={{ width: "100%", height: BANNER_H, ...themeVars }}>
      <div className="pfx">
        <CustomEffectFrame
          effect={effect}
          seed="Nova Atelier"
          w={w}
          h={BANNER_H}
          avoid={BANNER_AVOID}
          onError={onError}
          themeVars={themeVars}
        />
      </div>
      <div className="pfx-mock-glass">
        <div className="pfx-mock-avatar" aria-hidden="true">N</div>
        <div className="pfx-mock-id">
          <div className="pfx-mock-name">Nova Atelier</div>
          <div className="pfx-mock-handle">@nova_atelier</div>
          <div className="pfx-mock-sub">142 posts &middot; 3 accounts</div>
        </div>
      </div>
    </div>
  );
}

function findCollisions(pack, existingIds) {
  const hits = [];
  if (!pack || !existingIds) return hits;
  if (pack.kind === "profile-effect" && existingIds.effects?.has(pack.id)) {
    hits.push(`Profile effect "${pack.id}"`);
  } else if (pack.kind === "background" && existingIds.backgrounds?.has(pack.id)) {
    hits.push(`Background "${pack.id}"`);
  } else if (pack.kind === "theme" && existingIds.themes?.has(pack.id)) {
    hits.push(`Theme "${pack.id}"`);
  } else if (pack.kind === "bundle") {
    if (pack.payload.theme && existingIds.themes?.has(pack.payload.theme.id)) {
      hits.push(`Theme "${pack.payload.theme.id}"`);
    }
    if (pack.payload.background && existingIds.backgrounds?.has(pack.payload.background.id)) {
      hits.push(`Background "${pack.payload.background.id}"`);
    }
    if (pack.payload.profileEffect && existingIds.effects?.has(pack.payload.profileEffect.id)) {
      hits.push(`Profile effect "${pack.payload.profileEffect.id}"`);
    }
  }
  return hits;
}

function hasPresetThemeCollision(pack) {
  if (!pack) return false;
  if (pack.kind === "theme") return isPresetThemeId(pack.id);
  if (pack.kind === "bundle" && pack.payload.theme) return isPresetThemeId(pack.payload.theme.id);
  return false;
}

const COPY_LABELS = { saving: "saving them here…", saved: "saved on this computer", offline: "offline, saved copy" };

async function fetchJson(url, cache = "default") {
  const res = await fetch(url, { cache });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function bundleTheme(pack) {
  return pack?.kind === "bundle" ? pack.payload.theme : null;
}

/* Import a pack from a file, or browse Style Banks. Installing only adds the
   pack to the user's own styles; the panel shown afterwards offers what to use
   it for.
   - existingIds: { themes, backgrounds, effects }, Sets of the ids already installed
   - onInstall(pack, { collisionMode }): replaces the default installPack; must
     resolve to the same { theme?, background?, profileEffect? }
   - onChange(): themes were added, or the app theme was switched
   - loadCreators(): resolves to [{ key, name }] for "Use on a creator"; keep
     its identity stable. Left out, that choice is not offered. */
export default function PackImportModal({
  existingIds,
  onInstall = installPack,
  onChange,
  onClose,
  loadCreators,
  entityLabel = "creator",
  bankStorageKey = "vlt:pack-bank-url",
}) {
  const [rawJson, setRawJson] = useState("");
  const [openPack, setOpenPack] = useState(null);
  // Which of its looks is picked; null is the first.
  const [lookId, setLookId] = useState(null);
  // Bank entry the open pack came from (null when it came from a file / JSON).
  const [packEntryId, setPackEntryId] = useState(null);
  const [error, setError] = useState(null);
  const [previewErr, setPreviewErr] = useState(null);
  const [collisionMode, setCollisionMode] = useState("overwrite");
  const [installed, setInstalled] = useState(null); // what the open pack was saved as
  const [updated, setUpdated] = useState(false); // it replaced one already there
  const [ownColors, setOwnColors] = useState(true); // preview a bundle in its own theme
  const [installing, setInstalling] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const [banks, setBanks] = useState(() => getSavedBanks(bankStorageKey));
  const [currentUrl, setCurrentUrl] = useState(() => getLastBankUrl(bankStorageKey) || banks[0]?.url || "");
  const [newUrl, setNewUrl] = useState("");
  const [addingBank, setAddingBank] = useState(false);
  // Open straight onto the bank when one has been loaded before.
  const [tab, setTab] = useState(() => (currentUrl ? "bank" : "file"));
  const [bankLoading, setBankLoading] = useState(() => Boolean(currentUrl));
  const [bankManifest, setBankManifest] = useState(null);
  // Whether the bank's packs are on this computer: "saving", "saved", "offline" or null.
  const [bankCopy, setBankCopy] = useState(null);
  // What the last check of the bank found: "3 new styles", "Up to date", or null.
  const [bankNote, setBankNote] = useState(null);
  const [bankFilter, setBankFilter] = useState("all");
  const [bankSearch, setBankSearch] = useState("");
  const [loadingEntryId, setLoadingEntryId] = useState(null);
  const { playing, start: startPlaying, stop: stopPlaying } = useHoverPlay();

  const fileInputRef = useRef(null);
  const scrollRef = useRef(null);
  const browseScrollRef = useRef(0);
  const packCacheRef = useRef(new Map());
  // The bank's packs kept on this computer, { [hash]: raw pack }, once ready.
  const bankPacksRef = useRef(Promise.resolve({}));
  const openSeqRef = useRef(0);
  const bankSeqRef = useRef(0);

  // The picked look, as a pack of its own: everything below shows and installs this.
  const pack = useMemo(() => openPack && packVariant(openPack, lookId), [openPack, lookId]);
  const looks = openPack?.variants || [];
  const collisions = useMemo(() => findCollisions(pack, existingIds), [pack, existingIds]);
  const updating = collisions.length > 0 && collisionMode === "overwrite";
  const presetThemeHit = useMemo(() => hasPresetThemeCollision(pack), [pack]);

  const filteredBankPacks = useMemo(() => {
    if (!bankManifest) return [];
    const q = bankSearch.trim().toLowerCase();
    return bankManifest.packs.filter(p => {
      if (bankFilter !== "all" && p.kind !== bankFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q)
        || p.hint.toLowerCase().includes(q)
        || p.author.toLowerCase().includes(q)
        || p.tags.some(t => t.includes(q))
        || p.variants.some(v => v.toLowerCase().includes(q))
      );
    });
  }, [bankManifest, bankFilter, bankSearch]);

  const entryIndex = packEntryId ? filteredBankPacks.findIndex(p => p.id === packEntryId) : -1;
  const prevEntry = entryIndex > 0 ? filteredBankPacks[entryIndex - 1] : null;
  const nextEntry = entryIndex >= 0 && entryIndex < filteredBankPacks.length - 1
    ? filteredBankPacks[entryIndex + 1]
    : null;

  const theme = bundleTheme(pack);
  const previewVars = useMemo(() => (theme && ownColors ? themeColors(theme) : null), [theme, ownColors]);
  const playingVars = useMemo(() => {
    const t = bundleTheme(playing?.pack);
    return t ? themeColors(t) : null;
  }, [playing]);

  function closeDetail() {
    openSeqRef.current += 1;
    setOpenPack(null);
    setInstalled(null);
    setPreviewErr(null);
    setError(null);
  }

  // Escape steps back out of a pack's detail view before it closes the window.
  // Caught first and kept here, so a settings window this one was opened from
  // does not close along with it.
  useEffect(() => {
    const onKey = e => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      if (!pack) { onClose(); return; }
      openSeqRef.current += 1;
      setOpenPack(null);
      setInstalled(null);
      setPreviewErr(null);
      setError(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [pack, onClose]);

  // The browse list stays mounted (just hidden) while a pack is open, so its
  // filters survive; scroll position is shared with the detail view, so it is
  // saved on the way in and restored on the way back, and focus returns to
  // the card that was opened.
  const detailOpen = Boolean(pack);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || detailOpen) return;
    el.scrollTop = browseScrollRef.current;
    if (packEntryId) {
      const card = el.querySelector(`[data-entry-id="${CSS.escape(packEntryId)}"]`);
      // After Prev/Next the last pack viewed may sit outside the saved view.
      card?.scrollIntoView({ block: "nearest" });
      card?.focus({ preventScroll: true });
    }
    // Only when leaving the detail view; packEntryId is read, not watched.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailOpen]);
  useLayoutEffect(() => {
    if (openPack && scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [openPack]);

  function showPack(next, entryId) {
    if (!pack && scrollRef.current) browseScrollRef.current = scrollRef.current.scrollTop;
    stopPlaying();
    setInstalled(null);
    setCollisionMode("overwrite");
    setOpenPack(next);
    setLookId(null);
    setPackEntryId(entryId);
  }

  // Each look installs by itself, so what was said about the last one is cleared.
  function pickLook(id) {
    openSeqRef.current += 1;
    setPreviewErr(null);
    setError(null);
    setInstalled(null);
    setCollisionMode("overwrite");
    setLookId(id);
  }

  function loadPackJson(text) {
    setError(null);
    setPreviewErr(null);
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (err) {
      setError(`Invalid JSON: ${err.message}`);
      return;
    }
    const res = validatePack(parsed);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    showPack(res.pack, null);
  }

  function handleFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "");
      setRawJson(text);
      loadPackJson(text);
    };
    reader.onerror = () => setError("Could not read that file.");
    reader.readAsText(file);
  }

  function showBank(manifest) {
    packCacheRef.current.clear();
    setBankManifest(manifest);
  }

  // Shows the copy kept on this computer at once, then asks the bank for its list
  // and downloads the packs that are new or changed. State updates only after the
  // first await, so this is safe to start from the mount effect below. Resolves
  // to true when the bank is on screen. `shown` is the manifest on screen when the
  // user asked for a sync: that one skips the browser's cache and always reports.
  async function fetchManifest(url, shown = null) {
    const get = shown ? address => fetchJson(address, "no-cache") : address => fetchJson(address);
    const seq = ++bankSeqRef.current;
    const current = () => seq === bankSeqRef.current;
    const saved = await readBankCopy(url);
    if (!current()) return false; // another bank was picked meanwhile
    const kept = saved ? validateManifest(saved.manifest, url) : null;
    if (kept?.ok) {
      bankPacksRef.current = Promise.resolve(saved.packs);
      showBank(kept.manifest);
      setCurrentUrl(url);
    }

    let raw = null;
    let manifest = null;
    let problem = null;
    try {
      raw = await get(url);
      const validated = validateManifest(raw, url);
      if (validated.ok) manifest = validated.manifest;
      else problem = validated.error;
    } catch (err) {
      problem = `Could not load bank manifest: ${err.message}`;
    }
    if (!current()) return false;
    setBankLoading(false);
    if (!manifest) {
      // A bank already on screen stays: a bad address or a dropped connection
      // should not empty the page.
      if (shown) setBankNote("Sync failed");
      if (kept?.ok) setBankCopy("offline");
      else setError(problem);
      return Boolean(kept?.ok);
    }
    const changed = !kept?.ok || JSON.stringify(raw) !== JSON.stringify(saved.manifest);
    if (changed) showBank(manifest);
    const before = shown || (kept?.ok ? kept.manifest : null);
    setBankNote((before && bankNews(before, manifest)) || (shown ? "Up to date" : null));
    setCurrentUrl(url);
    setLastBankUrl(bankStorageKey, url);
    setBanks(saveBank(bankStorageKey, { url, name: manifest.name }));

    if (manifest.packsUrl && manifest.packs.some(p => p.hash && !saved?.packs[p.hash])) setBankCopy("saving");
    const collecting = collectPacks(manifest, saved?.packs, get);
    bankPacksRef.current = collecting.then(c => c.packs);
    collecting.then(async ({ packs, complete }) => {
      const had = saved?.packs || {};
      const same = !changed && Object.keys(packs).every(h => had[h]);
      const stored = current() && (same || await writeBankCopy(url, { manifest: raw, packs }));
      if (current()) setBankCopy(stored && complete ? "saved" : null);
    });
    return true;
  }

  // Show another bank (or the same one again), from the top.
  function loadBank(url, shown = null) {
    stopPlaying();
    openSeqRef.current += 1;
    browseScrollRef.current = 0;
    setPackEntryId(null);
    setError(null);
    setBankCopy(null);
    setBankNote(null);
    setBankLoading(true);
    return fetchManifest(url, shown);
  }

  async function addBank(e) {
    e.preventDefault();
    const url = newUrl.trim();
    if (!url) {
      setError("Enter a Style Bank manifest.json URL.");
      return;
    }
    if (await loadBank(url)) {
      clearFilters();
      setNewUrl("");
      setAddingBank(false);
    }
  }

  // Another bank starts unfiltered: what was searched for in the last one would
  // often leave it looking empty.
  function clearFilters() {
    setBankFilter("all");
    setBankSearch("");
  }

  function switchBank(url) {
    if (url === currentUrl && bankManifest) return;
    clearFilters();
    setCurrentUrl(url);
    setBankManifest(null);
    loadBank(url);
  }

  function forgetBank(url) {
    const rest = removeBank(bankStorageKey, url);
    deleteBankCopy(url);
    setBanks(rest);
    if (url !== currentUrl) return;
    if (rest.length) {
      switchBank(rest[0].url);
      return;
    }
    bankSeqRef.current += 1;
    stopPlaying();
    setLastBankUrl(bankStorageKey, "");
    setCurrentUrl("");
    setBankManifest(null);
    setBankNote(null);
    setBankLoading(false);
    setError(null);
  }

  // Reload the remembered bank on open so the grid is ready without a click.
  useEffect(() => {
    // fetchManifest only sets state after its first await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (currentUrl) fetchManifest(currentUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function keptRaw(entry) {
    return entry.hash ? (await bankPacksRef.current)[entry.hash] : null;
  }

  // The entry's pack if it takes no download, else null: a card's picture is not
  // worth a request per card to a bank that is not kept on this computer.
  async function localEntryPack(entry) {
    return entry.pack || packCacheRef.current.get(entry.id) || (await keptRaw(entry) ? fetchEntryPack(entry) : null);
  }

  // The entry's pack: from this computer when kept, otherwise downloaded once per
  // bank visit. Throws when it can't be had.
  async function fetchEntryPack(entry) {
    const cached = entry.pack || packCacheRef.current.get(entry.id);
    if (cached) return cached;
    if (!entry.url) throw new Error("the bank gives no download address");
    const bankSeq = bankSeqRef.current;
    const validated = validatePack(await keptRaw(entry) || await fetchJson(entry.url));
    if (!validated.ok) throw new Error(validated.error);
    if (bankSeq === bankSeqRef.current) packCacheRef.current.set(entry.id, validated.pack);
    return validated.pack;
  }

  // Resting on a card plays that style live in it.
  function playEntry(entry) {
    if (entry.kind !== "theme") startPlaying(entry.id, () => fetchEntryPack(entry));
  }

  async function openBankEntry(entry) {
    setError(null);
    setPreviewErr(null);
    const seq = ++openSeqRef.current;
    setLoadingEntryId(entry.id);
    try {
      const next = await fetchEntryPack(entry);
      if (seq === openSeqRef.current) showPack(next, entry.id);
    } catch (err) {
      if (seq === openSeqRef.current) setError(`Could not download "${entry.name}": ${err.message}`);
    } finally {
      setLoadingEntryId(cur => (cur === entry.id ? null : cur));
    }
  }

  async function handleInstall() {
    if (!pack || installing) return;
    setInstalling(true);
    setError(null);
    const seq = openSeqRef.current;
    try {
      const saved = await onInstall(pack, { collisionMode });
      onChange?.();
      if (seq === openSeqRef.current) {
        setInstalled(saved);
        setUpdated(updating);
      }
    } catch (err) {
      setError(err?.message || "Failed to install pack.");
    } finally {
      setInstalling(false);
    }
  }

  const bankCount = bankManifest
    ? (filteredBankPacks.length === bankManifest.packs.length
      ? `${bankManifest.packs.length} packs`
      : `${filteredBankPacks.length} of ${bankManifest.packs.length} packs`)
    : "";

  // Portalled to <body>: hosts open this from inside their Settings modal, whose
  // overflow and entry-animation transform would otherwise clip it to the
  // Settings box. Sized as a near-full-screen page so the bank and previews
  // have room.
  return createPortal(
    <div className="modal-overlay pack-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label="Style Packs and Bank">
      <div className="modal pack-modal" onClick={e => e.stopPropagation()}>
        <div className="pack-modal-head">
          <div className="modal-title">
            <Icon name="layers" size={17} />
            Style Packs &amp; Bank
          </div>
          {!pack && (
            <div className="pack-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "bank"}
                className={`pack-tab${tab === "bank" ? " active" : ""}`}
                onClick={() => { setTab("bank"); setError(null); }}
              >
                <Icon name="download" size={14} />Browse Style Bank
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "file"}
                className={`pack-tab${tab === "file" ? " active" : ""}`}
                onClick={() => { setTab("file"); setError(null); }}
              >
                <Icon name="upload" size={14} />Import file / JSON
              </button>
            </div>
          )}
          <button type="button" className="icon-btn-sm pack-close" onClick={onClose} aria-label="Close">
            <Icon name="close" size={15} />
          </button>
        </div>

        <div className="pack-body" ref={scrollRef}>
          {error && <div className="msg err" role="alert">{error}</div>}

          {pack && (
            <div className="pack-preview-pane">
              <div className="pack-detail-nav">
                <button type="button" className="btn-ghost" onClick={closeDetail}>
                  <Icon name="back" size={13} />
                  {packEntryId ? "Back to bank" : "Back"}
                </button>
                {packEntryId && entryIndex >= 0 && (
                  <div className="pack-detail-step">
                    <button
                      type="button"
                      className="btn-ghost"
                      disabled={!prevEntry || Boolean(loadingEntryId)}
                      onClick={() => prevEntry && openBankEntry(prevEntry)}
                      aria-label="Previous pack"
                      title={prevEntry ? prevEntry.name : undefined}
                    >
                      <Icon name="back" size={13} />Prev
                    </button>
                    <span className="pack-detail-pos">{entryIndex + 1} / {filteredBankPacks.length}</span>
                    <button
                      type="button"
                      className="btn-ghost"
                      disabled={!nextEntry || Boolean(loadingEntryId)}
                      onClick={() => nextEntry && openBankEntry(nextEntry)}
                      aria-label="Next pack"
                      title={nextEntry ? nextEntry.name : undefined}
                    >
                      Next<Icon name="next" size={13} />
                    </button>
                  </div>
                )}
              </div>

              <div className="pack-detail">
                <div className="pack-detail-main">
                  {looks.length > 0 && (
                    <div className="pack-looks" role="group" aria-label="Looks of this style">
                      {looks.map((v, i) => {
                        const on = lookId ? v.id === lookId : i === 0;
                        return (
                          <button key={v.id} type="button" className={`pack-look${on ? " active" : ""}`} aria-pressed={on} title={v.hint || undefined} onClick={() => { if (!on) pickLook(v.id); }}>
                            {v.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {theme && (
                    <div className="pack-preview-colors" role="group" aria-label="Preview colors">
                      <span>Preview in</span>
                      <button type="button" className={`pack-filter-chip${ownColors ? " active" : ""}`} aria-pressed={ownColors} onClick={() => setOwnColors(true)}>
                        Its own colors
                      </button>
                      <button type="button" className={`pack-filter-chip${ownColors ? "" : " active"}`} aria-pressed={!ownColors} onClick={() => setOwnColors(false)}>
                        Your app colors
                      </button>
                    </div>
                  )}
                  {previewErr && (
                    <div className="msg err" role="alert">Preview error: {previewErr}</div>
                  )}

                  <div className="pack-preview-stack">
                    {pack.kind === "theme" && (
                      <ThemeSwatchPreview theme={{ id: pack.id, name: pack.name, ...pack.payload }} />
                    )}
                    {(pack.kind === "profile-effect" || pack.kind === "background") && (
                      <EffectPreviewBox key={pack.id} effect={pack.payload} kind={pack.kind} onError={setPreviewErr} />
                    )}
                    {pack.kind === "bundle" && (
                      <>
                        {pack.payload.theme && (
                          <div className="pack-bundle-part">
                            <div className="pack-bundle-label">Theme: {pack.payload.theme.name}</div>
                            <ThemeSwatchPreview theme={pack.payload.theme} />
                          </div>
                        )}
                        {pack.payload.background && (
                          <div className="pack-bundle-part">
                            <div className="pack-bundle-label">Background: {pack.payload.background.name}</div>
                            <EffectPreviewBox key={`${pack.id}-bg`} effect={pack.payload.background} kind="background" onError={setPreviewErr} themeVars={previewVars} />
                          </div>
                        )}
                        {pack.payload.profileEffect && (
                          <div className="pack-bundle-part">
                            <div className="pack-bundle-label">Profile effect: {pack.payload.profileEffect.name}</div>
                            <EffectPreviewBox key={`${pack.id}-fx`} effect={pack.payload.profileEffect} kind="profile-effect" onError={setPreviewErr} themeVars={previewVars} />
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>

                <aside className="pack-detail-side">
                  <div className="pack-meta-title">
                    <span className="pack-kind-badge">{KIND_LABELS[pack.kind]}</span>
                    {pack.version && <span className="pack-version">v{pack.version}</span>}
                  </div>
                  <h2 className="pack-detail-name">{pack.name}</h2>
                  {pack.hint && <p className="pack-meta-hint">{pack.hint}</p>}
                  <div className="pack-meta-sub">
                    <span>id: <code>{pack.id}</code></span>
                    {pack.author && <span>by {pack.author}</span>}
                  </div>
                  {pack.tags.length > 0 && (
                    <div className="pack-tags">
                      {pack.tags.map(t => <span key={t} className="pack-tag">#{t}</span>)}
                    </div>
                  )}

                  {installed ? (
                    <>
                      <PackUsePanel
                        key={pack.id}
                        installed={installed}
                        updated={updated}
                        loadCreators={loadCreators}
                        entityLabel={entityLabel}
                        onThemeChange={() => onChange?.()}
                      />
                      <div className="modal-actions pack-detail-actions">
                        <button type="button" className="btn-secondary" onClick={closeDetail}>{packEntryId ? "Back to bank" : "Back"}</button>
                        <button type="button" className="btn-primary" onClick={onClose}>Done</button>
                      </div>
                    </>
                  ) : (
                    <>
                      {presetThemeHit && (
                        <p className="pack-note">
                          Built-in theme IDs cannot be overwritten; this theme will be saved with a custom ID.
                        </p>
                      )}

                      {collisions.length > 0 && (
                        <div className="pack-collision">
                          <div className="pack-collision-title">
                            Already installed: {collisions.join(", ")}
                          </div>
                          <div className="pack-collision-opts">
                            <label>
                              <input
                                type="radio"
                                name="pack-collision"
                                checked={collisionMode === "overwrite"}
                                onChange={() => setCollisionMode("overwrite")}
                              />
                              Update existing
                            </label>
                            <label>
                              <input
                                type="radio"
                                name="pack-collision"
                                checked={collisionMode === "copy"}
                                onChange={() => setCollisionMode("copy")}
                              />
                              Install as a new copy
                            </label>
                          </div>
                        </div>
                      )}

                      <p className="pack-note">
                        {updating
                          ? "This replaces the one you have, with any changes you made to it, wherever you use it. Nothing else changes."
                          : `This only adds ${looks.length > 0 ? "this look" : "it"} to your styles. You choose where to use it next.`}
                      </p>

                      <div className="modal-actions pack-detail-actions">
                        <button type="button" className="btn-secondary" onClick={closeDetail}>Back</button>
                        <button type="button" className="btn-primary" disabled={installing} onClick={handleInstall}>
                          {updating
                            ? (installing ? "Updating…" : "Update my style")
                            : (installing ? "Adding…" : "Add to my styles")}
                        </button>
                      </div>
                    </>
                  )}
                </aside>
              </div>
            </div>
          )}

          <div className="pack-file-pane" hidden={Boolean(pack) || tab !== "file"}>
            <div
              className={`pack-dropzone${dragOver ? " is-over" : ""}`}
              onDragOver={e => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={e => {
                e.preventDefault();
                setDragOver(false);
                handleFile(e.dataTransfer.files?.[0]);
              }}
              onClick={() => fileInputRef.current?.click()}
            >
              <Icon name="upload" size={20} />
              <div>Drop a <code>.vlt-pack.json</code> file here, or click to browse</div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                style={{ display: "none" }}
                onChange={e => handleFile(e.target.files?.[0])}
              />
            </div>

            <div className="pack-paste-block">
              <label htmlFor="pack-json-input">Or paste pack JSON directly</label>
              <textarea
                id="pack-json-input"
                rows={10}
                spellCheck={false}
                placeholder='{"schema": "vlt-pack/v1", "id": "...", "kind": "profile-effect", ...}'
                value={rawJson}
                onChange={e => setRawJson(e.target.value)}
              />
              <div className="modal-actions">
                <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!rawJson.trim()}
                  onClick={() => loadPackJson(rawJson)}
                >
                  Preview pack
                </button>
              </div>
            </div>
          </div>

          <div className="pack-bank-pane" hidden={Boolean(pack) || tab !== "bank"}>
            {banks.length > 0 && (
              <div className="pack-banks" role="group" aria-label="Your Style Banks">
                {banks.map(b => (
                  <span key={b.url} className={`pack-bank-chip${b.url === currentUrl ? " active" : ""}`}>
                    <button type="button" className="pack-bank-pick" aria-pressed={b.url === currentUrl} title={b.url} onClick={() => switchBank(b.url)}>
                      {bankLabel(b)}
                    </button>
                    <button type="button" className="pack-bank-forget" title="Remove from this list" aria-label={`Remove ${bankLabel(b)}`} onClick={() => forgetBank(b.url)}>
                      <Icon name="close" size={11} />
                    </button>
                  </span>
                ))}
                {!addingBank && (
                  <button type="button" className="btn-ghost pack-bank-add" onClick={() => { setAddingBank(true); setError(null); }}>+ Add a bank</button>
                )}
                <button type="button" className="btn-ghost pack-bank-sync" disabled={bankLoading || !currentUrl} onClick={() => loadBank(currentUrl, bankManifest)} title="Check this bank for new styles">
                  <Icon name="refresh" size={13} />
                  {bankLoading ? "Syncing…" : "Sync"}
                </button>
                <span className="pack-bank-note" role="status">{bankNote}</span>
              </div>
            )}

            {(addingBank || banks.length === 0) && (
              <form className="pack-bank-form" onSubmit={addBank}>
                <input
                  type="url"
                  placeholder="https://raw.githubusercontent.com/<user>/vlt-styles/main/manifest.json"
                  value={newUrl}
                  onChange={e => setNewUrl(e.target.value)}
                  aria-label="Style Bank manifest URL"
                />
                <button type="submit" className="btn-primary" disabled={bankLoading}>
                  {bankLoading ? "Loading…" : "Load bank"}
                </button>
                {addingBank && banks.length > 0 && (
                  <button type="button" className="btn-ghost" onClick={() => { setAddingBank(false); setNewUrl(""); setError(null); }}>Cancel</button>
                )}
              </form>
            )}

            {bankManifest ? (
              <>
                <div className="pack-bank-meta">
                  <strong>{bankManifest.name}</strong>
                  {bankManifest.description && <span>{bankManifest.description}</span>}
                </div>

                <div className="pack-bank-controls">
                  <div className="pack-bank-filters">
                    {BANK_FILTERS.map(f => (
                      <button
                        key={f.id}
                        type="button"
                        className={`pack-filter-chip${bankFilter === f.id ? " active" : ""}`}
                        onClick={() => setBankFilter(f.id)}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="search"
                    className="pack-bank-search"
                    placeholder="Filter by name, author, or tag…"
                    value={bankSearch}
                    onChange={e => setBankSearch(e.target.value)}
                    aria-label="Filter bank packs"
                  />
                  <span className="pack-bank-count" role="status">{bankCount}{bankCopy && ` · ${COPY_LABELS[bankCopy]}`}</span>
                </div>

                {filteredBankPacks.length === 0 ? (
                  <div className="pack-bank-empty">No packs match your filter.</div>
                ) : (
                  <div className="pack-bank-grid">
                    {filteredBankPacks.map(entry => (
                      <button
                        key={entry.id}
                        type="button"
                        data-entry-id={entry.id}
                        className={`pack-bank-item${loadingEntryId === entry.id ? " is-loading" : ""}`}
                        disabled={loadingEntryId === entry.id}
                        onClick={() => openBankEntry(entry)}
                        onPointerEnter={e => { if (e.pointerType !== "touch") playEntry(entry); }}
                        onPointerLeave={stopPlaying}
                      >
                        <span className="pack-bank-thumb">
                          {entry.preview
                            ? <img src={entry.preview} alt="" loading="lazy" />
                            : <PackStill item={entry} load={localEntryPack} placeholder={entry.kind === "theme" ? "Open to preview" : "Hover to preview"} />}
                          {playing?.id === entry.id && <PackCardPreview pack={playing.pack} themeVars={playingVars} />}
                        </span>
                        <div className="pack-bank-item-head">
                          <span className="pack-kind-badge">{KIND_LABELS[entry.kind]}</span>
                          {entry.version && <span className="pack-version">v{entry.version}</span>}
                          {entry.variants.length > 1 && (
                            <span className="pack-look-count" title={entry.variants.join(", ")}>{entry.variants.length} looks</span>
                          )}
                        </div>
                        <span className="pack-bank-item-name">{entry.name}</span>
                        {entry.hint && <div className="pack-bank-item-hint">{entry.hint}</div>}
                        <div className="pack-bank-item-foot">
                          {entry.tags.length > 0 && (
                            <div className="pack-tags">
                              {entry.tags.slice(0, 4).map(t => <span key={t} className="pack-tag">#{t}</span>)}
                            </div>
                          )}
                          {entry.author && <span className="pack-bank-item-author">by {entry.author}</span>}
                        </div>
                        {loadingEntryId === entry.id && <span className="pack-bank-item-loading">Loading…</span>}
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : (
              bankLoading ? <p className="pack-note">Loading the bank…</p> : banks.length === 0 && <p className="pack-note">
                Paste a <code>manifest.json</code> URL from a Vlt Style Bank repo to browse, preview, and install community effects, backgrounds, themes, and bundles.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
