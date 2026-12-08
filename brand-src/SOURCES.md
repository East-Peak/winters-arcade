# Podium brand sources

The inputs of `scripts/make-podium-atlas.py`, which packs them into `public/brand/podium-atlas.webp`. The artwork is
only scaled and placed on a plain cream tile; it is never recolored or redrawn.

- `partners/*.png`: each logo is the partner's own artwork as it stands on the Dolce Vita Cycling partner slide (the
  club's holiday-party deck). One file per partner.
- `club/dvr-cream.svg`, `club/wave-tight.webp`: the club's DVR mark and its wave pattern, from dolce.bike.
- `club/reversible-lockup-cream.svg`: the club's full lockup, from dolce.bike. Kept as a source; the atlas does not use
  it (its "California" line is set upside down by design, which reads as a mistake on a wall).

RacelineIQ publishes no logo file, so it has none here: the podium letters its name on a tile of the same style.
The club colors are in `src/track/courses/sponsors.ts`, taken from the club site's stylesheet.
