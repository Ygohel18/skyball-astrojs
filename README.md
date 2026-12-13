# Sky Ball 3D

A browser-based 3D endless arcade game built with **AstroJS + Three.js + TypeScript**.
Roll a ball across floating platforms above the clouds, dodge obstacles, collect gems,
hit boost pads and checkpoints, and chase your best distance.

Live: https://skyball.crushcode.site

## Play

- **Desktop:** WASD / arrow keys to roll, `Space` to jump, `P` / `Esc` to pause, drag mouse to steer.
- **Mobile:** on-screen touch buttons (left/right/forward/back + JUMP), or drag to steer.

## Game modes

| Mode | Goal |
| --- | --- |
| Classic | Roll as far as possible without falling. |
| Time Challenge | Reach 1,200 m within 90 seconds. |
| Gem Rush | Collect 30 gems within 60 seconds. |
| Checkpoint | Reach each checkpoint flag before the clock runs out; falling returns you to the last flag. |

The course is **one continuous, flat, rectangular floating runway** — a single
`BoxGeometry` mesh of constant width (7 m) and uniform thickness, running straight
into the sky with no segments, joints, gaps, tapering or pitch. Its length is recycled
around the player beyond the fog so it never visibly ends. Gameplay sections (boost
pads, bounce pads, checkpoint arches, ice / crumbling / vanishing overlays, rotating
hubs) are flush surface details on that one runway; obstacles, collectibles, modes,
scoring and controls are unchanged. As you roll it
cycles through six **biomes** every 450 m — Sky Fields, Golden Dunes, Frost Peaks,
Jungle Canopy, Lava Ridge and Neon Night — each recoloring the sky, fog, cloud-sea,
track and sunlight, adding its own side props (cacti, snowy pines, palms, crystals…)
and favouring its own track sections (ice slides in the snow, crumbly rock in the
volcano, twisting sections in the jungle, vanishing light-track in the neon night).
Track sections include standard, narrow, moving, disappearing, bouncing, slippery,
rotating, breakable, checkpoint and boost tiles. Obstacles include rotating bars,
moving blocks, swinging hammers and barriers. Gems come in blue (1), purple (5) and
golden stars (10), with combo multipliers for chained pickups.

Progress (best scores, gem balance, unlocked ball skins, sound preferences) is stored
locally in `localStorage` via `ProgressManager`, behind a small interface so a backend
can replace it later.

## Develop

```bash
npm install
npm run dev      # astro dev
npm run build    # static build into dist/
npm run preview  # preview the production build
```

Requires Node >= 22.

## Architecture

```
src/
  pages/index.astro          Full-screen game shell + UI markup
  styles/game.css            Game-native UI (menus, HUD, touch controls)
  games/sky-ball/
    SkyBallGame.ts           Scene, game loop, game-state machine, modes, environment
    BallController.ts        Custom arcade physics + platform interaction
    PlatformGenerator.ts     Endless procedural course, obstacles, collectibles
    CameraController.ts      Smooth follow camera (drag yaw, boost FOV, shake)
    InputManager.ts          Keyboard + touch buttons + swipe steering
    UIManager.ts             Menus, HUD, skins shop, popups and banners
    AudioManager.ts          Procedural WebAudio music + SFX (no audio assets)
    ParticleManager.ts       Pooled particle bursts
    ProgressManager.ts       localStorage progression / skins
    types.ts                 Modes, skins, platform kinds, constants
```

Game states: `LOADING → MAIN_MENU → PLAYING ⇄ PAUSED → FALLING → GAME_OVER`.

## Deploy

Static output. Build with `npm run build` and serve `dist/` from any static host
(a `.htaccess` for Apache/cPanel is included in `public/`).
