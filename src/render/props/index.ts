import { dressingProps } from './courseDressing';
import { residentialProps } from './residential';
import { officialProps } from './officials';
import { animalProps } from './animals';
import { farmBuildingProps } from './farmBuildings';
import { farmEquipmentProps } from './farmEquipment';
import { fenceProps } from './fences';
import type { PropSpec } from './propHarness';
import { natureProps } from './nature';
import { poleProps } from './poles';
import { ruralHomeProps } from './ruralHomes';
import { signProps } from './signs';
import { rangeSignProps } from './rangeSigns';
import { fieldProps } from './fieldProps';
import { landmarkProps } from './landmarks';
import { ranchProps } from './ranchProps';
import { spectatorProps } from './spectators';
import { structureProps } from './structures';
import { townProps } from './townBlocks';

import { goldRushProps } from './goldRush';
import { hillTownProps } from './hillTown';

export type { PropSpec } from './propHarness';
export { PropBuilder } from './propKit';

/** Every prop in the library, for the contact sheet and for placement passes. */
export const PROP_LIBRARY: readonly PropSpec[] = [
  ...hillTownProps,
  ...goldRushProps,
  ...residentialProps,
  ...dressingProps,
  ...fenceProps,
  ...poleProps,
  ...signProps,
  ...farmBuildingProps,
  ...farmEquipmentProps,
  ...ruralHomeProps,
  ...townProps,
  ...structureProps,
  ...natureProps,
  ...spectatorProps,
  ...officialProps,
  ...rangeSignProps,
  ...ranchProps,
  ...landmarkProps,
  ...fieldProps,
  ...animalProps,
];
