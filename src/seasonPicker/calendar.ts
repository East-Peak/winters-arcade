import { card as memorialCard } from '../../courses-src/regalado/out/game.json';
import { RELEASED_COURSE_IDS } from '../track/courses/released';
import { releasedCalendarCourse } from './releases';
import { courseDefinition } from '../track/courses';
import { placeholderBlurbs } from './blurbs.placeholder';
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
  readonly place: string | null;
  readonly promoter: string | null;
  readonly infoLink: string | null;
  readonly blurb: string;
  readonly dedication?: string;
  readonly registrationLink: string | null;
  readonly courseId: CourseId | null;
  readonly ringId: string | null;
  readonly group: 'season' | 'bring-it-back' | 'tutorial';
}

/** Validate external JSON before exposing typed calendar data. Dates belong to the 2027 season. */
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
    if (![null, ...RELEASED_COURSE_IDS].includes(r.courseId as string | null))
      throw new TypeError('Invalid course id');
    if (r.ringId !== null && (typeof r.ringId !== 'string' || !r.ringId))
      throw new TypeError('Invalid ring id');
    const { month, day } = r;
    if (
      month !== null &&
      (typeof month !== 'number' || !Number.isInteger(month) || month < 1 || month > 12)
    )
      throw new TypeError('Invalid month');
    const days = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (
      day !== null &&
      (month === null ||
        typeof day !== 'number' ||
        !Number.isInteger(day) ||
        day < 1 ||
        day > days[(month as number) - 1]!)
    )
      throw new TypeError('Invalid day');
    for (const key of ['place', 'promoter'] as const) {
      if (r[key] !== null && (typeof r[key] !== 'string' || !r[key].trim()))
        throw new TypeError(`Invalid ${key}`);
    }
    if (typeof r.promoter === 'string' && r.promoter.trim().toLowerCase() === 'bring it back')
      throw new TypeError('A group is not a promoter');
    if (typeof r.blurb !== 'string') throw new TypeError('Invalid blurb');
    for (const key of ['registrationLink', 'infoLink'] as const) {
      const link = r[key];
      if (
        link !== null &&
        (typeof link !== 'string' ||
          !/^https:\/\//i.test(link) ||
          new URL(link).protocol !== 'https:')
      )
        throw new TypeError(`${key} must use https`);
    }
    if (
      r.group !== 'season' &&
      [r.month, r.day, r.registrationLink, r.infoLink].some((v) => v !== null)
    )
      throw new TypeError('Only season races have dates and links');
  }
  return value as Race[];
}

/** Only these courses have owner-written picker copy. */
export const ownerBlurbCourseIds: readonly CourseId[] = ['pescadero'];

export const calendar = validateCalendar(
  data.map((r) => ({
    ...r,
    courseId: releasedCalendarCourse(r),
    ...(r.ringId === 'regalado' && { dedication: memorialCard.dedication }),
    blurb:
      (ownerBlurbCourseIds.includes(r.courseId as CourseId)
        ? courseDefinition(r.courseId as CourseId).labels.blurb
        : '') ||
      placeholderBlurbs[r.id] ||
      '',
  })),
);
export const FEATURED_RACE_ID = 'winters-road-race';
