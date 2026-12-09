#!/usr/bin/env python3
"""Extract sheet layers with native OSM filtering. Python 3.10+, osmium 4.x.

No network or root access. Output files are staged and atomically replaced only
after extraction succeeds. Distances use minor great-circle segments on a sphere.
"""
import argparse
from contextlib import ExitStack, closing
from datetime import datetime, timezone
import json
import math
import multiprocessing
import queue
import sys
import time
from pathlib import Path
import re
import sqlite3
import tempfile

import osmium

EARTH_M = 6371000.0


def dot(a, b):
    return sum(x*y for x, y in zip(a, b))


def cross(a, b):
    return (a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0])


def norm(a):
    return math.sqrt(dot(a, a))


def unit(a):
    n = norm(a)
    return tuple(x/n for x in a) if n else a


def vector(p):
    lat, lon = map(math.radians, p)
    return (math.cos(lat)*math.cos(lon), math.cos(lat)*math.sin(lon), math.sin(lat))


def angle(a, b):
    return math.atan2(norm(cross(a, b)), dot(a, b))


def on_arc(p, a, b):
    return angle(a, p) + angle(p, b) <= angle(a, b) + 1e-10


def point_arc(p, a, b):
    best = min(angle(p, a), angle(p, b))
    normal = unit(cross(a, b))
    if norm(normal) == 0:
        return best
    projection = unit(tuple(p[i] - dot(p, normal)*normal[i] for i in range(3)))
    for foot in (projection, tuple(-x for x in projection)):
        if norm(foot) and on_arc(foot, a, b):
            best = min(best, angle(p, foot))
    return best


def vector_distance(a, b, c, d):
    intersection = unit(cross(cross(a, b), cross(c, d)))
    if norm(intersection):
        for p in (intersection, tuple(-x for x in intersection)):
            if on_arc(p, a, b) and on_arc(p, c, d):
                return 0.0
    return EARTH_M * min(point_arc(a, c, d), point_arc(b, c, d),
                         point_arc(c, a, b), point_arc(d, a, b))


def segment_distance(a, b, c, d):
    return vector_distance(*(vector(p) for p in (a, b, c, d)))


def matches(kind, tags, selectors):
    for selector in selectors:
        if selector['element'] not in (kind, 'nwr', 'rel' if kind == 'relation' else kind):
            continue
        if all(f['key'] in tags and (
                f['op'] == 'exists' or
                (f['op'] == '=' and tags[f['key']] == f['value']) or
                (f['op'] == '~' and re.search(f['value'], tags[f['key']]) is not None))
               for f in selector['filters']):
            return True
    return False


def segments(points):
    return list(zip(points, points[1:])) if len(points) > 1 else [(points[0], points[0])]


def bounds(shapes, radius=0):
    """Conservative bounds for minor spherical arcs, including latitude bulges.

    Longitude is monotonic on a minor arc unless it crosses a pole/dateline.
    Any arc point is within half the arc length of an endpoint; Manhattan
    angular distance bounds that length from above. Deliberately loose for
    long segments, so endpoint-only boxes never lose crossing ways.
    """
    points = [p for shape in shapes for p in shape]
    if not points:
        return None
    south, north = min(p[0] for p in points), max(p[0] for p in points)
    west, east = min(p[1] for p in points), max(p[1] for p in points)
    bulge = max((min(180, abs(a[0]-b[0])+abs(a[1]-b[1]))/2
                 for shape in shapes for a, b in zip(shape, shape[1:])), default=0)
    pad = math.degrees(radius/EARTH_M)
    south, north = max(-90, south-bulge-pad), min(90, north+bulge+pad)
    if east-west >= 180 or south <= -90 or north >= 90:
        west, east = -180, 180
    else:
        lon_pad = math.degrees(math.asin(min(1, math.sin(min(math.pi/2, radius/EARTH_M)) /
                                            math.cos(math.radians(max(abs(south), abs(north)))))))
        west, east = west-lon_pad, east+lon_pad
        if west < -180 or east > 180:
            west, east = -180, 180
    return south, west, north, east


def overlaps(a, b):
    return a is not None and b is not None and a[0] <= b[2] and b[0] <= a[2] and a[1] <= b[3] and b[1] <= a[3]


def combined_bounds(boxes):
    return (min(b[0] for b in boxes), min(b[1] for b in boxes),
            max(b[2] for b in boxes), max(b[3] for b in boxes)) if boxes else None


