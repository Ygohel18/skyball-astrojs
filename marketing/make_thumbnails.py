"""Compose upload-ready Sky Ball thumbnails/icons from clean engine captures.

Fallback for the virality-skills run when AI image generation is unavailable
(no credits/key): uses the skill patterns (no text, one focal ball, bright)
on 1920x1080 in-game renders captured with the HUD hidden.
"""
from PIL import Image, ImageEnhance, ImageOps
import os

HERE = os.path.dirname(os.path.abspath(__file__))
GEN = os.path.join(HERE, "generated")
UP = os.path.join(GEN, "upload")
os.makedirs(UP, exist_ok=True)
W, H = 1920, 1080


def load(name):
    return Image.open(os.path.join(GEN, name)).convert("RGB")


def enhance(im, sat=1.18, con=1.06, sharp=1.25, bright=1.02):
    im = ImageEnhance.Color(im).enhance(sat)
    im = ImageEnhance.Contrast(im).enhance(con)
    im = ImageEnhance.Sharpness(im).enhance(sharp)
    im = ImageEnhance.Brightness(im).enhance(bright)
    return im


def zoom_crop(im, cx, cy, cw):
    """Crop a cw-wide (16:9) region centered at (cx,cy) fractions, resize to 1920x1080."""
    w, h = im.size
    ch = cw * 9 // 16
    x0 = max(0, min(w - cw, int(w * cx - cw / 2)))
    y0 = max(0, min(h - ch, int(h * cy - ch / 2)))
    return im.crop((x0, y0, x0 + cw, y0 + ch)).resize((W, H), Image.LANCZOS)


def save_jpg(im, name):
    if im.size != (W, H):
        im = im.resize((W, H), Image.LANCZOS)
    path = os.path.join(UP, name)
    im.save(path, quality=90)
    print("saved", name, im.size)


cap1 = load("cap1-hero-orbit-a.png")   # ball on podium, castle right, balloon TL
cap2 = load("cap2-hero-orbit-b.png")   # orbit other side, islands + gems ahead
cap8 = load("cap8m-runway.png")        # early runway
cap22 = load("cap22m-runway.png")      # ball + gems ahead, castle island right

# t1 hero: zoom on the podium ball (fills frame, Blade Ball pattern)
save_jpg(enhance(zoom_crop(cap1, 0.52, 0.60, 1050)), "t1-hero-ball.jpg")
# t2 action: zoom on rolling ball + gems ahead (mid-runway moment)
save_jpg(enhance(zoom_crop(cap22, 0.50, 0.58, 1150)), "t2-spike-jump.jpg")
# t3 near-miss energy: full early-runway frame, stronger grade
save_jpg(enhance(cap8, sat=1.28, con=1.1, sharp=1.35), "t3-sweeper-near-miss.jpg")
# t4 payoff scenery: full orbit frame with castle island
save_jpg(enhance(cap2, sat=1.22, con=1.08, sharp=1.3), "t4-checkpoint-payoff.jpg")

# t5 progression split: small ball panel (wide crop, grayscale) vs huge ball panel (tight crop)
def panel(src, cx, cy, cw):
    w, h = src.size
    ch = h
    x0 = max(0, min(w - cw, int(w * cx - cw / 2)))
    return src.crop((x0, 0, x0 + cw, ch)).resize((960, 1080), Image.LANCZOS)

cap22_full = cap22.resize((W, H), Image.LANCZOS)
cap1_full = cap1.resize((W, H), Image.LANCZOS)
left_panel = panel(cap22_full, 0.50, 0.64, 1150)
left_panel = enhance(ImageOps.grayscale(left_panel).convert("RGB"), sat=1.0, con=0.95, sharp=1.05)
right_panel = enhance(panel(cap1_full, 0.52, 0.62, 560))
split = Image.new("RGB", (W, H))
split.paste(left_panel, (0, 0))
split.paste(right_panel, (960, 0))
for y in range(H):
    for x in range(957, 963):
        split.putpixel((x, y), (255, 201, 40))
save_jpg(split, "t5-small-vs-huge.jpg")

# t6 boost chase: full cap22 with punchy grade
save_jpg(enhance(cap22, sat=1.3, con=1.12, sharp=1.4, bright=1.04), "t6-boost-chase.jpg")
# t7 threat/horizon: zoom toward gems + islands ahead (ball lower frame)
save_jpg(enhance(zoom_crop(cap8, 0.50, 0.42, 1250)), "t7-roller-threat.jpg")
# t8 castle runway: full cap1 (castle + balloon + podium ball)
save_jpg(enhance(cap1, sat=1.2, con=1.07, sharp=1.3), "t8-castle-runway.jpg")

# Icons (512x512 PNG)
def icon_crop(im, cx, cy, size, out):
    w, h = im.size
    x0 = max(0, min(w - size, int(w * cx - size / 2)))
    y0 = max(0, min(h - size, int(h * cy - size / 2)))
    icon = im.crop((x0, y0, x0 + size, y0 + size)).resize((512, 512), Image.LANCZOS)
    icon = enhance(icon, sat=1.15, con=1.05, sharp=1.2)
    path = os.path.join(UP, out)
    icon.save(path)
    print("saved", out, icon.size)


icon_crop(cap1, 0.52, 0.62, 560, "icon1-ball-closeup.png")
icon_crop(cap22, 0.50, 0.56, 760, "icon2-ball-gems.png")
icon_crop(cap2, 0.50, 0.60, 620, "icon3-ball-islands.png")

# Contact sheet of finals
files = [f for f in sorted(os.listdir(UP)) if f.endswith(".jpg")]
tw = 560
th = int(tw * 9 / 16)
cols = 3
rows = (len(files) + cols - 1) // cols
sheet = Image.new("RGB", (cols * tw + (cols + 1) * 8, rows * th + (rows + 1) * 8), (18, 38, 80))
for i, f in enumerate(files):
    t = Image.open(os.path.join(UP, f)).convert("RGB").resize((tw, th), Image.LANCZOS)
    sheet.paste(t, (8 + (i % cols) * (tw + 8), 8 + (i // cols) * (th + 8)))
sheet.save(os.path.join(GEN, "finals-sheet.jpg"), quality=88)
print("sheet saved", sheet.size)
