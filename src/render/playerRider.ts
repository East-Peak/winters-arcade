import type { RiderModel } from './look';
import type { RacerStyle } from './riderRound';
import { createOwnedRider } from './ownedRider';
import { dressRacer, type Racer } from './playerAppearance';

/** Render-only replacement; no cosmetic data is written to the race or roster. */
export class PlayerRider {
  private owned: ReturnType<typeof createOwnedRider> | undefined;
  private racer?: Racer;
  private course?: string;
  constructor(
    private model: RiderModel,
    private style: RacerStyle,
  ) {}
  update(racer: Racer, course: string) {
    if (this.owned && this.racer === racer && this.course === course) return this.owned.actor;
    const { kit, appearance } = dressRacer(racer, course);
    const next = createOwnedRider(kit, true, this.model, this.style, appearance);
    if (this.owned) {
      next.actor.root.visible = this.owned.actor.root.visible;
      next.actor.lean.visible = this.owned.actor.lean.visible;
      next.actor.root.position.copy(this.owned.actor.root.position);
      // Road seating updates yaw/pitch in YXZ order. Preserve that order too:
      // copying only the quaternion decomposes it as XYZ on the new root and
      // leaves a spurious roll when the next frame switches back to YXZ.
      next.actor.root.rotation.copy(this.owned.actor.root.rotation);
      this.owned.dispose();
    }
    this.owned = next;
    this.racer = racer;
    this.course = course;
    return next.actor;
  }
  dispose(): void {
    this.owned?.dispose();
    this.owned = undefined;
  }
}
