#!/usr/bin/env python3
"""
Cuts the four heads that paint the broken-bike rider's 3D head (front, the two profiles, back) out of the
turnaround sheet, aligns them to one scale and one head centre, and packs them into a 256 x 256 RGBA atlas,
written as a TypeScript module with the PNG embedded as a data URL (so the single-file build carries it):

    python3 scripts/make-head-atlas.py <sheet.jpeg> [src/render/headAtlas.generated.ts] [atlas.png]

The sheet is not committed; the output is. Needs Pillow, numpy and scipy.

Layout of the atlas (each cell 128 x 128, covering 0.30 m x 0.30 m of a head whose crown-to-chin is 0.235 m,
so the head is ~100 px tall in it): front top-left, left profile top-right, right profile bottom-left, back
bottom-right. photoHead.ts maps the head's own (x, y, z) into these cells with the same numbers (CELL, M_*).
"""
import base64, io, sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

CELL = 128
PX_PER_M = 1425.0          # sheet pixels per metre of head (crown to chin 335 px = 0.235 m)
WINDOW = 428               # the 0.30 m window, in sheet pixels
BG = np.array([211.0, 212.0, 216.0])

# (column range, row range) of each view in the sheet, the horizontal anchor (the head's midline; a profile's nose
# tip) and where the 0.30 m window starts, in sheet pixels from it. A profile's window starts 0.17 m in front of the
# skull centre (193 px behind the nose tip) on the left, and 0.13 m behind it on the right.
VIEWS = {
    'front': dict(box=(0, 512, 0, 478), anchor=262, flip=False, left=-214, dy=10),
    'pl': dict(box=(0, 512, 505, 975), anchor=81, flip=False, left=-49),
    'pr': dict(box=(1024, 1536, 505, 975), anchor=1446, flip=True, left=-378),
    'back': dict(box=(512, 1024, 505, 975), anchor=758, flip=False, left=-214),
}
# Atlas cell of each view: (column, row).
CELL_AT = {'front': (0, 0), 'pl': (1, 0), 'pr': (0, 1), 'back': (1, 1)}
CUT_BELOW = 372            # rows below the crown + 372 are shirt: dropped
CROWN = 14                 # the crown sits this far below the top of the cut-out (hair spikes)
TOP_OFFSET = -7.4          # the window starts this many rows above the crown row -> y = 0.13 m


def cutout(im, box):
    x0, x1, y0, y1 = box
    sub = im[y0:y1, x0:x1]
    dist = np.sqrt(((sub - BG) ** 2).sum(2))
    solid = ndi.binary_fill_holes(ndi.binary_closing(dist > 26, iterations=2))
    lab, n = ndi.label(solid)
    solid = lab == (1 + int(np.argmax(ndi.sum(solid, lab, range(1, n + 1)))))
    alpha = np.clip((dist - 14.0) / 26.0, 0, 1)
    alpha = np.where(ndi.binary_erosion(solid, iterations=3), 1.0, alpha * ndi.binary_dilation(solid, iterations=1))
    # Take the background out of the edge pixels so no gray halo is left.
    a = np.maximum(alpha, 1e-3)[..., None]
    fg = np.clip((sub - (1 - a) * BG) / a, 0, 255)
    fg = np.where(alpha[..., None] > 0.2, fg, 0)
    alpha = np.where(alpha < 0.2, 0, alpha)
    ys = np.where(solid.any(1))[0]
    return fg, alpha, int(ys.min())


def bleed(rgb, alpha):
    """Spreads the colour of the opaque pixels outward so the edge never samples gray or black."""
    opaque = alpha > 0.9
    _, idx = ndi.distance_transform_edt(~opaque, return_indices=True)
    out = rgb[idx[0], idx[1]]
    return np.where(opaque[..., None], rgb, out)


