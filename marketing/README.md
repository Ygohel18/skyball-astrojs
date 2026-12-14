# Sky Ball — Virality Skills Run (roblox-thumbnails + roblox-ui-packs)

Installed from https://github.com/Intelfy-Co/virality-skills (both skills, v0.8.0, MIT) and run against Sky Ball 3D.

## Niche findings (Intelfy free API, 24 top / 12 bottom, searches: ball, race, speed)

- Ball-specific winners (Blade Ball, Death Ball, Crazy 8 Ball, Anime Ball Fights): **one huge glossy ball close-up, zero text, simple bright background**.
- Recurring top patterns: mid-action near-miss/jump moments, a clear **threat** (sword/ghost, monster), progression splits (+1 vs +1M, NOOB → LV 99).
- Speed-*simulator* tops are number/text-heavy; the skill's evidence base (7,882 games) says top-10% games avoid the genre word on the image (2.0% vs 12.9% bottom) and favor posed 3D renders over screenshots (64% vs 14%). For a ball runner we followed the ball-specific pattern: **no text, one huge ball, bright sky**.
- Bottom group: dim/raw chase-cam screenshots, small off-center subjects, cluttered numbers — avoided.

## Deliverables here

- `briefs.json` — 8 thumbnail briefs (16:9) + 3 icon briefs (1:1), ready to generate.
- `prompts-full.txt` — fully expanded prompts (dry-run output).
- `captures/` — HUD-cropped in-game captures used as style references.
- `generated/` — clean 1920×1080 engine renders captured with HUD hidden (hero orbit ×2, runway ×2), `contact-sheet.jpg`, and a 512×512 `icon-ball-closeup.png` crop.
- `thumbnail-references/` — competitor references for pattern learning only (gitignored; other creators' work — do not publish).
- `ui-picker/` — roblox-ui-packs bundled picker output (gitignored assets).

## Regenerating with real AI images later

The built-in image generator on this machine has no credits, so AI generation was blocked. To generate the briefs as posed renders:

1. Get a Gemini API key at https://aistudio.google.com/apikey and set it in your own shell: `GEMINI_API_KEY=...` (never commit it).
2. Run: `python ~/.claude/skills/roblox-thumbnails/scripts/generate_images.py marketing/briefs.json --out marketing/generated`
3. Review each at full size, fix briefs (not just seeds), shrink keepers to ~300px to check readability, then export 1920×1080 JPG / 512×512 PNG (script handles `upload/` when Pillow is present).
