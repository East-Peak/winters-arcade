#!/usr/bin/env python3
"""Extract sheet layers in two OSM passes. Python 3.10+, pip install osmium.

No network or root access. Node locations and relation geometry use temporary disk
storage; output is streamed. Distances use minor great-circle segments on a sphere.
"""
import argparse
from contextlib import ExitStack
from datetime import datetime, timezone
import json
import math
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


class Corridor:
    def __init__(self, points, radius):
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


def extract(source, job, out):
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
    all_layers = [layer for course in courses for layer in course['layers']]
    with tempfile.TemporaryDirectory(prefix='osm-sheet-') as tmp, ExitStack() as stack:
        db = stack.enter_context(sqlite3.connect(str(Path(tmp)/'members.sqlite')))
        db.execute('CREATE TABLE relations (id INTEGER PRIMARY KEY, data TEXT)')
        db.execute('CREATE TABLE geometry (kind TEXT, id INTEGER, data TEXT, PRIMARY KEY(kind,id))')
        selected = []

        class Relations(osmium.SimpleHandler):
            def relation(self, rel):
                tags = dict(rel.tags)
                members = [(m.type, m.ref, m.role) for m in rel.members]
                db.execute('INSERT INTO relations VALUES (?,?)', (rel.id, json.dumps([tags, members])))
                if any(matches('relation', tags, layer['selectors']) for layer in all_layers):
                    selected.append(rel.id)

        Relations().apply_file(str(source))  # Pass 1, no node location index.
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
            folder = out/course['id']
            folder.mkdir(parents=True, exist_ok=True)
            for layer in course['layers']:
                stream = stack.enter_context((folder/(layer['name']+'.json')).open('w'))
                stream.write('{"elements":[')
                line = course.get('lines', {}).get(str(layer.get('spacingM')), course['route'])
                outputs.append([layer, Corridor(line, layer['radiusM']), stream, True])

        def emit(kind, ref, tags, shapes, members=None, incomplete=False):
            for output in outputs:
                layer, corridor, stream, first = output
                if not matches(kind, tags, layer['selectors']) or not corridor.contains(shapes):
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

        def store(kind, ref, points):
            db.execute('INSERT INTO geometry VALUES (?,?,?)', (kind, ref, json.dumps(points)))

        class Features(osmium.SimpleHandler):
            def node(self, node):
                tags = dict(node.tags)
                if node.id in needed['n'] or any(matches('node', tags, l['selectors']) for l in all_layers):
                    points = [(node.location.lat, node.location.lon)]
                    if node.id in needed['n']:
                        store('n', node.id, points)
                    emit('node', node.id, tags, [points])

            def way(self, way):
                tags = dict(way.tags)
                if way.id not in needed['w'] and not any(matches('way', tags, l['selectors']) for l in all_layers):
                    return
                if any(not n.location.valid() for n in way.nodes):
                    raise ValueError(f'Missing nodes for way {way.id}; use a complete OSM extract')
                points = [(n.lat, n.lon) for n in way.nodes]
                if way.id in needed['w']:
                    store('w', way.id, points)
                if points:
                    emit('way', way.id, tags, [points])

        Features().apply_file(str(source), locations=True, idx=f'sparse_file_array,{tmp}/locations')  # Pass 2.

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

        incomplete_relations = 0
        for ref in selected:
            tags, members = relation_data(ref)
            shapes, incomplete = relation_shapes(ref, set())
            incomplete_relations += int(incomplete)
            emit('relation', ref, tags, shapes,
                 [dict(role=role, geometry=geometry(read_geometry(kind, member) or []))
                  for kind, member, role in members if kind == 'w'], incomplete)
        for _, _, stream, _ in outputs:
            stream.write(']}\n')
        out.mkdir(parents=True, exist_ok=True)
        (out/'meta.json').write_text(json.dumps(dict(file=source.name,
            incompleteRelations=incomplete_relations,
            timestamp=datetime.fromtimestamp(source.stat().st_mtime, timezone.utc).isoformat(),
            extractedAt=datetime.now(timezone.utc).isoformat()), indent=2)+'\n')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('job', type=Path)
    parser.add_argument('--out', required=True, type=Path)
    args = parser.parse_args()
    extract(args.source, json.loads(args.job.read_text()), args.out)


if __name__ == '__main__':
    main()
