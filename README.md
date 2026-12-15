# vlt-ui

Shared UI components, live effects runtime, colour theme engine, rating utilities, and `vlt-pack/v1` + `vlt-bank/v1` style pack engine for Vlt apps (**FeedVlt**, **VidVlt**).

## Exports

- `vlt-ui` — All components and library utilities
- `vlt-ui/theme` — Colour theme presets, WCAG contrast derivation, and configurable storage
- `vlt-ui/pack` — `vlt-pack/v1` & `vlt-bank/v1` validation, export, ID resolution, and download helpers
- `vlt-ui/effects` — Profile effects & app backgrounds store (`configureProfileEffects`, `createHttpEffectsApi`, `useEffectPrefs`, ...)
- `vlt-ui/effects/builtins` — Built-in profile effects, app backgrounds, starter templates, and AI prompts
- `vlt-ui/rating` — 1–10 half-star rating helpers, band validation, sorting, and filtering
- `vlt-ui/styles/pack.css` — Styles for `PackImportModal` and the Style Packs bar

## Configuration in host apps

Call once at app startup (before mounting effects/theme UI):

```js
import { configureThemeStorage, configureProfileEffects, createHttpEffectsApi } from "vlt-ui";

configureThemeStorage({ activeKey: "fv:theme", customKey: "fv:themes" });
configureProfileEffects({
  storageKey: "fv:profile-effects",
  eventName: "fv:profile-effects",
  api: createHttpEffectsApi({ baseUrl: "/api/profile-effects", headers: { "X-FeedVlt": "1" } }),
});
```

## Development

```bash
npm test
npm run lint
```
