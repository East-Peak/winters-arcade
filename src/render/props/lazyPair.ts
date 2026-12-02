import type { BufferGeometry } from 'three';

/** A near model and a far one of the same thing, each built the first time it is asked for, once per key. */
export interface LazyPair {
  readonly near: () => BufferGeometry;
  readonly far: () => BufferGeometry;
}

const pairs = new Map<string, LazyPair>();
const built = new Map<string, BufferGeometry>();

/** The pair for `key`: `make(true)` is the near lump, `make(false)` the far one. Nothing is built until a model is wanted. */
export function lazyPair(
  key: string,
  make: (near: boolean) => { build(): BufferGeometry },
): LazyPair {
  let pair = pairs.get(key);
  if (!pair) {
    const get = (near: boolean) => (): BufferGeometry => {
      const id = `${key}|${near}`;
      let g = built.get(id);
      if (!g) {
        g = make(near).build();
        built.set(id, g);
      }
      return g;
    };
    pair = { near: get(true), far: get(false) };
    pairs.set(key, pair);
  }
  return pair;
}
