# Copper Valley Circuit Race route sources

- Course (organizer's 2026 flyer): from Copper Town Square (Tower St) west, then left onto Little John Road, a closed, divided, rolling road, 2 3/4 miles out and 2 3/4 miles back with hairpin turnarounds at each end. The race does not go around the Town Square.
- Direction: out and back, so shape is out-and-back (not a loop). Southbound on Little John Road, then back the same way.
- Lap: 5.61 mi routed against 5.5 mi published (2.75 mi each way).
- Flyer: https://www.velopromo.com/_files/ugd/eb74ca_a7f42c82d0d54362be18028da60cc96c.pdf
- Event page: https://ncnca.org/event/copper-valley-circuit-race-7/
- Road coordinates: OpenStreetMap map API (https://api.openstreetmap.org); waypoints sit on the southbound carriageway only, since the car router treats the two sides as one-way.
- Route repair (2026-12-09): the router left a back-and-forth spur near the start (outbound vertices 21 to 27, and their mirror on the way back) and the compiler rejects the 166 degree turn it makes. Those 14 points were removed from route.gpx; the lap went from 5.61 mi to 5.40 mi (published 5.5 mi). The original file is in git history.
