import { LIMITS } from './report';

export interface ErrorLog {
  record(err: unknown): void;
  list(): string[];
  attach(target: Pick<Window, 'addEventListener'>): void;
}

const EMAIL = /[^\s@<>()"',;:]+@[^\s@<>()"',;:]+\.[^\s@<>()"',;:]+/g;
/** A query string (a "?" with key=value pairs after it) runs to the end of its word, fragment included. */
const QUERY = /\?[^\s=]*=\S*/g;
/** A "#fragment" on a path or address; a "#" after a space ("Error #5") is just a number sign. */
const FRAGMENT = /(?<=[\w/.\-~%])#\S*/g;

/** What an error says, and no more: name and message of an error-like value, a string as is, else its kind. */
function said(err: unknown): string {
  try {
    if (typeof err === 'string') return err;
    if (typeof err === 'object' && err !== null && 'message' in err) {
      const { name, message } = err as { name?: unknown; message?: unknown };
      if (typeof message === 'string') {
        return `${typeof name === 'string' && name ? name : 'Error'}: ${message}`;
      }
    }
  } catch {
    // A property that throws is not worth reading.
  }
  return `non-error value (${typeof err})`;
}

/** One line for a report: no query strings or fragments, no email address, within the cap. */
function describe(err: unknown): string {
  return said(err)
    .replace(QUERY, '')
    .replace(FRAGMENT, '')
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
