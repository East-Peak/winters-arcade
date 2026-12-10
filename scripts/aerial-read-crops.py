"""Offline visual-reading crops; RGB only, with native pixels enlarged exactly 4x."""
import json
import math
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path('/private/tmp/claude-501/s/164945231030/scratchpad/aerial')
FONT = ImageFont.truetype('/System/Library/Fonts/Helvetica.ttc', 16)


def render(course):
    folder = ROOT / course
    data = json.loads((folder / 'review.json').read_text())
    samples = data['samples']
    tiles = data['tiles']
    resolution = tiles[0]['resolution']
    pixel = tiles[0]['groundPixelM']
    xmin = min(t['bbox'][0] for t in tiles)
    ymax = max(t['bbox'][3] for t in tiles)
    xmax = max(t['bbox'][2] for t in tiles)
    ymin = min(t['bbox'][1] for t in tiles)
    mosaic = Image.new('RGB', (math.ceil((xmax-xmin)/resolution), math.ceil((ymax-ymin)/resolution)), '#eeeeee')
    for t in tiles:
        path = Path(t['file']).resolve()
        if folder.resolve() not in path.parents:
            raise ValueError('tile outside course cache')
        with Image.open(path) as im:
            rgb = Image.fromarray(np.array(im)[:, :, :3])
        mosaic.paste(rgb, (round((t['bbox'][0]-xmin)/resolution), round((ymax-t['bbox'][3])/resolution)))
    out = folder / 'read'
    out.mkdir(exist_ok=True)
    index = []
    for start in range(0, math.ceil(samples[-1]['s']+5), 125):
        selected = [s for s in samples if start <= s['s'] <= start+125]
        xs = [(s['mapX']-xmin)/resolution for s in selected]
        ys = [(ymax-s['mapY'])/resolution for s in selected]
        margin = 18/pixel
        box = (math.floor(min(xs)-margin), math.floor(min(ys)-margin), math.ceil(max(xs)+margin), math.ceil(max(ys)+margin))
        im = mosaic.crop(box)
        im = im.resize((im.width*4, im.height*4), Image.Resampling.NEAREST)
        d = ImageDraw.Draw(im)
        points = [((x-box[0])*4, (y-box[1])*4) for x, y in zip(xs, ys)]
        if len(points) > 1:
            d.line(points, fill='#19dfff', width=1)
        for s, (x, y) in zip(selected, points):
            if s['s'] % 10 == 0:
                dx, dy = s['nx']*4/pixel, s['ny']*4/pixel
                d.line((x-dx, y-dy, x+dx, y+dy), fill='#19dfff', width=1)
            if s['s'] % 25 == 0:
                d.text((x+8, y+3), str(s['s']), font=FONT, fill='white', stroke_width=1, stroke_fill='black')
        sheet = Image.new('RGB', (max(im.width, 350), im.height+65), 'white')
        sheet.paste(im, (0, 65))
        d = ImageDraw.Draw(sheet)
        d.text((5, 3), f'{course} {start}-{min(start+125,samples[-1]["s"]+5):.0f}m', font=FONT, fill='black')
        d.line((10, 45, 10+40/pixel, 45), fill='black', width=3)
        d.text((20+40/pixel, 30), f'10m | 4x | native {pixel:g}m/px', font=FONT, fill='black')
        file = out / f'{start:05d}.png'
        sheet.save(file)
        index.append({'startM': start, 'file': str(file), 'size': sheet.size})
    (out / 'index.json').write_text(json.dumps(index, indent=2)+'\n')
    print(course, len(index), 'crops')


def summary(course):
    # A chainage grid avoids overlapping labels on a small, winding route map.
    data = json.loads((Path('courses-src') / course / 'out/aerial-read-width.json').read_text())
    rows = data['stretches']
    cols, cell_w, cell_h = 15, 82, 68
    im = Image.new('RGB', (cols*cell_w+20, math.ceil(len(rows)/cols)*cell_h+110), 'white')
    d = ImageDraw.Draw(im)
    d.text((10, 5), course + ' | visual widths (m), 25 m cells', font=FONT, fill='black')
    d.text((10, 30), 'Blue = measured estimate; amber = inferred; gray = unknown. Read left to right, then down.', font=FONT, fill='black')
    d.text((10, 55), 'N/P/F = none/partial/full canopy; parking not subtracted. Exact last cell ends at lap length.', font=FONT, fill='black')
    for i, r in enumerate(rows):
        x, y = 10+(i%cols)*cell_w, 100+(i//cols)*cell_h
        fill = {'measured':'#d3edf9','inferred':'#ffe4ad','unknown':'#dddddd'}[r['method']]
        d.rectangle((x,y,x+cell_w-3,y+cell_h-3),fill=fill)
        d.text((x+4,y+2),f"{r['startM']:.0f}m",font=FONT,fill='black')
        value = '?' if r['widthM'] is None else f"{r['widthM']:g}m"
        d.text((x+4,y+24),value,font=FONT,fill='black')
        d.text((x+4,y+44),r['canopy'][0].upper(),font=FONT,fill='black')
    im.save(ROOT / course / 'read/summary.png')


if __name__ == '__main__':
    for course in sys.argv[2:] if sys.argv[1:2] == ['--summaries'] else sys.argv[1:]:
        (summary if sys.argv[1:2] == ['--summaries'] else render)(course)
