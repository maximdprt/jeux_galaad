"""Range les PNG du dossier « Atlas visuel » dans une seule texture pour src/fx/sprites.js.
Usage : python3 scripts/atlas-effets.py <dossier Gravipoulpe>
Départs (06-Sprites/*-A) : 8 vues 256×120 par ligne. Impacts (*-C) : carrés de 128. Puis les formes des passifs."""
import sys, math
from PIL import Image, ImageDraw, ImageFilter
src = sys.argv[1]
ORDER = ['Dauphins', 'Manta', 'Espadon', 'Requin', 'Homard', 'Resonance', 'Anguille', 'Eclipse', 'Hippocampe']  # identifiants 0 1 2 5 6 7 8 9 10
W, H = 2048, 2048
out = Image.new('RGBA', (W, H), (0, 0, 0, 0))
cell = lambda im, i, w, h: im.crop((i % 4 * w, i // 4 * h, i % 4 * w + w, i // 4 * h + h))
def small(im, size):  # réduction en alpha prémultiplié, sans frange sombre
    return im.convert('RGBa').resize(size, Image.LANCZOS).convert('RGBA')
for r, name in enumerate(ORDER):
    a = Image.open(f'{src}/06-Sprites/{name}-A.png').convert('RGBA'); c = Image.open(f'{src}/06-Sprites/{name}-C.png').convert('RGBA')
    for i in range(8):
        out.paste(small(cell(a, i, 512, 240), (252, 118)), (i * 256 + 2, r * 120 + 1))
        k = r * 8 + i
        out.paste(small(cell(c, i, 512, 240).crop((136, 0, 376, 240)), (124, 124)), (k % 16 * 128 + 2, 1080 + k // 16 * 128 + 2))
S, k4 = 128, 4
def icon(n, draw, glow=5):
    im = Image.new('L', (S * k4, S * k4)); draw(ImageDraw.Draw(im), S * k4 / 2, S * k4 / 2)
    soft = im.filter(ImageFilter.GaussianBlur(glow * k4)).resize((S, S), Image.LANCZOS); hard = im.resize((S, S), Image.LANCZOS)
    alpha = Image.composite(Image.new('L', (S, S), 255), soft.point(lambda v: int(v * .75)), hard)
    rgba = Image.merge('RGBA', [Image.new('L', (S, S), 255)] * 3 + [alpha]); out.paste(rgba, (n * S, 1080 + 5 * 128))
w = 5 * k4
icon(0, lambda d, x, y: d.ellipse([x - 150, y - 150, x + 150, y + 150], outline=255, width=w + 10))
icon(1, lambda d, x, y: (d.ellipse([x - 130, y - 130, x + 130, y + 130], fill=255)))
icon(2, lambda d, x, y: d.line([(x + 190 * math.cos(math.radians(60 * i)), y + 190 * math.sin(math.radians(60 * i))) for i in range(8)], fill=255, width=w + 16, joint='curve'))
icon(3, lambda d, x, y: (d.ellipse([x - 160, y - 160, x + 160, y + 160], outline=255, width=w + 8), d.rectangle([x - 90, y - 18, x + 90, y + 18], fill=255), d.rectangle([x - 18, y - 90, x + 18, y + 90], fill=255)))
icon(4, lambda d, x, y: d.polygon([(x + 60, y - 200), (x - 110, y + 30), (x - 10, y + 30), (x - 70, y + 200), (x + 110, y - 50), (x + 10, y - 50)], fill=255))
icon(5, lambda d, x, y: d.ellipse([x - 200, y - 200, x + 200, y + 200], outline=255, width=5 * k4))
icon(6, lambda d, x, y: d.ellipse([x - 60, y - 60, x + 60, y + 60], fill=255), 22)
out = out.crop((0, 0, W, 1080 + 6 * 128))
out.save('src/fx/effets.webp', quality=86, alpha_quality=88, method=6)
print(out.size)
