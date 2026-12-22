# vlt-ui

Shared UI components, live effects runtime, colour theme engine, rating utilities, and `vlt-pack/v1` + `vlt-bank/v1` style pack engine for Vlt apps (**FeedVlt**, **VidVlt**).

## Quick start

Needs React 18 or 19 and a bundler that compiles JSX from `node_modules`. Vite with `@vitejs/plugin-react` does this as is.

```bash
npm install github:Cotions/vlt-ui#v0.2.0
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

`PackImportModal` remembers the Style Bank URL under `vlt:pack-bank-url`; pass `bankStorageKey` to change that.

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
