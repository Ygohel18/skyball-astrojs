# Coding Standards (observed)

- TypeScript strict; no `any`; imports use `three/addons/...` for addon modules.
- Materials & geometries cached through `AssetFactory.mat()` / `.geo()` to bound GPU memory.
- Deterministic texture generation: use seeded PRNG (`mulberry32`) instead of `Math.random()` so procedural art is stable between runs.
- Canvas textures: `colorSpace = SRGBColorSpace`, `anisotropy = 8`, wrap repeat where tiled.
- Style: Standard Stylized 3D — smooth rounded/beveled silhouettes (`RoundedBoxGeometry`, lathe/extrude, ruffle cones), PBR `MeshStandardMaterial`/`MeshPhysicalMaterial` with procedural albedo/bump maps, crisp emissive accents. No flat-shaded low-poly, no external URLs.
- Palette: clear value contrast, warm sun + cool ambient, limited accent hues (coral, amber, emerald, ice-cyan, violet).
- Keep public builder signatures backward compatible; add optional params at the end.
- No per-frame allocations in hot paths (`update`, `tick`).
