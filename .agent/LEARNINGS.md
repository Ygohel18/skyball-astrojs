# Project Learnings

- **[2026-12-14]**: `PlatformGenerator` collision depends on `Obstacle.head/len/localZ` and pivot animation; refactor visuals inside `addObstacle` without changing those contracts.
- **[2026-12-14]**: `SkyBallGame.windowGlowMat()` is a shared cached material whose `emissiveIntensity` is updated every frame in `applyDayNight` — never clone it per cabin.
- **[2026-12-14]**: Headless SwiftShader runs the game slow (low FPS), so time-based phases should be forced via `window.__skyball`; real-time waits are unreliable.
- **[2026-12-15]**: Material count matters for compile time in SwiftShader — reuse cached materials via `AssetFactory.mat()` and a small shared palette.
- **[2026-12-15]**: The "AI-generated" look came mainly from flat primitive geometry + random-noise canvases + washed-out lighting. Seeded, structured canvas textures (tiles, planks, shingles, strata) + rounded/bevelled or lathed/extruded silhouettes + layer stacking (trunk→branches→canopy puffs→highlights) produce a handcrafted read without external assets.
- **[2026-12-15]**: Large single `edit` payloads can hit output-length limits; split big builder insertions into multiple edits (Part A materials / Part B classic builders / Part C Christmas builders).
- **[2026-12-15]**: RoundedBoxGeometry import path in this Three version is `three/addons/geometries/RoundedBoxGeometry.js` and works in Astro/Vite builds.
- **[2026-12-15]**: Runway `setTheme` only swaps maps/colors; keep top texture repeat `(1, 80)` and 256px height-agnostic layout so tile seams stay continuous at 400m.
- **[2026-12-15]**: In `PlatformGenerator.addObstacle`, visual rigs can be rebuilt freely only if the original collision anchors stay in place: `pivot.position.x` bounds, `pivot.position.z`/`o.localZ`, `o.len`, `o.head` (as `head` group or first child whose world position is read), and hammer/crane head world positions at local `(0,-1.65,0)`.
- **[2026-12-15]**: For ball skins, roughness maps must use `THREE.NoColorSpace` with material `roughness: 1` so the map value directly encodes target roughness; seamless horizontal wrap needs integer sine cycles in `ribbonWave` (u=0 and u=1 must match).
- **[2026-12-15]**: In headless CDP showcase scripts, interpolate theme strings into the evaluated closure string (not into a function defined elsewhere), and clear previously added fake platforms/collectibles from `course.obstacles`/`course.collectibles` between shots to avoid stale meshes polluting frames.
