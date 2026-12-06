import { describe, expect, it } from 'vitest';
import type { Report } from '../../src/feedback/report.js';
import { composeEmail } from './compose.js';

function report(extra: Partial<Report> = {}): Report {
  return {
    id: 'abcd2345',
    message: 'The hill is too steep.\nSecond line.',
    snapshot: {
      v: 1,
      build: 'abc123',
      screen: 'pause',
      course: 'slice',
      seed: 7,
      tick: 600,
      distanceM: 1235,
      position: 3,
      fieldSize: 12,
      gapAheadS: 1.3,
      busts: 1,
      input: 'keys',
      browser: 'Chrome 130',
      os: 'macOS',
      viewport: [1280, 720],
      dpr: 2,
      frameMs: { median: 16.7, worst: 33.4 },
      settings: { sound: false },
    },
    errors: ['TypeError: x is not a function'],
    openMs: 9000,
    website: '',
    ...extra,
  };
}

describe('composeEmail', () => {
  it('tags the subject with the id, screen, system and course', () => {
    expect(composeEmail(report()).subject).toBe(
      '[Winters feedback] abcd2345 · pause · macOS · slice',
    );
  });

  it('leaves the course out of the subject when there is none', () => {
    const snapshot = { ...report().snapshot };
    delete snapshot.course;
    expect(composeEmail(report({ snapshot })).subject).toBe(
      '[Winters feedback] abcd2345 · pause · macOS',
    );
  });

  it('has no line breaks in the subject and keeps it to 120 characters', () => {
    const snapshot = {
      ...report().snapshot,
      os: 'Mac\r\nBcc: a@example.com',
      course: 'c'.repeat(300),
    };
    const { subject } = composeEmail(report({ snapshot }));
    expect(subject).not.toMatch(/[\r\n]/);
    expect(subject.length).toBeLessThanOrEqual(120);
  });

  it('begins the text with the message, then a --- line, then the facts and errors', () => {
    const { text } = composeEmail(report());
    expect(text.startsWith('The hill is too steep.\nSecond line.\n')).toBe(true);
    const [, facts = ''] = text.split('\n---\n');
    expect(facts).toContain('Build: abc123');
    expect(facts).toContain('Screen: pause');
    expect(facts).toContain('Course: slice');
    expect(facts).toContain('Distance: 1235 m');
    expect(facts).toContain('Place: 3 of 12');
    expect(facts).toContain('Gap ahead: 1.3 s');
    expect(facts).toContain('Browser: Chrome 130');
    expect(facts).toContain('Viewport: 1280 x 720 at 2x');
    expect(facts).toContain('Frame time: median 16.7 ms, worst 33.4 ms');
    expect(facts).toContain('sound: false');
    expect(facts).toContain('TypeError: x is not a function');
  });

  it('has a readable line for each group fact that is present', () => {
    const snapshot = {
      ...report().snapshot,
      groupSize: 3,
      groupsAhead: 1,
      groupsBehind: 2,
      aheadSize: 4,
      behindSize: 1,
      refGapS: -2.5,
      refWatching: true,
    };
    const { text } = composeEmail(report({ snapshot }));
    expect(text).toContain('Group: 3 riders');
    expect(text).toContain('Groups ahead: 1 (next has 4)');
    expect(text).toContain('Groups behind: 2 (next has 1)');
    expect(text).toContain('Ref gap: -2.5 s (watching)');
  });

  it('has no group lines when the snapshot has no group facts', () => {
    const { text } = composeEmail(report());
    expect(text).not.toContain('Group');
    expect(text).not.toContain('Ref gap');
  });

  it('puts no HTML in the body', () => {
    const { text } = composeEmail(report());
    expect(text).not.toMatch(/<\/?(html|body|div|p|br)\b/i);
  });

  it('replies to the contact when there is one', () => {
    expect(composeEmail(report({ contact: 'player@example.com' })).replyTo).toBe(
      'player@example.com',
    );
    expect('replyTo' in composeEmail(report())).toBe(false);
  });

  it('always attaches the snapshot as JSON', () => {
    const { attachments } = composeEmail(report());
    expect(attachments).toHaveLength(1);
    expect(attachments[0]?.filename).toBe('snapshot-abcd2345.json');
    const decoded = JSON.parse(Buffer.from(attachments[0]?.content ?? '', 'base64').toString());
    expect(decoded.v).toBe(1);
    expect(decoded.build).toBe('abc123');
  });

  it('attaches the screenshot without the data prefix', () => {
    const jpeg = Buffer.from('fakejpeg').toString('base64');
    const { attachments } = composeEmail(report({ image: `data:image/jpeg;base64,${jpeg}` }));
    expect(attachments.map((a) => a.filename)).toEqual([
      'snapshot-abcd2345.json',
      'screen-abcd2345.jpg',
    ]);
    expect(attachments[1]?.content).toBe(jpeg);
  });

  it('leaves a missing fact out, not blank', () => {
    const snapshot = { ...report().snapshot };
    delete snapshot.distanceM;
    const { text } = composeEmail(report({ snapshot, errors: [] }));
    expect(text).not.toContain('undefined');
    expect(text).not.toContain('Distance');
  });
});