class Corridor:
    def __init__(self, points, radius):
        self.box = bounds([points], radius)
        self.radius = radius
        self.center = vector(points[0])
        self.reach = 0
        self.segments = []
        for a, b in segments(points):
            av, bv = vector(a), vector(b)
            self.reach = max(self.reach, angle(self.center, av) + angle(av, bv))
            # A spherical cap around the arc midpoint contains the whole arc.
            self.segments.append((av, bv, unit(tuple(x+y for x, y in zip(av, bv))), angle(av, bv)/2))

    def contains(self, shapes):
        for shape in shapes:
            if not shape:
                continue
            for a, b in segments(shape):
                av, bv = vector(a), vector(b)
                mid = unit(tuple(x+y for x, y in zip(av, bv)))
                half = angle(av, bv)/2
                limit = half + self.reach + self.radius/EARTH_M
                if limit < math.pi and dot(mid, self.center) < math.cos(limit):
                    continue
                for c, d, center, reach in self.segments:
                    # Cheap dot-product cap rejection before exact segment distance.
                    limit = half + reach + self.radius/EARTH_M
                    if limit < math.pi and dot(mid, center) < math.cos(limit):
                        continue
                    if vector_distance(av, bv, c, d) <= self.radius:
                        return True
        return False


def geometry(points):
    return [dict(lat=lat, lon=lon) for lat, lon in points]


def extract(source, job, out, *, progress=None, staging=None):
    """Library entry point; CLI adds an independent watchdog around this work."""
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    with ExitStack() as stack:
        tmp = staging or stack.enter_context(tempfile.TemporaryDirectory(prefix='.osm-sheet-', dir=out))
        return _extract(source, job, out, tmp, progress or (lambda **values: None))


