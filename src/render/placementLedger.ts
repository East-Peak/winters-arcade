import type { Track } from '../track/types';
import { roadClear, type StreetBox } from './urbanPlan';
import { reserveStreet } from './streetOccupancy';
export type PlacementReason = 'retained' | 'road' | 'occupied' | 'frontage';
export interface PlacementEntry {
  prop: string;
  s: number;
  side: number;
  stretch: string;
  anchor?: string;
  critical: boolean;
  reason: PlacementReason;
}
/** Records attempts, including losses, against the same boxes used by the renderer. */
export class PlacementLedger {
  readonly entries: PlacementEntry[] = [];
  constructor(
    private readonly track: Track,
    readonly occupied: StreetBox[],
  ) {}
  record(p: StreetBox, stretch: string, reason: PlacementReason) {
    this.entries.push({
      prop: p.prop,
      s: p.s,
      side: Math.sign(p.lateral),
      stretch: p.stretch ?? stretch,
      ...(p.anchorId ? { anchor: p.anchorId } : {}),
      critical: p.critical === true,
      reason,
    });
  }
  reserve(p: StreetBox, stretch: string, margin = 0.15, clearance?: number): boolean {
    const reason = !roadClear(this.track, p, margin)
      ? 'road'
      : !reserveStreet(p, this.occupied, clearance)
        ? 'occupied'
        : 'retained';
    this.record(p, stretch, reason);
    return reason === 'retained';
  }
  counts() {
    const groups = new Map<
      string,
      {
        stretch: string;
        side: number;
        prop: string;
        attempted: number;
        retained: number;
        rejected: number;
      }
    >();
    for (const e of this.entries) {
      const key = JSON.stringify([e.stretch, e.side, e.prop]);
      const count = groups.get(key) ?? {
        stretch: e.stretch,
        side: e.side,
        prop: e.prop,
        attempted: 0,
        retained: 0,
        rejected: 0,
      };
      count.attempted++;
      if (e.reason === 'retained') count.retained++;
      else count.rejected++;
      groups.set(key, count);
    }
    return [...groups.values()];
  }
}
export function assertCriticalAnchors(ledger: PlacementLedger): void {
  const lost = ledger.entries.filter((e) => e.critical && e.reason !== 'retained');
  if (lost.length)
    throw new Error(
      `Dropped critical anchors: ${lost.map((e) => `${e.anchor}@${e.s}/${e.side}: ${e.reason}`).join(', ')}`,
    );
}
