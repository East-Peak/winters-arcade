#!/usr/bin/env python3
"""
Packs the course boards' artwork into ONE small atlas: each partner logo on a plain cream tile
shaped to the logo (between 1.6 and 4.5 wide to one high) and the club's DVR mark. The artwork
itself is only cropped of its empty margin (transparent or near-white), scaled and placed, never
recolored or redrawn. It is the sibling of make-podium-atlas.py and reads the same brand-src/ (see
brand-src/SOURCES.md).

    python3 scripts/make-course-atlas.py

Writes src/render/brand/course-atlas.webp (imported by the code, so both builds carry it) and the table of where everything sits,
src/render/courseAtlas.generated.ts. The same inputs always give the same files. Needs Pillow and
rsvg-convert. The board's frame and the lettering are drawn at run time in the club's palette.
"""
import io, json, subprocess
from pathlib import Path
from PIL import Image, ImageChops

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'brand-src'
CREAM = (0xF5, 0xF0, 0xE6, 255)

TILE_H = 120             # a tile's height, px; its width follows the logo's shape
FIT = (0.92, 0.84)       # the logo fills at least this share of the tile's width or height, whichever binds
ASPECT = (1.6, 4.5)      # the tile's shape is the logo's, kept between these
GUTTER = 3               # clear pixels between cells, so smoothing never pulls in a neighbor
WIDTH = 2048
QUALITY = 84
CONTRAST = 4.5          # the least contrast of a sponsor's ink on its background, for the boards that letter its name
APART = 60               # two colors this far apart (summed channel difference) are different colors
EMPTY = 245              # a pixel whose every channel is above this is empty margin, like a transparent one

# The same ten partners as the podium atlas, in the same order.
PARTNERS = [
    'letrigo', 'pink-puffin-bicycles', 'one-wealth-advisors', 'achieve-training-coaching', 'reserve',
    'hummingbird-fuels', 'cassette-fit-studio', 'clubhouse-velo', 'stromm-cycles', 'redwood-cycle-house',
]


def svg(name, width):
    png = subprocess.run(['rsvg-convert', '-w', str(width), str(SRC / 'club' / name)],
                         check=True, capture_output=True).stdout
    return Image.open(io.BytesIO(png)).convert('RGBA')


def trim(logo):
    """The logo cropped to the box of its content: the transparent and near-white margin goes, nothing is redrawn."""
    r, g, bl, alpha = logo.split()
    ink = ImageChops.darker(ImageChops.darker(r, g), bl).point(lambda v: 255 if v <= EMPTY else 0)
    seen = alpha.point(lambda v: 255 if v > 8 else 0)
    box = ImageChops.multiply(ink, seen).getbbox()
    return logo.crop(box) if box else logo


def luminance(c):
    def lin(v):
        v /= 255
        return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4
    return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2])


