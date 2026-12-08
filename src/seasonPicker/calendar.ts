import data from './calendar.data.json';
import type { CourseId } from '../track/course';

export type RaceKind = 'road' | 'circuit' | 'criterium';
export interface Race {
  readonly id: string;
  readonly name: string;
  /** Null until the race format is established. */
  readonly kind: RaceKind | null;
  readonly month: number | null;
  readonly day: number | null;
  readonly registrationLink: string | null;
  readonly courseId: CourseId | null;
  readonly ringId: string | null;
  readonly group: 'season' | 'bring-it-back' | 'tutorial';
}

/** Validate external JSON before exposing typed calendar data. No year means February may have 29 days. */
export function validateCalendar(value: unknown): readonly Race[] {
  if (!Array.isArray(value)) throw new TypeError('Expected a calendar array');
  const ids = new Set<string>();
  for (const row of value as unknown[]) {
    if (!row || typeof row !== 'object') throw new TypeError('Expected a race');
    const r = row as Record<string, unknown>;
    if (typeof r.id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(r.id))
      throw new TypeError('Invalid race id');
    if (ids.has(r.id)) throw new TypeError(`Duplicate race id: ${r.id}`);
    ids.add(r.id);
    if (typeof r.name !== 'string' || !r.name.trim()) throw new TypeError('Invalid name');
    if (![null, 'road', 'circuit', 'criterium'].includes(r.kind as string | null))
      throw new TypeError('Invalid kind');
    if (!['season', 'bring-it-back', 'tutorial'].includes(r.group as string))
      throw new TypeError('Invalid group');
    if (![null, 'winters', 'slice', 'berkeley'].includes(r.courseId as string | null))
      throw new TypeError('Invalid course id');
    if (r.ringId !== null && (typeof r.ringId !== 'string' || !r.ringId))
      throw new TypeError('Invalid ring id');
    const { month, day } = r;
    if (
      month !== null &&
      (typeof month !== 'number' || !Number.isInteger(month) || month < 1 || month > 12)
    )
      throw new TypeError('Invalid month');
    const days = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (
      day !== null &&
      (month === null ||
        typeof day !== 'number' ||
        !Number.isInteger(day) ||
        day < 1 ||
        day > days[(month as number) - 1]!)
    )
      throw new TypeError('Invalid day');
    if (r.registrationLink !== null) {
      if (
        typeof r.registrationLink !== 'string' ||
        !/^https:\/\//i.test(r.registrationLink) ||
        new URL(r.registrationLink).protocol !== 'https:'
      )
        throw new TypeError('Registration link must use https');
    }
  }
  return value as Race[];
}

export const calendar = validateCalendar(data);
export const FEATURED_RACE_ID = 'winters-road-race';
