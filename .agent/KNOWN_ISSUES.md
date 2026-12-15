# Known Issues

- Headless SwiftShader renders in slow motion: distances stay small in automated runs; use `window.__skyball` debug handle to inspect state.
- HTTPS on skyball.crushcode.site pending AutoSSL (do not touch).
- Cloud-sea texture repeat (14x) shows faint grid seams at grazing angles in far shots; acceptable, could be fixed with mirrored wrapping + larger tile.
- Obstacles still share some plain cylinders/boxes (tracked as RCI-107); ball skins remain simple canvas gradients (RCI-108).
