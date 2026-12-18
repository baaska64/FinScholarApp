"""Play Store feature graphic, 1024x500.  python feature.py <repo> <out.png>"""
import os, sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont

REPO, OUT = sys.argv[1], sys.argv[2]
W, H = 1024, 500
FONTS = os.path.join(REPO, 'node_modules', '@expo-google-fonts', 'nunito')
font = lambda w, s: ImageFont.truetype(os.path.join(FONTS, w, f'Nunito_{w}.ttf'), s)

# Diagonal brand gradient: #3991f6 (icon azure) -> #123f8f (heroTo).
a, b = (0x39, 0x91, 0xf6), (0x12, 0x3f, 0x8f)
g = Image.new('RGB', (W, H))
px = g.load()
for y in range(H):
    for x in range(W):
        t = min(1, max(0, (x / W) * 0.65 + (y / H) * 0.35))
        px[x, y] = tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))
canvas = g.convert('RGBA')

over = Image.new('RGBA', (W, H), (0, 0, 0, 0))
d = ImageDraw.Draw(over)
d.ellipse((640, -120, 1120, 360), fill=(255, 255, 255, 26))   # halo behind Fin
d.ellipse((-140, 330, 200, 670), fill=(255, 255, 255, 16))
d.ellipse((860, 380, 1000, 520), fill=(255, 255, 255, 14))
canvas = Image.alpha_composite(canvas, over)

# Fin: the on-model hero, with a soft ground shadow.
fin = Image.open(os.path.join(REPO, 'assets', 'images', 'fin-hero-2d.png')).convert('RGBA')
fh = 430
fin = fin.resize((fh, fh), Image.LANCZOS)
fx, fy = W - fh - 30, H - fh + 6
shadow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
ImageDraw.Draw(shadow).ellipse((fx + 120, H - 42, fx + fh - 110, H - 8), fill=(4, 14, 50, 90))
canvas = Image.alpha_composite(canvas, shadow.filter(ImageFilter.GaussianBlur(10)))
canvas.alpha_composite(fin, (fx, fy))

d = ImageDraw.Draw(canvas)
x0 = 64
d.text((x0, 92), 'FinScholar', font=font('900Black', 92), fill='white')
sub = font('700Bold', 31)
d.text((x0 + 4, 214), 'Grades, schedules & study', font=sub, fill=(255, 255, 255, 235))
d.text((x0 + 4, 254), 'in one calm, offline-first app', font=sub, fill=(255, 255, 255, 235))

pill_f = font('800ExtraBold', 21)
# Translucent fills must be composited: drawing them straight onto the RGBA
# canvas replaces pixels instead of blending.
pills = Image.new('RGBA', (W, H), (0, 0, 0, 0))
pd = ImageDraw.Draw(pills)
x, y, spots = x0, 338, []
for label in ('GWA & GPA', 'Timetable scan', 'Flashcards'):
    w = d.textlength(label, font=pill_f) + 36
    pd.rounded_rectangle((x, y, x + w, y + 46), 23, fill=(255, 255, 255, 46), outline=(255, 255, 255, 110), width=2)
    spots.append((x + 18, y + 9, label))
    x += w + 12
canvas = Image.alpha_composite(canvas, pills)
d = ImageDraw.Draw(canvas)
for tx, ty, label in spots:
    d.text((tx, ty), label, font=pill_f, fill='white')

canvas.convert('RGB').save(OUT, optimize=True)
print('saved', OUT, canvas.size)
