import calendar from '../seasonPicker/calendar.data.json' with { type: 'json' };

export interface Race {
  /** Empty for calendar races with no scheduled date. */
  readonly date: string;
  readonly dateSource?: 'calendar' | 'course' | 'override' | 'none';
  readonly year?: number;
  readonly hoursAssumed?: boolean;
  readonly seasonAssumed?: boolean;
  readonly lighting?: 'twilight';
  readonly hours: readonly [number, number];
  readonly afternoon: readonly [number, number];
  readonly zone: string;
}

/** Calendar is authoritative; CLI date overrides are only for courses outside it. */
export function raceFromCourse(course: unknown, dateOverride: string | undefined): Race {
  const r = ((course as { race?: Record<string, unknown> } | null)?.race ?? {}) as Record<
    string,
    unknown
  >;
  const c = course as { id?: string; lighting?: unknown } | null;
  const entry = calendar.find((row) => row.ringId === c?.id || row.courseId === c?.id);
  const calendarDate =
    entry?.month && entry.day
      ? `${String(entry.month).padStart(2, '0')}-${String(entry.day).padStart(2, '0')}`
      : undefined;
  if (calendarDate && r['date'] !== undefined && r['date'] !== calendarDate)
    throw new Error(
      `${c?.id}: course.json race.date ${r['date']} conflicts with calendar 2027-${calendarDate}`,
    );
  if (entry && dateOverride !== undefined && dateOverride !== calendarDate)
    throw new Error(
      `${c?.id}: date override ${dateOverride} conflicts with calendar ${calendarDate ? `2027-${calendarDate}` : 'unscheduled'}`,
    );
  const undated = entry !== undefined && !calendarDate;
  const date = dateOverride ?? calendarDate ?? (undated ? '' : r['date']);
  if (
    typeof date !== 'string' ||
    ((date !== '' || !undated) && !/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(date))
  ) {
    throw new Error('race date must be MM-DD (course.json race.date or --date)');
  }
  const hoursAssumed = r['hours'] === 'unknown';
  const hours = hoursAssumed ? [10, 14] : r['hours'];
  const ok = (h: unknown): h is [number, number] =>
    Array.isArray(h) &&
    h.length === 2 &&
    h.every((v) => Number.isInteger(v) && v >= 0 && v <= 23) &&
    (h[0] as number) <= (h[1] as number);
  if (!ok(hours))
    throw new Error(
      'race hours must be [first, last] local hours, first <= last (course.json race.hours)',
    );
  const afternoon = r['afternoon'] === undefined ? ([13, 18] as [number, number]) : r['afternoon'];
  if (!ok(afternoon)) throw new Error('race afternoon must be [first, last] local hours');
  if (c?.lighting !== undefined && c.lighting !== 'twilight')
    throw new Error('lighting must be twilight');
  if (c?.lighting === 'twilight' && !date) throw new Error('twilight lighting requires a date');
  return {
    ...(entry || hoursAssumed
      ? {
          dateSource:
            dateOverride && !entry
              ? ('override' as const)
              : calendarDate
                ? ('calendar' as const)
                : undated
                  ? ('none' as const)
                  : ('course' as const),
          ...(calendarDate ? { year: 2027 } : {}),
          hoursAssumed,
          seasonAssumed: !date,
        }
      : {}),
    ...(c?.lighting === 'twilight' && hoursAssumed ? { lighting: 'twilight' as const } : {}),
    date,
    hours,
    afternoon,
    zone: typeof r['zone'] === 'string' ? r['zone'] : 'America/Los_Angeles',
  };
}
