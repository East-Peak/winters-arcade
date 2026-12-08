# Data notice: Berkeley Hills route

`route.gpx` and everything compiled from it (`out/road.json`, `out/draft.json`, `out/review.html`, `out/sheet.json`, `out/sheet.html`, and the cached responses in `cache/sheet/`) carry this notice. The game's code stays MIT; this data does not.

- **Road geometry:** © OpenStreetMap contributors, available under the Open Database License 1.0 (https://opendatacommons.org/licenses/odbl/1-0/). Credit line: "Map data © OpenStreetMap contributors". Derived road files must stay under the same license.
- **Heights:** U.S. Geological Survey 3D Elevation Program, public domain.
- **Source:** berkeleyomnium.com/courses/bhrr.gpx (the one-lap route file the race's organizer publishes), fetched 2026-12-07.
- **Course sheet (`out/sheet.json`, `out/sheet.html`, `cache/sheet/`)**, built by `npm run course:sheet` from free public sources; only coordinates and dates are sent out:
  - **Weather:** Open-Meteo historical archive, CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Credit line: "Weather data by Open-Meteo.com". The free API is for non-commercial use; a commercial release needs a paid plan.
  - **Tree canopy and land cover:** U.S. Geological Survey / Multi-Resolution Land Characteristics Consortium, National Land Cover Database 2021, public domain. Credit line: "USGS / MRLC NLCD 2021".
  - **Aerial photos (links only, nothing stored):** USGS National Map, NAIP orthoimagery, public domain. Credit line: "USGS, USDA, The National Map: Orthoimagery".
  - **Water, roads and landmarks:** © OpenStreetMap contributors, Open Database License 1.0, as above; derived files stay under the same license.
  - **Landmark names and links:** Wikidata, CC0. Wikimedia Commons photos are listed by page URL, author and license for reference only; none is stored or shipped.
