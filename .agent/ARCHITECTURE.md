# Architecture — 3D Asset Pipeline

```
AssetFactory (src/games/sky-ball/AssetFactory.ts)
  ├─ material cache  (mat(key, create))  + deterministic canvas PBR textures
  ├─ geometry cache  (geo(key, create))
  ├─ environment builders: buildTree, buildIslandBase, buildCastle, buildStoneArch,
  │                        buildProp, buildBouncePad
  └─ Christmas builders:   buildSnowman, buildDecoratedTree, buildCabin, buildGiftBox,
                           buildCandyCane, buildSnowflakeObstacle, buildIceBarrier,
                           buildIceBall/Snowball, buildIceSpikes, buildStarGeo

SkyBallGame (SkyBallGame.ts)
  ├─ buildSkyDome()  (gradient shader, sun glow sprite, day/night uniforms)
  ├─ buildSea()      (cloud-sea plane)
  ├─ buildEnvironment()         (clouds, classic islands, mountains, balloons, blimp)
  ├─ buildChristmasEnvironment()(snow islands, stars, moon)
  ├─ skinMaterial(id)           (ball canvas textures, Physically based)
  └─ updateEnvironment()        (recycling, bobbing, day/night biome lerp)

PlatformGenerator (PlatformGenerator.ts)
  ├─ single continuous runway BoxGeometry(7, 0.9, 400) + rails/glow trims (themed)
  ├─ per-platform overlays (ice, bounce pad, chevrons, breakable planks, vanishing tile, checkpoint arch)
  ├─ addObstacle()   (8 kinds × classic/Christmas visual variants; collision preserved)
  └─ addCollectible()(gems/coin/star/shield/lightning/key/candy/gift)

Christmas/ controllers: DayNightController, SnowfallSystem, AuroraController, SantaFlybyController
```

## Invariants (do not break)
- Runway is ONE continuous mesh; `setTheme()` only swaps textures/colors; platform spawn cadence is gameplay-only (nothing visible per segment).
- Obstacle contract: `pivot`, `head`, `len`, `localZ` fields drive animation/collision (`collideObstacles`). Visual dimensions stay inside collision bounds.
- Collectibles rotate/bob via `mesh.rotation.y` / `mesh.position.y`; `mesh` is any `Object3D`.
- `windowGlowMat()` must return the shared cached material (its `emissiveIntensity` is driven by day/night).
- Classic mode logic stays untouched; Christmas is an additive branch (`worldMode === 'christmas'`).
