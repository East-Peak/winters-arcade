import { colorDistance, type Kit } from '../render/kits';
import { MENTOR_KIT } from './race';

/** Tutorial teammates never borrow the player's jersey or Mentor's white. */
export function trainingKits(base: readonly Kit[], player: Kit = base[0]!): Kit[] {
  const colors = [0x1fa6a0, 0x2f5fe0, 0xa4d82e, 0xc93ad0, 0xf0a020, 0x7a1626];
  const used = [player.jersey, MENTOR_KIT.jersey];
  return base.map((_, index) => {
    if (index === 0) return player;
    if (index === 1) return MENTOR_KIT;
    const jersey = colors.find((color) => used.every((other) => colorDistance(color, other) > 25))!;
    used.push(jersey);
    return { jersey, shorts: 0x202332, helmet: jersey };
  });
}
