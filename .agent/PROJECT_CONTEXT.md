# Project Context — Sky Ball 3D

- **Stack:** Astro 5 (`astro build` → static `dist/`), TypeScript (strict, `astro/tsconfigs/strict`), Three.js `0.180` + addons (`EffectComposer`, `RoomEnvironment`, `RoundedBoxGeometry`).
- **Entry:** `src/pages/index.astro` (HUD/menu markup + CSS) → `src/games/sky-ball/SkyBallGame.ts` (orchestrator, `window.__skyball` debug handle).
- **Runtime:** procedural 3D only (no external GLB/textures, no network assets). All meshes/materials/textures generated in code at startup.
- **Deploy:** static `dist/` uploaded to cPanel docroots `public_html/skyball` (+ mirror `skyball.crushcode.site`); live at `http://skyball.crushcode.site`.
- **Tooling:** `npx tsc --noEmit`, `npm run build`; visual verification via headless Edge (CDP, SwiftShader) against `python -m http.server 43219` serving `dist/`.
- **Worlds:** `classic` (default) and `christmas` (seasonal), switchable from menu; `WorldMode` persisted in `skyball-save-v2`.
