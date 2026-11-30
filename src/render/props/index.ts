import { fenceProps } from './fences';
import type { PropSpec } from './propHarness';
import { poleProps } from './poles';
import { signProps } from './signs';

export type { PropSpec } from './propHarness';
export { PropBuilder } from './propKit';

/** Every prop in the library, for the contact sheet and for placement passes. */
export const PROP_LIBRARY: readonly PropSpec[] = [...fenceProps, ...poleProps, ...signProps];
