# Character and model style guide

Reference picture: `docs/style/racer-reference.jpg`, chosen by the owner on
2026-12-09 ("G1 for now"). It is generated concept art, recorded as generated:
a target for proportion and read, never copied pixel for pixel.

Judge riders from the race camera first; side views are for checking joints. Fun and toy-like beats realistic.

## The look in one line

An arcade action-figure toy of a current pro road racer: slightly exaggerated,
toy-like joints, bold flat-shaded shapes. Not a bobblehead, not realistic.

## Where the exaggeration goes

| Part                   | Scale against a real rider | Note                                       |
| ---------------------- | -------------------------- | ------------------------------------------ |
| Head                   | about 1.3x                 | Down from the old 1.5x                     |
| Thighs                 | about 1.15x girth          | Fit racer, mild toy exaggeration           |
| Glutes                 | about 1.1x                 | Hips about shoulder width                  |
| Calves                 | about 1.05x girth          | Always clearly thinner than the thigh      |
| Knees, ankles, wrists  | 1.0x or less               | Narrow joints make the masses read         |
| Hands                  | about 1.3x                 | Shaped palms and wrapping fingers          |
| Shoes                  | about 1.15x                | Tapered road toe, thin sole, pedal contact |
| Shoulders, chest, arms | 1.0x                       | A racer's slim upper body, no bodybuilder  |

Mass order, top to bottom of the leg, in every pose and body type:
hips and glutes, then mid-thigh, then calf, then knee, then ankle.

## Kit lines (current pro road kit)

- Jersey: close fit, sleeves to just above the elbow, low collar, full zip,
  one simple side panel and sleeve band.
- Bib shorts: to just above the knee, wide flat gripper band.
- Socks: tall, to mid-calf.
- Shoes: low profile, white by default, two dials.
- Helmet: rounded, a few large vents, front edge just above the brows, sides
  to the top of the ears, straps. No pointed tail.
- Glasses: seeded wrap shield, half-frame sport pair, rimless shield or square retro frame; coordinated black, white, accent or gray frames, smoke/blue/rose/light-gray lenses, about 10% bare eyes. Facial hair about 30%: about 15% chevron or handlebar mustaches, with separate stubble and beard options in hair color.
- Seeded variety: all eight skin tones remain available. Fair, light and light-tan
  total 75%, medium/olive 15%, darker tones 10%; flat color includes natural tan
  variation without freckles. Hair: brown and dark brown 30% each, black 20%,
  blond 10%, red and gray 5% each. `CAST_WEIGHTS` is the shared, tunable
  art-direction table for riders and roadside people, not a demographic estimate.
  Canonical roster allocation and 10,000 hashed identities stay within three
  percentage points of those targets. A twelve-rider field has at least two skin
  tones; no four-tone or evenly spread palette requirement. Canonical identity
  colors persist when field size or grid order changes.
- Bars: narrow, clearly narrower than the shoulders, hoods turned inward,
  forearms close together.
- Hoods: low and short, in line with the bar top; the reference picture's hoods are too tall.
- Position: hands on the hoods, bent elbows, flat back, sit bones on the wide
  part of the saddle.

## Rules for every model, not only riders

1. Ask what a person who knows the real object would find wrong at a glance.
   Defining parts come first: a windmill has blades, a pickup has an open bed,
   a helmet has a visor or vents.
2. Exaggerate mass and simplify detail; never drop the part that makes the
   object recognizable.
3. Contact is necessary and not sufficient: hands hold, feet stand, riders
   sit, and the pose must also read from the side at game distance.
4. Every model change is rendered and compared against its reference picture
   before the owner sees it. An art-director pass (Astra) reviews the render.

## Tuning

The `toy` preset is the race default: broad boxy back, raised shoulders, large helmet, chunky limbs and shoes. `pro` preserves the slimmer proportions above. Select with `?style=toy` or `?style=pro` in dev mode.

Scales above live in one style table in code. Change the table, not the
geometry builders.
