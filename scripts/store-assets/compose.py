"""Composite Play Store phone screenshots (1080x1920) from raw device captures.

python compose.py <shots dir> <fonts dir> <out dir>
"""
import os, sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont

SHOTS, FONTS, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(OUT, exist_ok=True)
W, H = 1080, 1920
STATUS_BAR = 100  # device px covered by the (non-demo-able) ColorOS status bar

BRAND = ((0x2f, 0x7c, 0xec), (0x12, 0x3f, 0x8f))   # heroFrom-ish -> heroTo
GRAPHITE = ((0x1b, 0x22, 0x30), (0x07, 0x09, 0x0d))

SLIDES = [
    ('01_home', 'Your whole semester,\nat a glance', 'GWA, attendance and today’s classes', BRAND),
    ('04_week', 'Your timetable,\nbeautifully laid out', 'Scan it in seconds, drag to edit', BRAND),
    ('02_grades', 'Always know\nyour GWA', '1.0 GWA, 4.0 or 5.0 GPA, or percent', BRAND),
    ('03_subject', 'See exactly\nwhere you stand', 'Fin shows what’s banked and what’s left', BRAND),
    ('06_tasks', 'Deadlines, sorted\nby urgency', 'With a built-in focus timer', BRAND),
    ('05_calendar', 'Exams, breaks and\ndeadlines in one place', 'Swipe through what’s coming up', BRAND),
    ('07_study', 'Flashcards that\nschedule themselves', 'FSRS-6 spaced repetition', BRAND),
    ('alt_dark_week', 'Light, dark\nor auto', 'Easy on the eyes after class', GRAPHITE),
]

def font(weight, size):
    return ImageFont.truetype(os.path.join(FONTS, f'{weight}', f'Nunito_{weight}.ttf'), size)

def gradient(top, bottom):
    g = Image.new('RGB', (1, H))
    for y in range(H):
        t = y / (H - 1)
        g.putpixel((0, y), tuple(round(top[i] + (bottom[i] - top[i]) * t) for i in range(3)))
    return g.resize((W, H))

def decorate(bg, light=True):
    # Two soft discs, echoing the app's hero band.
    over = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(over)
    a = 22 if light else 14
    d.ellipse((W - 330, -170, W + 230, 390), fill=(255, 255, 255, a))
    d.ellipse((-260, 300, 220, 780), fill=(255, 255, 255, a - 8))
    return Image.alpha_composite(bg.convert('RGBA'), over)

def clean_status_bar(shot):
    """Repaint the status bar from the first app row below it, column by column."""
    shot = shot.copy()
    row = shot.crop((0, STATUS_BAR + 4, shot.width, STATUS_BAR + 5))
    shot.paste(row.resize((shot.width, STATUS_BAR + 4)), (0, 0))
    return shot

def rounded(im, r):
    mask = Image.new('L', im.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, im.width - 1, im.height + r), r, fill=255)
    out = im.convert('RGBA')
    out.putalpha(mask)
    return out

def draw_centered(d, text, f, y, fill, spacing):
    lines = text.split('\n')
    for line in lines:
        w = d.textlength(line, font=f)
        d.text(((W - w) / 2, y), line, font=f, fill=fill)
        y += f.size + spacing
    return y

head_f, sub_f = font('900Black', 76), font('700Bold', 38)
for name, head, sub, colors in SLIDES:
    canvas = decorate(gradient(*colors), light=colors is BRAND)
    d = ImageDraw.Draw(canvas)
    y = draw_centered(d, head, head_f, 104, (255, 255, 255, 255), 6)
    y = draw_centered(d, sub, sub_f, y + 20, (255, 255, 255, 215), 0)

    shot = clean_status_bar(Image.open(os.path.join(SHOTS, name + '.png')).convert('RGB'))
    # Slides whose point sits low on the screen start further down, so the
    # bleed crop keeps it (the review card's answer buttons).
    offset = {'07_study': 330}.get(name, 0)
    if offset:
        shot = shot.crop((0, offset, shot.width, shot.height))
    sw = 860
    sh = round(shot.height * sw / shot.width)
    shot = rounded(shot.resize((sw, sh), Image.LANCZOS), 56)
    top = y + 64
    x = (W - sw) // 2

    shadow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle((x, top + 18, x + sw, top + sh), 56, fill=(4, 12, 40, 120))
    canvas = Image.alpha_composite(canvas, shadow.filter(ImageFilter.GaussianBlur(28)))
    # A thin light rim so the frame reads on both backgrounds.
    rim = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(rim).rounded_rectangle((x - 6, top - 6, x + sw + 6, top + sh + 60), 62, fill=(255, 255, 255, 60))
    canvas = Image.alpha_composite(canvas, rim)
    canvas.alpha_composite(shot, (x, top))

    idx = SLIDES.index((name, head, sub, colors)) + 1
    canvas.convert('RGB').save(os.path.join(OUT, f'{idx:02d}.png'), optimize=True)
    print(f'{idx:02d}.png <- {name}')