def contrast(a, b):
    hi, lo = sorted((luminance(a), luminance(b)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


def far(a, b):
    return sum(abs(x - y) for x, y in zip(a, b)) >= APART


def readable(ink, ground):
    """The ink pulled toward black or white (whichever the ground is farther from) until it reaches CONTRAST on the ground."""
    pole = (0, 0, 0) if luminance(ground) > 0.18 else (255, 255, 255)
    for step in range(0, 11):
        mixed = tuple(round(c + (p - c) * step / 10) for c, p in zip(ink, pole))
        if contrast(mixed, ground) >= CONTRAST:
            return mixed
    return pole


def hexed(c):
    return '#%02x%02x%02x' % tuple(c)


def palette(logo):
    """A logo's own colors, from its trimmed artwork (transparent counts as white): its ground (the commonest color of its
    edge), its ink (the commonest other color, pulled to a readable contrast) and one accent (the next, if there is one)."""
    flat = Image.new('RGB', logo.size, (255, 255, 255))
    flat.paste(logo, mask=logo.getchannel('A'))
    flat.thumbnail((128, 128), Image.LANCZOS)
    quant = flat.quantize(colors=8, method=Image.Quantize.MEDIANCUT).convert('RGB')
    w, h = quant.size
    px = quant.load()
    edge = [px[x, y] for x in range(w) for y in (0, h - 1)] + [px[x, y] for y in range(h) for x in (0, w - 1)]
    count = lambda cs: sorted(set(cs), key=lambda c: (-cs.count(c), c))
    ground = count(edge)[0]
    colors = count([px[x, y] for x in range(w) for y in range(h)])
    marks = [c for c in colors if far(c, ground)]
    ink = marks[0] if marks else ((0, 0, 0) if luminance(ground) > 0.18 else (255, 255, 255))
    accent = next((c for c in marks if far(c, ink)), ink)
    return [hexed(ground), hexed(readable(ink, ground)), hexed(accent)]


# RacelineIQ publishes no logo file: a plain dark ink on cream, until the owner gives it its own colors.
PLACEHOLDERS = {'racelineiq': ['#f5f0e6', '#1c1c1c', '#7a7a7a']}


def tile(key):
    """The trimmed logo on a cream tile of its own shape; returns the tile and the logo's [shape, share of the tile's height]."""
    logo = trimmed = trim(Image.open(SRC / 'partners' / f'{key}.png').convert('RGBA'))
    shape = logo.width / logo.height
    aspect = min(ASPECT[1], max(ASPECT[0], shape * FIT[1] / FIT[0]))
    width = round(TILE_H * aspect)
    k = min(width * FIT[0] / logo.width, TILE_H * FIT[1] / logo.height)
    size = (max(1, round(logo.width * k)), max(1, round(logo.height * k)))
    logo = logo.resize(size, Image.LANCZOS)
    out = Image.new('RGBA', (width, TILE_H), CREAM)
    out.alpha_composite(logo, ((width - size[0]) // 2, (TILE_H - size[1]) // 2))
    return out, [round(shape, 4), round(size[1] / TILE_H, 4)], palette(trimmed)


def main():
    cells = {}   # key -> (image, x, y)
    logos = {}   # key -> [the trimmed logo's shape, its share of its tile's height]
    colors = dict(PLACEHOLDERS)   # key -> [ground, ink, accent]
    x = y = line = 0
    for key in PARTNERS:
        image, logos[key], colors[key] = tile(key)
        if x + image.width > WIDTH:
            x, y = 0, y + line + GUTTER
            line = 0
        cells[key] = (image, x, y)
        x += image.width + GUTTER
        line = max(line, image.height)
    y += line + GUTTER
    mark = svg('dvr-cream.svg', 400)
    cells['mark'] = (mark, 0, y)
    height = y + mark.height
    # Only as wide as the widest row: the file is small and the table says the rest.
    width = max(cx + image.width for image, cx, _ in cells.values())
    atlas = Image.new('RGBA', (width, height), (0, 0, 0, 0))
    rects = {}
    for key, (image, cx, cy) in cells.items():
        atlas.alpha_composite(image, (cx, cy))
        rects[key] = [cx, cy, image.width, image.height]
    out = ROOT / 'src' / 'render' / 'brand' / 'course-atlas.webp'
    out.parent.mkdir(parents=True, exist_ok=True)
    atlas.save(out, 'WEBP', quality=QUALITY, method=6, alpha_quality=100)
    table = ROOT / 'src' / 'render' / 'courseAtlas.generated.ts'
    table.write_text(
        '// Generated by scripts/make-course-atlas.py: where each piece of artwork sits in\n'
        '// src/render/brand/course-atlas.webp, as [x, y, width, height] in pixels. Do not edit.\n'
        f'export const COURSE_SIZE = {{ width: {width}, height: {height} }} as const;\n\n'
        f'export const COURSE_RECTS: Readonly<Record<string, readonly [number, number, number, number]>> = {json.dumps(rects, indent=2)};\n\n'
        '// Each logo: the shape of its trimmed artwork (wide over high) and its height as a share of its tile.\n'
        f'export const COURSE_LOGOS: Readonly<Record<string, readonly [number, number]>> = {json.dumps(logos, indent=2)};\n\n'
        '// Each sponsor\'s own palette: [ground, ink, accent]; the ink reaches 4.5:1 on the ground. racelineiq is a placeholder.\n'
        f'export const COURSE_COLORS: Readonly<Record<string, readonly [string, string, string]>> = {json.dumps(colors, indent=2)};\n'
    )
    print(f'{out} {out.stat().st_size} bytes, {width} x {height}')


main()
