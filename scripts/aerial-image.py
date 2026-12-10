"""Parse untrusted four-band TIFF data and render review-only overlays in scratch."""
import json
import os
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path('/private/tmp/claude-501/s/164945231030/scratchpad/aerial').resolve()

def safe(path):
    p = Path(path).resolve()
    work = os.environ.get('COURSE_BUILD_WORK')
    base = os.environ.get('COURSE_WORK_DIR')
    configured = Path(work, 'cache', 'aerial').resolve() if work else None
    shared = Path(base).resolve() if base else None
    allowed = ROOT in p.parents and p.parent != ROOT
    allowed |= configured is not None and configured in p.parents
    if shared is not None and shared in p.parents:
        allowed |= p.relative_to(shared).parts[1:3] == ('cache', 'aerial')
    repo = Path(__file__).resolve().parents[1]
    if not allowed or repo in p.parents:
        raise ValueError('image output must be in an aerial course scratch directory')
    return p

mode, path = sys.argv[1:3]
p = safe(path)
if mode == 'decode':
    with Image.open(p) as im:
        if im.format != 'TIFF' or max(im.size) > 4000 or im.getbands() != ('R', 'G', 'B', 'A') or im.tag_v2.get(262) != 2:
            raise ValueError('expected <=4000px four-band TIFF')
        a = np.array(im)
        if a.dtype != np.uint8 or a.ndim != 3 or a.shape[2] != 4:
            raise ValueError('expected uint8 RGB,NIR')
        safe(str(p) + '.rgba').write_bytes(a.tobytes())
        print(json.dumps({'width': im.width, 'height': im.height, 'bands': im.getbands(), 'scale': im.tag_v2.get(33550), 'tiepoint': im.tag_v2.get(33922), 'geoKeys': im.tag_v2.get(34735)}))
elif mode == 'overlay':
    data = json.loads(p.read_text())
    resolution = data['tiles'][0]['resolution']
    xmin = min(s['mapX'] for s in data['samples'])-60
    xmax = max(s['mapX'] for s in data['samples'])+60
    ymin = min(s['mapY'] for s in data['samples'])-60
    ymax = max(s['mapY'] for s in data['samples'])+60
    mosaic = Image.new('RGB',(int((xmax-xmin)/resolution)+1,int((ymax-ymin)/resolution)+1),'#eeeeee')
    for tile in data['tiles']:
        with Image.open(safe(tile['file'])) as original:
            a = np.array(original)
        im = Image.fromarray(a[:, :, :3]).convert('RGB')
        draw = ImageDraw.Draw(im)
        last_route = None
        last_edges = None
        for s in data['samples']:
            x, y = (s['mapX'] - tile['bbox'][0])/tile['resolution']-0.5, (tile['bbox'][3]-s['mapY'])/tile['resolution']-0.5
            if not (0 <= x < im.width and 0 <= y < im.height):
                last_route = None
                last_edges = None
                continue
            if last_route is not None:
                draw.line((*last_route,x,y),fill='#33aaff',width=1)
            last_route = (x,y)
            draw.ellipse((x-1,y-1,x+1,y+1), fill='#33aaff')
            if s['widthM'] is not None:
                color = '#55ff55' if s['confidence'] >= 0.7 else '#ffce43'
                edges = []
                for d in [s['leftM'],s['rightM']]:
                    ex, ey = x+s['nx']*d/tile['groundPixelM'], y+s['ny']*d/tile['groundPixelM']
                    draw.ellipse((ex-2,ey-2,ex+2,ey+2), fill=color)
                    edges.append((ex,ey))
                if last_edges is not None:
                    for a,b in zip(last_edges,edges): draw.line((*a,*b),fill=color,width=2)
                last_edges = edges
            else:
                last_edges = None
                draw.line((x-2,y-2,x+2,y+2), fill='#ff4455',width=2)
            if s['s'] % 50 == 0:
                label = f"{s['s']:.0f}m " + (f"{s['widthM']:.1f}m" if s['widthM'] is not None else '?')
                draw.text((x+4,y+2),label,fill='white',stroke_width=1,stroke_fill='black')
        mosaic.paste(im,(round((tile['bbox'][0]-xmin)/resolution),round((ymax-tile['bbox'][3])/resolution)))
        draw.rectangle((0,0,im.width,35),fill='black')
        draw.text((5,4),data['course']+' | blue route; green supported edges; red unknown',fill='white')
        draw.text((5,18),'USGS, USDA, The National Map: Orthoimagery',fill='white')
        im.save(safe(p.parent/f"overlay-{tile['id']}.png"))
    mosaic.thumbnail((1500,1500))
    sheet = Image.new('RGB',(mosaic.width, mosaic.height+45),'white')
    sheet.paste(mosaic,(0,45))
    d = ImageDraw.Draw(sheet)
    d.text((8,5),data['course']+' | blue route; green supported edges; red unknown',fill='black')
    d.text((8,23),'USGS, USDA, The National Map: Orthoimagery | review required; not race width',fill='black')
    sheet.save(safe(p.parent/'summary.png'))
else:
    raise ValueError('unknown mode')
