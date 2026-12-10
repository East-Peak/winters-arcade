import { AI } from './ai';
import { DEFAULT_FIELD, parseField, riderCount } from './field';

/** Experiment only: other courses and all shipped fields retain their original rules. */
export const megaPack = (course: string, size: number): boolean =>
  course === 'cats-hill-classic' && (size === 30 || size === 40);

export function megaFieldSize(
  params: URLSearchParams,
  course: string,
  device: { readonly touch: boolean; readonly width: number },
): number {
  const asked = params.get('field');
  if (asked !== '30' && asked !== '40') return parseField(params);
  return !device.touch && device.width >= 768 && megaPack(course, Number(asked))
    ? Number(asked)
    : DEFAULT_FIELD;
}

const WIDE = { min: 0.3, max: 3.2 } as const;
export const packLanes = (course: string, size: number): { min: number; max: number } =>
  megaPack(course, size) ? WIDE : { min: AI.laneMin, max: AI.laneMax };

/** Title capacity stays truthful across viewport changes; the race HUD gives the exact count. */
export function fieldBlurb(blurb: string, course: string, size: number, capacity: number): string {
  return megaPack(course, capacity)
    ? blurb.replace('{riders}', `Up to ${capacity}`)
    : riderCount(blurb, size);
}
