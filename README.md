# vlt-ui

Shared UI components, live effects runtime, colour theme engine, rating utilities, and `vlt-pack/v1` + `vlt-bank/v1` style pack engine for Vlt apps (**FeedVlt**, **VidVlt**).

## Quick start

Needs React 18 or 19 and a bundler that compiles JSX from `node_modules`. Vite with `@vitejs/plugin-react` does this as is.

```bash
npm install github:Cotions/vlt-ui#v0.6.0
```

```jsx
import { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  CyberBackground, ProfileEffect, ProfileEffectMenu, RatingInput,
  applyTheme, getActiveTheme, resolveEffect, useEffectPrefs,
} from "vlt-ui";
import "vlt-ui/styles.css";

applyTheme(getActiveTheme());

function Profile() {
  const prefs = useEffectPrefs();
  const [rating, setRating] = useState(7);
  return (
    <section style={{ position: "relative", padding: 24, borderRadius: 14, color: "var(--text)" }}>
      <ProfileEffect effect={resolveEffect(prefs, "ada")} seed="Ada" avoidSelector=".identity" />
      <div className="identity" style={{ position: "relative", zIndex: 2, width: "fit-content" }}>
        <h1>Ada</h1>
        <RatingInput value={rating} onChange={setRating} />
      </div>
      <ProfileEffectMenu artistKey="ada" prefs={prefs} />
    </section>
  );
}

createRoot(document.getElementById("root")).render(
  <>
    <CyberBackground />
    <Profile />
  </>,
);
```

No backend is needed: themes, effects and backgrounds are kept in `localStorage`.

- `ProfileEffect` fills its nearest positioned ancestor. Give that element `position: relative`, and give the content above the effect a `z-index` of 2. `avoidSelector` names the content that effects should keep clear of.
- `CyberBackground` sits at `z-index: -1`, so leave `#root` and other full-page wrappers without a background of their own.
- The components render in the browser only. Server rendering (Next.js and similar) is not supported.

## Styling

`vlt-ui/styles.css` is all of these:

| File | What it holds |
| --- | --- |
| `vlt-ui/styles/tokens.css` | Default custom properties: `--bg`, `--surface`, `--text`, `--accent`, `--fs-sm`, ... |
| `vlt-ui/styles/controls.css` | Buttons, fields and dialog chrome inside vlt-ui's own windows |
| `vlt-ui/styles/effects.css` | Every component except `PackImportModal` |
| `vlt-ui/styles/pack.css` | `PackImportModal` and the Style Packs bar |

To restyle, set the properties on `:root`. The defaults have zero specificity, so yours win in any load order:

```css
:root { --bg: #101014; --surface: #18181f; --display: "Inter", sans-serif; }
```

The names are short, so check for clashes first. If your app already uses `--border` or `--text` for something that is not a plain colour, the components will pick it up.

An app that has its own `.btn-primary`, `.modal`, `.msg` and so on can skip `controls.css` and load the others after its own stylesheet.

Two more properties are optional: `--cyber-rain-opacity` (default `0.32`) and `--star-outline` (default `--edge`).

## Exports