def window(view, spec, im):
    fg, alpha, top = cutout(im, spec['box'])
    rows = np.arange(fg.shape[0])[:, None]
    # The shirt: below the cut.
    cut = top + CUT_BELOW
    alpha = np.where(rows > cut, 0, alpha)
    rgb = bleed(fg, alpha)
    x0 = spec['box'][0]
    ax = spec['anchor'] - x0
    left = ax + spec['left']
    # The front photograph's features sit ~10 px lower against its crown than the profiles' do (a camera a little
    # higher): its window starts that much lower so the eyes, nose and mouth land on the same rows.
    y_start = int(round(top + CROWN + TOP_OFFSET + spec.get('dy', 0)))
    # Pad so the window never leaves the picture.
    pad = 600
    rgb = np.pad(rgb, ((pad, pad), (pad, pad), (0, 0)), mode='edge')
    alpha = np.pad(alpha, ((pad, pad), (pad, pad)))
    win_rgb = rgb[y_start + pad:y_start + pad + WINDOW, left + pad:left + pad + WINDOW]
    win_a = alpha[y_start + pad:y_start + pad + WINDOW, left + pad:left + pad + WINDOW]
    # Resample premultiplied so edges stay clean.
    pre = (win_rgb * win_a[..., None]).astype(np.float32)
    small = np.zeros((CELL, CELL, 4), np.float32)
    for c in range(3):
        small[..., c] = np.array(Image.fromarray(pre[..., c]).resize((CELL, CELL), Image.LANCZOS))
    small[..., 3] = np.array(Image.fromarray(win_a.astype(np.float32)).resize((CELL, CELL), Image.LANCZOS))
    a = np.maximum(small[..., 3:4], 1e-4)
    colour = np.clip(small[..., :3] / a, 0, 255)
    colour = bleed(colour, small[..., 3])
    return np.dstack([colour, np.clip(small[..., 3] * 255, 0, 255)]).astype(np.uint8)


def main():
    sheet = sys.argv[1]
    out_ts = sys.argv[2] if len(sys.argv) > 2 else 'src/render/headAtlas.generated.ts'
    out_png = sys.argv[3] if len(sys.argv) > 3 else None
    im = np.array(Image.open(sheet).convert('RGB')).astype(float)
    atlas = np.zeros((CELL * 2, CELL * 2, 4), np.uint8)
    cells = {}
    for view, spec in VIEWS.items():
        cell = window(view, spec, im)
        cells[view] = cell
        c, r = CELL_AT[view]
        atlas[r * CELL:(r + 1) * CELL, c * CELL:(c + 1) * CELL] = cell
    img = Image.fromarray(atlas, 'RGBA')
    if out_png:
        img.save(out_png)
    buf = io.BytesIO()
    img.save(buf, 'PNG', optimize=True)
    data = base64.b64encode(buf.getvalue()).decode()
    front = cells['front'].astype(float)
    
    def mean(cell, y0, y1, x0, x1):
        patch = cell[y0:y1, x0:x1]
        w = patch[..., 3:4] / 255.0
        return (patch[..., :3] * w).sum((0, 1)) / max(w.sum(), 1e-6)
    # Hair: the back of the head (all hair); skin: the neck, which the jersey hides most of.
    hair = mean(cells['back'], 14, 40, 40, 88)
    skin = mean(cells['front'], 104, 112, 52, 76)
    hx = lambda c: '0x%02x%02x%02x' % tuple(int(round(v)) for v in c)
    with open(out_ts, 'w') as f:
        f.write('// Generated by scripts/make-head-atlas.py from the friend\'s photo sheet; do not edit.\n')
        f.write('/** A 256 x 256 RGBA atlas, four 128 px cells: front, left profile / right profile, back. */\n')
        f.write("export const HEAD_ATLAS = 'data:image/png;base64,%s';\n" % data)
        f.write('/** The hair at the crown and the skin of the cheeks, sampled from the photos. */\n')
        f.write('export const HEAD_HAIR = %s;\nexport const HEAD_SKIN = %s;\n' % (hx(hair), hx(skin)))
    print('atlas bytes (png):', len(buf.getvalue()), 'module bytes:', len(data) + 400, 'hair', hx(hair), 'skin', hx(skin))


if __name__ == '__main__':
    main()