def _extract(source, job, out, tmp, progress):
    source, out = Path(source), Path(out)
    courses = job['courses']
    names = set()
    for course in courses:
        if not re.fullmatch(r'[a-z0-9-]+', course['id']) or course['id'] in names:
            raise ValueError('Invalid or duplicate course id')
        names.add(course['id'])
        if len(course['route']) < 2:
            raise ValueError('Route needs two points')
        layer_names = set()
        for layer in course['layers']:
            if not re.fullmatch(r'[a-z0-9-]+', layer['name']) or layer['name'] in layer_names:
                raise ValueError('Invalid or duplicate layer name')
            layer_names.add(layer['name'])
            if layer['output'] not in ('geom', 'center', 'geom-nodes-body') or layer['radiusM'] < 0:
                raise ValueError('Invalid output or radius')
    # Courses share specs: evaluate tag predicates once per distinct layer.
    all_layers = list({json.dumps(layer, sort_keys=True): layer
                       for course in courses for layer in course['layers']}.values())
    selector_keys = {id(layer): json.dumps(layer['selectors'], sort_keys=True)
                     for course in courses for layer in course['layers']}
    keys = sorted({f['key'] for layer in all_layers for selector in layer['selectors']
                   for f in selector['filters']})
    # An empty conjunction matches untagged objects, incompatible with this
    # extractor's tagged-feature contract. Reject instead of silently omitting.
    if any(not selector['filters'] for layer in all_layers for selector in layer['selectors']):
        raise ValueError('Selectors must include a tag filter')
    count, match_count, last_report = 0, 0, 0.0

    def report(phase, force=False):
        nonlocal last_report
        now = time.monotonic()
        if force or now-last_report >= 1:
            progress(phase=phase, objects=count, matches=match_count)
            last_report = now

    with ExitStack() as stack:
        db = stack.enter_context(closing(sqlite3.connect(str(Path(tmp)/'members.sqlite'))))
        db.execute('CREATE TABLE relations (id INTEGER PRIMARY KEY, data TEXT)')
        db.execute('CREATE TABLE geometry (kind TEXT, id INTEGER, data TEXT, PRIMARY KEY(kind,id))')
        selected = []

        report('relations', True)
        # Restrict entities at the reader: nodes/ways never cross into Python.
        for rel in osmium.FileProcessor(str(source), osmium.osm.RELATION):
            count += 1
            tags = dict(rel.tags)
            members = [(m.type, m.ref, m.role) for m in rel.members]
            db.execute('INSERT INTO relations VALUES (?,?)', (rel.id, json.dumps([tags, members])))
            if any(matches('relation', tags, layer['selectors']) for layer in all_layers):
                selected.append(rel.id)
            report('relations')
        needed = {'w': set(), 'n': set(), 'r': set()}

        def relation_data(ref):
            row = db.execute('SELECT data FROM relations WHERE id=?', (ref,)).fetchone()
            if row is None:
                return None
            return json.loads(row[0])

        def require(ref):
            if ref in needed['r']:
                return
            needed['r'].add(ref)
            data = relation_data(ref)
            if data is None:
                return
            for kind, member, _ in data[1]:
                if kind == 'r':
                    require(member)
                else:
                    needed[kind].add(member)

        for ref in selected:
            require(ref)
        outputs = []
        for course in courses:
            folder = Path(tmp)/course['id']
            folder.mkdir(parents=True, exist_ok=True)
            for layer in course['layers']:
                stream = stack.enter_context((folder/(layer['name']+'.json')).open('w'))
                stream.write('{"elements":[')
                line = course.get('lines', {}).get(str(layer.get('spacingM')), course['route'])
                outputs.append([layer, Corridor(line, layer['radiusM']), stream, True])

        combined = combined_bounds([output[1].box for output in outputs])

        def emit(kind, ref, tags, shapes, members=None, incomplete=False):
            nonlocal match_count
            box = bounds(shapes)
            if not overlaps(box, combined):
                return
            tag_matches = {}
            for output in outputs:
                layer, corridor, stream, first = output
                if not overlaps(box, corridor.box):
                    continue
                key = selector_keys[id(layer)]
                if key not in tag_matches:
                    tag_matches[key] = matches(kind, tags, layer['selectors'])
                if not tag_matches[key] or not corridor.contains(shapes):
                    continue
                if incomplete:
                    raise ValueError(f'Incomplete relation {ref} intersects a course; use a complete OSM extract')
                row = dict(type=kind, id=ref, tags=tags)
                if kind == 'node':
                    row.update(geometry(shapes[0])[0])
                elif layer['output'] == 'center':
                    points = [p for shape in shapes for p in shape]
                    row['center'] = dict(lat=(min(p[0] for p in points)+max(p[0] for p in points))/2,
                                         lon=(min(p[1] for p in points)+max(p[1] for p in points))/2)
                elif kind == 'way':
                    row['geometry'] = geometry(shapes[0])
                else:
                    row['members'] = members
                stream.write(('' if first else ',') + json.dumps(row, separators=(',', ':')))
                output[3] = False
                match_count += 1

        def store(kind, ref, points):
            db.execute('INSERT INTO geometry VALUES (?,?,?)', (kind, ref, json.dumps(points)))

        report('features', True)
        # Native location handling happens BEFORE KeyFilter. Untagged nodes
        # populate this sparse index without a Python callback. 150M locations
        # need roughly 2.4 GB (16 bytes each), independent of maximum OSM ID.
        processor = (osmium.FileProcessor(str(source), osmium.osm.NODE | osmium.osm.WAY)
                     .with_locations('sparse_mem_array')
                     .with_filter(osmium.filter.KeyFilter(*keys)))
        stored_ways = set()

        def way_points(way):
            points = []
            for node in way.nodes:
                if not node.location.valid():
                    if way.id not in needed['w'] and not any(
                            matches('way', dict(way.tags), layer['selectors']) for layer in all_layers):
                        return []
                    raise ValueError(f'Missing nodes for way {way.id}; use a complete OSM extract')
                points.append((node.lat, node.lon))
            return points

        for obj in processor:
            count += 1
            report('features')
            if obj.is_node():
                points = [(obj.location.lat, obj.location.lon)]
                emit('node', obj.id, dict(obj.tags), [points])
            else:
                points = way_points(obj)
                if obj.id in needed['w']:
                    store('w', obj.id, points)
                    stored_ways.add(obj.id)
                if points:
                    emit('way', obj.id, dict(obj.tags), [points])

        locations = processor.node_location_storage
        for ref in needed['n']:
            try:
                loc = locations.get(ref)
            except KeyError:
                continue
            if loc.valid():
                store('n', ref, [(loc.lat, loc.lon)])
        missing_ways = needed['w'] - stored_ways
        if missing_ways:
            report('relation-members', True)
            # A ways-only ID pass preserves untagged relation members without
            # opening a Python path for all untagged ways (or any nodes).
            locator = osmium.NodeLocationsForWays(locations)
            locator.ignore_errors()
            members = (osmium.FileProcessor(str(source), osmium.osm.WAY)
                       .with_filter(osmium.filter.IdFilter(missing_ways))
                       .with_filter(locator))
            for way in members:
                count += 1
                report('relation-members')
                store('w', way.id, way_points(way))

        def read_geometry(kind, ref):
            row = db.execute('SELECT data FROM geometry WHERE kind=? AND id=?', (kind, ref)).fetchone()
            if row is None:
                return None
            return json.loads(row[0])

        def relation_shapes(ref, visiting):
            if ref in visiting:
                return [], False  # Cyclic membership adds no geometry.
            data = relation_data(ref)
            if data is None:
                return [], True
            shapes, incomplete = [], False
            for kind, member, _ in data[1]:
                if kind == 'r':
                    child_shapes, missing = relation_shapes(member, visiting | {ref})
                    shapes.extend(child_shapes)
                    incomplete |= missing
                else:
                    points = read_geometry(kind, member)
                    if points is None:
                        incomplete = True
                    else:
                        shapes.append(points)
            return shapes, incomplete

        report('assemble-relations', True)
        incomplete_relations = 0
        for ref in selected:
            report('assemble-relations')
            tags, members = relation_data(ref)
            shapes, incomplete = relation_shapes(ref, set())
            incomplete_relations += int(incomplete)
            emit('relation', ref, tags, shapes,
                 [dict(role=role, geometry=geometry(read_geometry(kind, member) or []))
                  for kind, member, role in members if kind == 'w'], incomplete)
        for _, _, stream, _ in outputs:
            stream.write(']}\n')
        out.mkdir(parents=True, exist_ok=True)
        (Path(tmp)/'meta.json').write_text(json.dumps(dict(file=source.name,
            incompleteRelations=incomplete_relations,
            timestamp=datetime.fromtimestamp(source.stat().st_mtime, timezone.utc).isoformat(),
            extractedAt=datetime.now(timezone.utc).isoformat()), indent=2)+'\n')

        # Every stream is complete before any destination is replaced. Staging
        # is on the output filesystem, so each rename is atomic, including meta.
        for _, _, stream, _ in outputs:
            stream.close()
        report('publishing', True)
        for course in courses:
            (out/course['id']).mkdir(parents=True, exist_ok=True)
            for layer in course['layers']:
                relative = Path(course['id'])/(layer['name']+'.json')
                (Path(tmp)/relative).replace(out/relative)
        (Path(tmp)/'meta.json').replace(out/'meta.json')
        report('complete', True)


