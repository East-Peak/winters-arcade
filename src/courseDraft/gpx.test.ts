import { describe, expect, it } from 'vitest';
import { lapTrack, parseGpx } from './gpx';

const XML = `<?xml version="1.0"?>
<gpx version="1.1"><metadata><name>Meta</name></metadata>
<trk><name>Rollout &amp; start</name><trkseg>
<trkpt lat="37.1" lon="-122.1"/>
<trkpt lat="37.2" lon="-122.2"/>
</trkseg></trk>
<trk><name>One lap</name><trkseg>
<trkpt lat="37.1" lon="-122.1"><ele>10.5</ele></trkpt>
<trkpt lat="37.2" lon="-122.2"><ele>12</ele></trkpt>
<trkpt lat="37.1" lon="-122.1"><ele>10.5</ele></trkpt>
</trkseg></trk></gpx>`;

describe('parseGpx', () => {
  it('reads every track with its name and points', () => {
    const tracks = parseGpx(XML);
    expect(tracks.map((t) => t.name)).toEqual(['Rollout & start', 'One lap']);
    expect(tracks[1]?.points[1]).toEqual({ lat: 37.2, lon: -122.2, ele: 12 });
  });

  it('leaves height out of a point that has none', () => {
    expect(parseGpx(XML)[0]?.points[0]).toEqual({ lat: 37.1, lon: -122.1 });
  });

  it('throws on a point whose coordinates are not numbers', () => {
    expect(() => parseGpx('<trk><name>x</name><trkpt lat="a" lon="1"/></trk>')).toThrow(/trkpt/);
  });

  it('throws when the file has no track', () => {
    expect(() => parseGpx('<gpx></gpx>')).toThrow(/no track/);
  });

  it('reads data only: markup inside a name is text, never run', () => {
    const tracks = parseGpx(
      '<trk><name>&lt;script&gt;x&lt;/script&gt;</name><trkpt lat="1" lon="2"/></trk>',
    );
    expect(tracks[0]?.name).toBe('<script>x</script>');
  });
});

describe('lapTrack', () => {
  it('returns the named track when every point has a height', () => {
    expect(lapTrack(parseGpx(XML), 'One lap').points).toHaveLength(3);
  });

  it('throws on a missing name', () => {
    expect(() => lapTrack(parseGpx(XML), 'Nope')).toThrow(/Nope/);
  });

  it('throws when the track has points without heights', () => {
    expect(() => lapTrack(parseGpx(XML), 'Rollout & start')).toThrow(/height/);
  });
});
