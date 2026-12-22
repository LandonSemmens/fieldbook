"""Draws made-up-sheet.jpg: a phone photo of a filled-in day sheet. Every person is invented.

    python packages/ui/test/fixtures/make_sheet.py
"""
import random
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

random.seed(7)
HERE = Path(__file__).parent
W, H = 2000, 1500
INK, PEN = (52, 52, 56), (34, 48, 112)
COLS = [70, 290, 610, 970, 1240, 1520, 1930]
HEADS = ["Time", "Name", "Address", "Phone", "Sponsor", "Notes"]
SLOTS = ["12pm-3pm", "3pm-4pm", "4pm-5pm", "5pm-6pm", "6pm-7pm", "7pm-8pm", "8pm-9pm"]
# printed row -> time over the label, name, address, phone, sponsor, notes
ROWS = {
    0: ("", "Walt Hensley", "114 Juniper St", "251-555-0181", "Pos", "red Ford truck"),
    2: ("3:30", "Andrea Fuller", "908 Magnolia Ct", "251-555-0177", "Kim Fuller sis.", "blue Mazda"),
    3: ("", "Priya / Dev Nair", "2 Harbor Pt", "251-555-0182", "Walt", "CB Monday"),
    5: ("", "Joan Birdsong", "77 Orchard Ln", "555-0183", "church", ""),
    6: ("5:30", "Curtis Yates", "Waffle Barn", "251-555-0184", "Pos", "gray Honda"),
    8: ("", "IDK", "640 Mill Pond Rd", "251-555-0185", "Joan B", "white house"),
    9: ("", "Lorna Quick", "19 Spruce Ct", "251-555-0186", "", "new baby"),
    12: ("", "Sam Oduya", "3301 Vine St", "251-555-0187", "Pos", "wants $25k"),
}


def font(name, size):
    return ImageFont.truetype(f"C:/Windows/Fonts/{name}", size)


page = Image.new("RGB", (W, H), (247, 246, 241))
d = ImageDraw.Draw(page)
top, head, row = 90, 70, 92
for c, h in zip(COLS, HEADS):
    d.text((c + 12, top + 14), h, font=font("arialbd.ttf", 32), fill=INK)
ys = [top, top + head] + [top + head + row * (i + 1) for i in range(14)]
for i in range(14):
    d.text((COLS[0] + 12, ys[i + 1] + 26), SLOTS[i // 2], font=font("arial.ttf", 32), fill=INK)
for y in ys:
    d.line([(COLS[0], y), (COLS[-1], y)], fill=INK, width=4)
for x in COLS:
    d.line([(x, ys[0]), (x, ys[-1])], fill=INK, width=4)


def write(text, x, y, width, size=44):
    f = font("Inkfree.ttf", size)
    while f.getlength(text) > width and size > 26:
        size -= 2
        f = font("Inkfree.ttf", size)
    layer = Image.new("L", (int(f.getlength(text)) + 40, 90), 0)
    ImageDraw.Draw(layer).text((12, 10), text, font=f, fill=255, stroke_width=1)
    layer = layer.rotate(random.uniform(-1.6, 1.6), resample=Image.BICUBIC)
    page.paste(PEN, (int(x), int(y + random.uniform(-5, 5))), layer)


for i, cells in ROWS.items():
    y = ys[i + 1] + 14
    if cells[0]:
        write(cells[0], COLS[0] + 130, y - 14, 90, 34)
    for c in range(1, 6):
        if cells[c]:
            write(cells[c], COLS[c] + 2, y, COLS[c + 1] - COLS[c] - 24)

# On a desk, a little crooked, with uneven light: like a phone photo.
photo = Image.new("RGB", (2400, 1800), (118, 92, 70))


def coeffs(src, dst):
    import numpy as np

    a = []
    for (x, y), (u, v) in zip(dst, src):
        a += [[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]]
    return np.linalg.solve(np.array(a, float), np.array(src, float).reshape(8))


dst = [(170, 130), (2260, 180), (2230, 1690), (120, 1650)]
co = coeffs([(0, 0), (W, 0), (W, H), (0, H)], dst)
warped = page.transform(photo.size, Image.PERSPECTIVE, co, Image.BICUBIC)
mask = Image.new("L", page.size, 255).transform(photo.size, Image.PERSPECTIVE, co, Image.BICUBIC)
photo.paste(warped, (0, 0), mask)
light = Image.linear_gradient("L").resize(photo.size).rotate(90).point(lambda v: 205 + v * 50 // 255)
photo = Image.composite(photo, Image.new("RGB", photo.size, (40, 34, 30)), light).filter(ImageFilter.GaussianBlur(0.8))
photo.save(HERE / "made-up-sheet.jpg", quality=82)