def worker(source, job, out, staging, updates):
    try:
        extract(source, job, out, staging=staging, progress=lambda **v: updates.put(v))
    except Exception as error:
        print(f'Extraction failed: {error}', file=sys.stderr, flush=True)
        raise SystemExit(1)


def positive_seconds(value):
    value = float(value)
    if not math.isfinite(value) or value <= 0:
        raise argparse.ArgumentTypeError('must be a positive finite number')
    return value


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('job', type=Path)
    parser.add_argument('--out', required=True, type=Path)
    parser.add_argument('--limit-seconds', type=positive_seconds)
    parser.add_argument('--progress-seconds', type=positive_seconds, default=30,
                        help='heartbeat interval, at most 30 seconds (default: 30)')
    args = parser.parse_args()
    job = json.loads(args.job.read_text())
    args.out.mkdir(parents=True, exist_ok=True)
    # A separate process is necessary: native scans can hold the GIL, preventing
    # Python threads, signal handlers, and iterator-based timers from running.
    context = multiprocessing.get_context('spawn')
    updates = context.Queue()
    started = time.monotonic()
    state = dict(phase='starting', objects=0, matches=0)
    interval = min(30, args.progress_seconds)
    next_report = started
    with tempfile.TemporaryDirectory(prefix='.osm-sheet-', dir=args.out) as staging:
        process = context.Process(target=worker, args=(args.source, job, args.out, staging, updates))
        process.start()
        try:
            while True:
                now = time.monotonic()
                try:
                    while True:
                        state = updates.get_nowait()
                except queue.Empty:
                    pass
                if now >= next_report or not process.is_alive():
                    print(f"[{state['phase']}] objects read (after native filters)={state['objects']:,} "
                          f"matches={state['matches']:,} elapsed={now-started:.1f}s", file=sys.stderr, flush=True)
                    next_report = now+interval
                if not process.is_alive():
                    process.join()
                    return process.exitcode
                if args.limit_seconds is not None and now-started >= args.limit_seconds:
                    print(f'Time limit exceeded ({args.limit_seconds:g} seconds); extraction aborted.',
                          file=sys.stderr, flush=True)
                    return 124
                time.sleep(min(.05, interval))
        finally:
            if process.is_alive():
                process.terminate()
                process.join(timeout=1)
                if process.is_alive():
                    process.kill()
                    process.join()
            updates.close()
            updates.join_thread()


if __name__ == '__main__':
    raise SystemExit(main())