- `vlt-ui` — All components and library utilities
- `vlt-ui/theme` — Colour theme presets, WCAG contrast derivation, and configurable storage
- `vlt-ui/pack` — `vlt-pack/v1` & `vlt-bank/v1` validation, export, ID resolution, and download helpers
- `vlt-ui/pack/install` — `installPack`: saves a pack to the user's styles without switching anything on
- `vlt-ui/effects` — Profile effects & app backgrounds store (`configureProfileEffects`, `createHttpEffectsApi`, `useEffectPrefs`, ...)
- `vlt-ui/effects/builtins` — Built-in profile effects, app backgrounds, starter templates, and AI prompts
- `vlt-ui/rating` — 1–10 half-star rating helpers, band validation, sorting, and filtering
- `vlt-ui/styles.css` — All styles (see [Styling](#styling) for the separate files)

## Configuration

Optional. Call once at startup, before mounting any component, to choose the storage keys and to sync effects with a backend:

```js
import { configureThemeStorage, configureProfileEffects, createHttpEffectsApi } from "vlt-ui";

configureThemeStorage({ activeKey: "fv:theme", customKey: "fv:themes" });
configureProfileEffects({
  storageKey: "fv:profile-effects",
  eventName: "fv:profile-effects",
  api: createHttpEffectsApi({ baseUrl: "/api/profile-effects", headers: { "X-FeedVlt": "1" } }),
});
```

`api` can also be an object of your own with `get`, `patch`, `saveCustomEffect`, `deleteCustomEffect`, `saveCustomBackground` and `deleteCustomBackground`. Add `agentPath` to it to show the Studio's "Copy agent URL" button; `createHttpEffectsApi` sets it to `<baseUrl>/agent`.

### Style packs

`PackImportModal` browses Style Banks and installs packs. Installing only adds a pack to the user's styles; no theme, background or effect is switched on. The panel shown afterwards lets them use it on one creator, as the app background, for every creator, or as the app theme.

```jsx
<PackImportModal
  existingIds={existingIds}          // { themes, backgrounds, effects }: Sets of installed ids
  loadCreators={loadCreators}        // async () => [{ key, name }]; leave out to hide "Use on a creator"
  entityLabel="creator"
  onChange={refresh}                 // after an install, or when the app theme changed
  onClose={close}
/>
```

`installPack(pack, { collisionMode })` from `vlt-ui/pack/install` does the same without the window and returns what it saved as `{ theme?, background?, profileEffect? }`.

The saved banks are kept under `vlt:pack-bank-urls` and the open one under `vlt:pack-bank-url`; pass `bankStorageKey` to change both.

#### Banks kept on the user's computer

A bank can be downloaded once and kept (in IndexedDB). It needs two things in its `manifest.json`: a `hash` on every entry, `packHash(pack)` from `vlt-ui/pack`, and `packsUrl`, the address of one file with every pack in it (`{ "packs": [...] }`). Then:

- The first visit downloads the manifest and that one file.
- Later visits download the manifest, and only the packs whose `hash` is new. With more than 10 new ones they take the single file again.
- **Sync** does the same check while the bank is open, and says what it found.
- Without a connection the kept copy is shown.
- Every card shows a picture of its pack, made from the kept copy.

A bank without these still works: each pack is downloaded when its card is hovered or opened, and has no picture until then unless its entry lists a `preview` image.

#### Several looks in one pack

A pack can hold variations of one style (day, night, rain, ...). They share one card in the bank, and its page has a button for each. Add `variants` next to `payload`:

```json
"variants": [
  { "id": "day", "name": "Day" },
  { "id": "night", "name": "Night", "payload": { "theme": { "base": "#5b6fb5" } } }
]
```

The first is the pack as it is, so older versions show that one. Each other look lists only what differs, and its code starts with `const VARIANT = "<id>";`. `packVariant(pack, id)` from `vlt-ui/pack` returns one look as a normal pack, which installs next to the others. In a bank's manifest, `"variants": ["Day", "Night"]` on the entry puts "2 looks" on its card.

### One creator's style

`ProfileEffectMenu` is the sparkle button on a creator's card. It opens a window with every effect to search and preview, and the creator's own colour. Pass `name` for its title. Each card shows a still of its effect, which plays on hover. A pick applies at once, and "Undo changes" puts back what they had when it was opened.

#### Their own colour

The same window sets a colour for its creator. It is stored next to their effect, as `prefs.colors[key] = { color, whole }`, and leaves the app theme alone. To show it:

```jsx
<section style={{ position: "relative", ...creatorCardStyle(prefs, "ada") }}>
  <ProfileEffect effect={resolveEffect(prefs, "ada")} seed="Ada" color={resolveCreatorColor(prefs, "ada")} />
```

With `whole` the complete effect is repainted in shades of that colour, including effects with fixed colours. Without it, only the parts an effect draws in the theme's colour change.

A backend stores it from the same PATCH as the effect: `{ "artist": key, "color": "#rrggbb", "color_whole": true }`, or `"color": null` to follow the app theme again. `effect` is left out of that request and must stay as it was.

### Upgrading from 0.4

- `ProfileEffectMenu` opens a window instead of a dropdown: drop `menuClassName`, `optionClassName` and the other class props, and pass `name` if you use `artistKey`. A `renderStudioAction` still uses the `pfx-option` classes.

### Upgrading from 0.2

- `PackImportModal` installs packs itself: remove your `onInstall` unless you need your own. If you keep one, it no longer gets `activate`, must not switch anything on, and must return what `installPack` returns.
- Pass `loadCreators` and `onChange`, and add `color` to `ProfileEffect` and `creatorCardStyle` to the card.
- A custom backend has to store `colors`, or a picked colour is lost on reload.

### Upgrading from 0.1

- Without an `api`, nothing is sent to a server. 0.1 called `/api/profile-effects`; pass `createHttpEffectsApi()` to keep that.
- `bankStorageKey` now defaults to `vlt:pack-bank-url`, not `fv:pack-bank-url`.
- Component styles moved into the package. Load `vlt-ui/styles/effects.css` and delete your copies.

## Development

```bash
npm test
npm run lint
```

## License

MIT — see [LICENSE](LICENSE).
