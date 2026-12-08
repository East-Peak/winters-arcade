import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / 'osm-extract-layers.py'
spec = importlib.util.spec_from_file_location('extractor', SCRIPT)
extractor = importlib.util.module_from_spec(spec)
spec.loader.exec_module(extractor)


def layer(name, element, key, value=None, output='geom', radius=300):
    return dict(name=name, radiusM=radius, spacingM=500, output=output,
                selectors=[dict(element=element, filters=[dict(key=key, op='=' if value else 'exists', **({'value': value} if value else {}))])])


class ExtractTests(unittest.TestCase):
    def test_all_courses_and_shapes_in_two_passes(self):
        layers = [layer('water', 'nwr', 'natural', 'water'),
                  layer('river', 'way', 'waterway', 'river', radius=10),
                  layer('sea', 'way', 'natural', 'coastline'),
                  layer('roads', 'way', 'highway'),
                  layer('near', 'nwr', 'historic', output='geom-nodes-body'),
                  layer('center', 'nwr', 'natural', 'water', output='center')]
        course = dict(id='test-course', route=[[-.01, 0], [.01, 0]], layers=layers)
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp)
            extractor.extract(Path(__file__).parent / 'fixtures/layers.osm', {'courses': [course, dict(course, id='second-course')]}, out)
            def rows(name, course='test-course'):
                return json.loads((out / course / (name+'.json')).read_text())['elements']
            self.assertEqual([e['id'] for e in rows('water')], [11, 20])
            self.assertEqual([e['id'] for e in rows('river')], [10])  # crossing between distant nodes
            self.assertEqual(rows('river'), rows('river', 'second-course'))
            self.assertEqual([e['id'] for e in rows('sea')], [13])
            self.assertEqual([e['id'] for e in rows('roads')], [14])
            self.assertEqual(rows('near')[0]['lat'], .0001)
            self.assertEqual(len(rows('water')[1]['members']), 2)
            self.assertEqual(rows('water')[1]['members'][0]['role'], 'outer')
            self.assertEqual(rows('center')[0]['center'], {'lat': .0015, 'lon': .0015})
            self.assertNotIn('geometry', rows('center')[0])
            self.assertEqual(json.loads((out/'meta.json').read_text())['file'], 'layers.osm')

    def test_segment_distance_and_selector_conjunction(self):
        self.assertLess(extractor.segment_distance((0,-.1),(0,.1),(-.1,0),(.1,0)), .001)
        self.assertGreater(extractor.segment_distance((0,0),(0,.01),(1,0),(1,.01)), 100000)
        self.assertFalse(extractor.matches('way', {'bridge': 'yes'}, [dict(element='nwr', filters=[dict(key='bridge', op='exists'), dict(key='highway', op='exists')])]))
        self.assertTrue(extractor.matches('way', {'railway':'rail'}, [dict(element='way', filters=[dict(key='railway',op='~',value='^(rail|light_rail)$')])]))


class PerformanceTests(unittest.TestCase):
    def test_far_features_reject_without_visiting_every_route_segment(self):
        from unittest.mock import patch
        corridor = extractor.Corridor([(37+i*.0001, -122) for i in range(1000)], 300)
        with patch.object(extractor, 'dot', wraps=extractor.dot) as calls:
            self.assertFalse(corridor.contains([[(35,-120), (35.01,-120)]]))
            self.assertLess(calls.call_count, 50)

class IncompleteTests(unittest.TestCase):
    def test_unrelated_missing_relation_members_do_not_abort(self):
        fixture = (Path(__file__).parent/'fixtures/layers.osm').read_text()
        extra = '<relation id="99"><member type="way" ref="12" role="outer"/><member type="way" ref="999" role="outer"/><tag k="natural" v="water"/></relation>'
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp)/'incomplete.osm'
            source.write_text(fixture.replace('</osm>', extra+'</osm>'))
            job = {'courses': [dict(id='test', route=[[-.01,0],[.01,0]], layers=[layer('water','nwr','natural','water')])]}
            extractor.extract(source, job, Path(tmp)/'out')
            meta = json.loads((Path(tmp)/'out/meta.json').read_text())
            self.assertEqual(meta['incompleteRelations'], 1)

    def test_near_incomplete_relation_fails_instead_of_writing_partial_geometry(self):
        fixture = (Path(__file__).parent/'fixtures/layers.osm').read_text()
        extra = '<relation id="99"><member type="way" ref="11" role="outer"/><member type="way" ref="999" role="outer"/><tag k="natural" v="water"/></relation>'
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp)/'incomplete.osm'
            source.write_text(fixture.replace('</osm>', extra+'</osm>'))
            job = {'courses': [dict(id='test', route=[[-.01,0],[.01,0]], layers=[layer('water','nwr','natural','water')])]}
            with self.assertRaisesRegex(ValueError, 'Incomplete relation'):
                extractor.extract(source, job, Path(tmp)/'out')

class PbfTests(unittest.TestCase):
    def test_pbf_uses_two_passes_for_multiple_courses(self):
        from unittest.mock import patch
        fixture = Path(__file__).parent/'fixtures/layers.osm'
        with tempfile.TemporaryDirectory() as tmp:
            pbf = Path(tmp)/'fixture.osm.pbf'
            writer = extractor.osmium.SimpleWriter(str(pbf))
            class Copy(extractor.osmium.SimpleHandler):
                def node(self, obj): writer.add_node(obj)
                def way(self, obj): writer.add_way(obj)
                def relation(self, obj): writer.add_relation(obj)
            Copy().apply_file(str(fixture))
            writer.close()
            passes = []
            class Counted(extractor.osmium.SimpleHandler):
                def apply_file(self, *args, **kwargs):
                    passes.append(args[0])
                    return super().apply_file(*args, **kwargs)
            course = dict(id='one', route=[[-.01,0],[.01,0]], layers=[layer('water','nwr','natural','water')])
            with patch.object(extractor.osmium, 'SimpleHandler', Counted):
                extractor.extract(pbf, {'courses': [course, dict(course, id='two')]}, Path(tmp)/'out')
            self.assertEqual(len(passes), 2)
            rows = json.loads((Path(tmp)/'out/one/water.json').read_text())['elements']
            self.assertEqual([e['id'] for e in rows], [11,20])

if __name__ == '__main__':
    unittest.main()
