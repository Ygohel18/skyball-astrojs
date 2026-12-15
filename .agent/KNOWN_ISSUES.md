# Known Issues

- Headless SwiftShader renders in slow motion: distances stay small in automated runs; use `window.__skyball` debug handle to inspect state.
- HTTPS on skyball.crushcode.site pending AutoSSL (do not touch).
- Cloud-sea texture repeat (14x) shows faint grid seams at grazing angles in far shots; acceptable, could be fixed with mirrored wrapping + larger tile.
- Christmas ice barrier remains intentionally translucent and reads low-contrast against bright snow/sky from far distance even after contrast boost; acceptable within the frost-gate look, monitor in RCI-110 sweep.
- Cached skin materials are created lazily per skin via `previewSkin`/shop previews; SwiftShader CDP runs that visit all skins increase one-time texture generation cost (11 skins × up to 3 canvas maps). Fine on real GPU, keep texture sizes capped if skins grow.
