import { createHash } from 'node:crypto';

/**
 * A running SHA-256 over the exact bits of doubles. Every step of a race goes in, so one
 * step's divergence anywhere changes every later reading. Byte order is the machine's own,
 * which is fine for goldens pinned to one machine.
 */
export interface Digest {
  add(values: readonly number[]): void;
  /** The digest so far, as hex; the digest can keep growing afterwards. */
  hex(): string;
}

export function createDigest(): Digest {
  const hash = createHash('sha256');
  return {
    add(values) {
      hash.update(new Uint8Array(Float64Array.from(values).buffer));
    },
    hex: () => hash.copy().digest('hex'),
  };
}
