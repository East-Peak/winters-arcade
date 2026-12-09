import { bannerLayout } from './presentation';
import { gradeColor, type Projected, type ScreenPoint } from './project';

export interface PaintStyle {
  readonly playable: boolean;
  /** Caller-owned wording; omitted means no banner. */
  readonly banner?: string;
  /** Fraction along the samples, as in the mock. CourseRing has no finish metadata. */
  readonly finishFraction?: number;
  readonly steep?: number;
}

/** Canvas-only boundary. The caller owns clearing, sizing, DPR and scheduling. */
export function paint(ctx: CanvasRenderingContext2D, p: Projected, style: PaintStyle): void {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const path = (points: readonly ScreenPoint[]) => {
    ctx.beginPath();
    points.forEach((point, i) => (i ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y)));
  };
  ctx.fillStyle = p.hasRing ? 'rgba(12,11,15,0.3)' : 'rgba(12,11,15,0.35)';
  ctx.beginPath();
  ctx.ellipse(p.ellipse.x, p.ellipse.y, p.ellipse.radiusX, p.ellipse.radiusY, 0, 0, Math.PI * 2);
  ctx.fill();
  if (!p.hasRing) {
    ctx.fillStyle = '#15131a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `${Math.round(p.height * 0.6)}px 'Bungee', sans-serif`;
    ctx.fillText('?', p.center.x, p.center.y - p.height * 0.12);
  } else {
    ctx.strokeStyle = 'rgba(12,11,15,0.55)';
    ctx.lineWidth = 7 * p.scale;
    path(p.points.map((point) => point.ground));
    if (p.closed) ctx.closePath();
    ctx.stroke();
    const n = p.points.length;
    const finish = Math.round((style.finishFraction ?? 0) * n) % n;
    for (const segment of p.segments) {
      const a = p.points[segment.from]!,
        b = p.points[segment.to]!;
      const wall = `rgb(${(style.playable ? [150, 118, 30] : [26, 23, 32]).map((v) => Math.round(v * segment.shade)).join(',')})`;
      ctx.fillStyle = wall;
      ctx.strokeStyle = wall;
      ctx.lineWidth = 1;
      path([a.ground, b.ground, b.top, a.top]);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.lineCap = 'butt';
      ctx.strokeStyle = style.playable ? '#1d1b22' : '#0c0b0f';
      ctx.lineWidth = 10 * p.scale;
      path(segment.road);
      ctx.stroke();
      ctx.lineCap = 'round';
      ctx.strokeStyle = style.playable ? gradeColor(segment.grade, style.steep) : '#2b2733';
      ctx.lineWidth = 6 * p.scale;
      path(segment.road);
      ctx.stroke();
      if (segment.from === finish && style.playable) {
        ctx.fillStyle = '#fff6dd';
        ctx.beginPath();
        ctx.arc(a.top.x, a.top.y, 11 * p.scale, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ff3d6e';
        ctx.beginPath();
        ctx.arc(a.top.x, a.top.y, 8 * p.scale, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  if (style.banner !== undefined) {
    const b = bannerLayout(p.width, p.height);
    const bw = b.width,
      bh = b.height,
      notch = bh * 0.4;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle);
    path([
      { x: -bw / 2, y: -bh / 2 },
      { x: bw / 2, y: -bh / 2 },
      { x: bw / 2 - notch, y: 0 },
      { x: bw / 2, y: bh / 2 },
      { x: -bw / 2, y: bh / 2 },
      { x: -bw / 2 + notch, y: 0 },
    ]);
    ctx.closePath();
    ctx.fillStyle = 'rgba(12,11,15,0.9)';
    ctx.translate(0, 5);
    ctx.fill();
    ctx.translate(0, -5);
    ctx.fillStyle = style.banner === 'BRING IT BACK' ? '#1fc6b4' : '#ff3d6e';
    ctx.fill();
    ctx.strokeStyle = '#1d1b22';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = style.banner === 'BRING IT BACK' ? '#1d1b22' : '#fff6dd';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `${p.height > 250 ? 30 : 19}px 'Bungee', sans-serif`;
    ctx.fillText(style.banner, 0, 2, bw - notch * 2);
    ctx.restore();
  }
  ctx.restore();
}
