import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

// Byte pins at 8571eec, before measured frontage rendering. No golden recordings
// exist for Berkeley or Pescadero; keep their definitions and compiled inputs intact.
const pins = [
  [
    'src/track/courses/winters.ts',
    '872d17b43ed6653e83c3aea08654c411a71652477e4e520d0bc19b4021febeb5',
  ],
  [
    'src/track/courses/slice.ts',
    'f74b31225e41b7cee69d0030961d14f88a80f5843429788a36802c27aa16fa5b',
  ],
  [
    'src/track/courses/berkeley.ts',
    '4578a94c7e408287a3138e50984fa687a366710dfb43b36776346fd907486098',
  ],
  [
    'src/track/courses/pescadero.ts',
    'd5085e70f658009517efeeb4f8a2a52aef259861615dc6b4eb5a2ee89d2478fe',
  ],
  [
    'courses-src/berkeley-hills/out/game.json',
    '1e3e64c6c84266d731e542741ba5d2adc9a5c683f1db8987b7ed5f63e3341006',
  ],
  [
    'courses-src/berkeley-hills/out/road.json',
    '32307b92aecea98d9a867b729364d1a92e4ace29f4fc515b83aa311c926ff234',
  ],
  [
    'courses-src/pescadero/out/game.json',
    'd868e47441db9b01400c4a138c4dc8e67a47fc94d7144b95af31e16536c92da5',
  ],
  [
    'courses-src/pescadero/out/road.json',
    '3d1eeb5cdfbe0ff41e46d39b30ed214fcb89747007f49fa92f96cda2c6fe9f55',
  ],
] as const;
it.each(pins)('keeps shipped definition byte-identical: %s', (file, hash) => {
  expect(createHash('sha256').update(readFileSync(file)).digest('hex')).toBe(hash);
});
