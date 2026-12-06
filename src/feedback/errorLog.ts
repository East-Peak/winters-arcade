import { LIMITS } from './report';

export interface ErrorLog {
  record(err: unknown): void;
  list(): string[];
  attach(target: Pick<Window, 'addEventListener'>): void;
}

const URL_WITH_TAIL = /\bhttps?:\/\/[^\s)"'<>]+/g;
const EMAIL = /[^\s@<>()"',;:]+@[^\s@<>()"',;:]+\.[^\s@<>()"',;:]+/g;

/** One line for a report: what it says, with web addresses cut to their path and no email address. */
function describe(err: unknown): string {
  let line: string;
  try {
    line = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    if (typeof err === 'object' && err !== null && !(err instanceof Error)) {
      line = JSON.stringify(err) ?? line;
    }
  } catch {
    line = 'unprintable error';
  }
  return line
    .replace(URL_WITH_TAIL, (url) => url.replace(/[?#].*$/, ''))
    .replace(EMAIL, '[email]')
    .replace(/\s+/g, ' ')
    .slice(0, LIMITS.errorChars);
}

/** The game's own last few errors and unhandled rejections: capped, cleaned, never raw console output. */
export function createErrorLog(): ErrorLog {
  const entries: string[] = [];
  const log: ErrorLog = {
    record(err) {
      entries.push(describe(err));
      if (entries.length > LIMITS.errors) entries.shift();
    },
    list: () => [...entries],
    attach(target) {
      target.addEventListener('error', (event) => {
        const failed = event as ErrorEvent;
        log.record(failed.error ?? failed.message);
      });
      target.addEventListener('unhandledrejection', (event) => {
        log.record((event as PromiseRejectionEvent).reason);
      });
    },
  };
  return log;
}
