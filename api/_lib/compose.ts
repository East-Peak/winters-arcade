import type { Report, Snapshot } from '../../src/feedback/report.js';

export interface Email {
  subject: string;
  text: string;
  replyTo?: string;
  attachments: { filename: string; content: string }[];
}

const SUBJECT_MAX = 120;
const JPEG_PREFIX = 'data:image/jpeg;base64,';

const oneLine = (value: string): string => value.replace(/[\r\n]+/g, ' ');

function subjectOf(report: Report): string {
  const { id, snapshot } = report;
  const parts = [id, snapshot.screen, snapshot.os];
  if (snapshot.course) parts.push(snapshot.course);
  const joined = oneLine(`[Winters feedback] ${parts.join(' · ')}`);
  return joined.length > SUBJECT_MAX ? joined.slice(0, SUBJECT_MAX) : joined;
}

/** One readable line per fact the snapshot has; a fact it lacks has no line. */
function factLines(s: Snapshot): string[] {
  const lines = [`Build: ${s.build}`, `Screen: ${s.screen}`];
  if (s.course !== undefined) lines.push(`Course: ${s.course}`);
  if (s.seed !== undefined) lines.push(`Seed: ${s.seed}`);
  if (s.tick !== undefined) lines.push(`Tick: ${s.tick}`);
  if (s.distanceM !== undefined) lines.push(`Distance: ${s.distanceM} m`);
  if (s.position !== undefined) {
    lines.push(`Place: ${s.position}${s.fieldSize !== undefined ? ` of ${s.fieldSize}` : ''}`);
  }
  if (s.gapAheadS !== undefined) lines.push(`Gap ahead: ${s.gapAheadS} s`);
  if (s.gapBehindS !== undefined) lines.push(`Gap behind: ${s.gapBehindS} s`);
  if (s.busts !== undefined) lines.push(`Ref busts: ${s.busts}`);
  if (s.groupSize !== undefined) lines.push(`Group: ${s.groupSize} riders`);
  const next = (size: number | undefined): string =>
    size === undefined ? '' : ` (next has ${size})`;
  if (s.groupsAhead !== undefined) lines.push(`Groups ahead: ${s.groupsAhead}${next(s.aheadSize)}`);
  if (s.groupsBehind !== undefined) {
    lines.push(`Groups behind: ${s.groupsBehind}${next(s.behindSize)}`);
  }
  if (s.refGapS !== undefined) {
    const watching =
      s.refWatching === undefined ? '' : s.refWatching ? ' (watching)' : ' (not watching)';
    lines.push(`Ref gap: ${s.refGapS} s${watching}`);
  }
  lines.push(`Input: ${s.input}`, `Browser: ${s.browser}`, `System: ${s.os}`);
  lines.push(`Viewport: ${s.viewport[0]} x ${s.viewport[1]} at ${s.dpr}x`);
  if (s.frameMs) {
    lines.push(`Frame time: median ${s.frameMs.median} ms, worst ${s.frameMs.worst} ms`);
  }
  for (const [key, value] of Object.entries(s.settings ?? {}))
    lines.push(`Setting ${key}: ${value}`);
  return lines;
}

/** A report as one plain-text email: the player's words, a rule, the facts, the errors. No HTML. */
export function composeEmail(report: Report): Email {
  const { id, snapshot, errors } = report;
  const sections = [report.message, '---', factLines(snapshot).join('\n')];
  if (errors.length > 0) sections.push(`Errors:\n${errors.map((e) => `- ${e}`).join('\n')}`);
  const attachments = [
    {
      filename: `snapshot-${id}.json`,
      content: Buffer.from(JSON.stringify(snapshot, null, 2)).toString('base64'),
    },
  ];
  if (report.image) {
    attachments.push({
      filename: `screen-${id}.jpg`,
      content: report.image.slice(JPEG_PREFIX.length),
    });
  }
  const email: Email = { subject: subjectOf(report), text: sections.join('\n'), attachments };
  if (report.contact) email.replyTo = report.contact;
  return email;
}
