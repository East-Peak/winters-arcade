import importlib.util
import json
import math
import os
import subprocess
import sys
import time
from unittest.mock import patch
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
    def test_all_courses_and_shapes(self):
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
            golden = json.loads((Path(__file__).parent/'fixtures/layers-golden.json').read_text())
            for name, expected in golden.items():
                self.assertEqual((out/'test-course'/name).read_text(), expected)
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

    def test_near_incomplete_relation_warns_and_preserves_closed_members(self):
        fixture = (Path(__file__).parent/'fixtures/layers.osm').read_text()
        extra = '<relation id="99"><member type="way" ref="11" role="outer"/><member type="way" ref="999" role="outer"/><tag k="natural" v="water"/></relation>'
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp)/'incomplete.osm'
            source.write_text(fixture.replace('</osm>', extra+'</osm>'))
            job = {'courses': [dict(id='test', route=[[-.01,0],[.01,0]], layers=[layer('water','nwr','natural','water')])]}
            summary = extractor.extract(source, job, Path(tmp)/'out')
            result = json.loads((Path(tmp)/'out/test/water.json').read_text())
            self.assertEqual([e['id'] for e in result['elements']], [11,20,99])
            self.assertEqual(result['warnings'][0]['relationId'], 99)
            self.assertEqual(result['warnings'][0]['missingMembers'], 1)
            self.assertEqual(summary['courses']['test']['warnings'], result['warnings'])
            self.assertEqual(summary['warnings'][0]['missingMembers'], 1)

    def test_missing_node_in_member_way_is_a_missing_member(self):
        fixture = (Path(__file__).parent/'fixtures/layers.osm').read_text()
        fixture = fixture.replace('<relation id="20">', '<way id="18"><nd ref="3"/><nd ref="999"/></way><relation id="20">')
        fixture = fixture.replace('<member type="way" ref="15"', '<member type="way" ref="18" role="outer"/><member type="way" ref="15"')
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp)/'incomplete.osm'
            source.write_text(fixture)
            summary = extractor.extract(source, {'courses': [dict(id='test', route=[[-.01,0],[.01,0]],
                layers=[layer('water','nwr','natural','water')])]}, Path(tmp)/'out')
            self.assertEqual(summary['failedCourses'], [])
            self.assertEqual(summary['warnings'][0]['missingMembers'], 1)

    def test_incomplete_relation_does_not_emit_an_orphan_hole(self):
        fixture = (Path(__file__).parent/'fixtures/layers.osm').read_text()
        extra = '<relation id="99"><member type="way" ref="11" role="inner"/><member type="way" ref="999" role="outer"/><tag k="natural" v="water"/></relation>'
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp)/'hole.osm'
            source.write_text(fixture.replace('</osm>', extra+'</osm>'))
            extractor.extract(source, {'courses': [dict(id='test', route=[[-.01,0],[.01,0]],
                layers=[layer('water','nwr','natural','water')])]}, Path(tmp)/'out')
            result = json.loads((Path(tmp)/'out/test/water.json').read_text())
            self.assertNotIn(99, [e['id'] for e in result['elements']])
            self.assertEqual(result['warnings'][0]['relationId'], 99)

    def test_empty_and_outer_roles_join_as_in_consumer(self):
        members = [dict(role='', geometry=extractor.geometry([(0,0),(0,1),(1,1)])),
                   dict(role='outer', geometry=extractor.geometry([(1,1),(1,0),(0,0)]))]
        self.assertEqual(extractor.closed_members(members), (members, 0))

    def test_open_relation_chain_is_skipped_with_warning(self):
        xml = '<osm version="0.6"><node id="1" lat="0" lon="-.1"/><node id="2" lat="0" lon=".1"/>'
        xml += '<way id="3"><nd ref="1"/><nd ref="2"/></way>'
        xml += '<relation id="4"><member type="way" ref="3" role="outer"/><member type="way" ref="999" role="outer"/>'
        xml += '<tag k="type" v="multipolygon"/><tag k="natural" v="water"/></relation></osm>'
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp)/'open.osm'
            source.write_text(xml)
            job = {'courses': [dict(id='test', route=[[-.01,0],[.01,0]], layers=[layer('water','nwr','natural','water')])]}
            extractor.extract(source, job, Path(tmp)/'out')
            result = json.loads((Path(tmp)/'out/test/water.json').read_text())
            self.assertEqual(result['elements'], [])
            self.assertEqual(result['warnings'][0]['missingMembers'], 1)
            self.assertIn('open', result['warnings'][0]['message'])

class PartialResultsTests(unittest.TestCase):
    def test_invalid_course_beside_good_course_cli(self):
        with tempfile.TemporaryDirectory() as tmp:
            job = Path(tmp)/'job.json'
            good = dict(id='good', route=[[-.01,0],[.01,0]], layers=[layer('water','nwr','natural','water')])
            job.write_text(json.dumps({'courses': [dict(good, id='bad', route=[]), good]}))
            result = subprocess.run([sys.executable, '-B', str(SCRIPT), str(Path(__file__).parent/'fixtures/layers.osm'),
                                     str(job), '--out', str(Path(tmp)/'out')], capture_output=True, text=True)
            self.assertEqual(result.returncode, 1, result.stderr)
            self.assertIn('bad', result.stderr)
            self.assertTrue((Path(tmp)/'out/good/water.json').exists())
            summary = json.loads((Path(tmp)/'out/meta.json').read_text())
            self.assertEqual(summary['failedCourses'], ['bad'])
            self.assertEqual(summary['courses']['good']['status'], 'ok')

    def test_invalid_course_id_does_not_block_good_course(self):
        good = dict(id='good', route=[[-.01,0],[.01,0]], layers=[layer('water','nwr','natural','water')])
        with tempfile.TemporaryDirectory() as tmp:
            summary = extractor.extract(Path(__file__).parent/'fixtures/layers.osm',
                {'courses': [dict(good, id='../bad'), good]}, Path(tmp))
            self.assertEqual(summary['failedCourses'], ['../bad'])
            self.assertTrue((Path(tmp)/'good/water.json').exists())

    def test_publication_failure_does_not_block_good_course(self):
        good = dict(id='good', route=[[-.01,0],[.01,0]], layers=[layer('water','nwr','natural','water')])
        with tempfile.TemporaryDirectory() as tmp:
            # A file at the destination directory is a real per-course I/O failure.
            (Path(tmp)/'bad').write_text('keep me')
            summary = extractor.extract(Path(__file__).parent/'fixtures/layers.osm',
                {'courses': [dict(good, id='bad'), good]}, Path(tmp))
            self.assertEqual(summary['failedCourses'], ['bad'])
            self.assertTrue((Path(tmp)/'good/water.json').exists())
            self.assertEqual((Path(tmp)/'bad').read_text(), 'keep me')

    def test_all_courses_invalid_still_returns_summary(self):
        with tempfile.TemporaryDirectory() as tmp:
            summary = extractor.extract(Path(__file__).parent/'fixtures/layers.osm',
                {'courses': [dict(id='bad', route=[], layers=[])]}, Path(tmp))
            self.assertEqual(summary['failedCourses'], ['bad'])
            self.assertTrue((Path(tmp)/'meta.json').exists())

    def test_missing_way_node_fails_only_intersecting_course(self):
        xml = '<osm version="0.6"><node id="1" lat="0" lon="0"/><node id="2" lat="2" lon="2"/>'
        xml += '<way id="3"><nd ref="1"/><nd ref="999"/><tag k="highway" v="primary"/></way></osm>'
        layers = [layer('roads','way','highway')]
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp)/'missing.osm'
            source.write_text(xml)
            summary = extractor.extract(source, {'courses': [
                dict(id='bad', route=[[0,0],[0,.01]], layers=layers),
                dict(id='good', route=[[2,2],[2,2.01]], layers=layers)]}, Path(tmp)/'out')
            self.assertEqual(summary['failedCourses'], ['bad'])
            self.assertTrue((Path(tmp)/'out/good/roads.json').exists())

    def test_emission_failure_is_isolated(self):
        good = dict(id='good', route=[[-.01,0],[.01,0]], layers=[layer('water','nwr','natural','water')])
        bad = dict(good, id='bad', layers=[layer('water','nwr','natural','water', radius=301)])
        original = extractor.Corridor.contains
        def fail_one(corridor, shapes):
            if corridor.radius == 301:
                raise RuntimeError('synthetic course failure')
            return original(corridor, shapes)
        with tempfile.TemporaryDirectory() as tmp, patch.object(extractor.Corridor, 'contains', fail_one):
            summary = extractor.extract(Path(__file__).parent/'fixtures/layers.osm', {'courses': [bad, good]}, Path(tmp))
            self.assertEqual(summary['failedCourses'], ['bad'])
            self.assertTrue((Path(tmp)/'good/water.json').exists())
            self.assertFalse((Path(tmp)/'bad/water.json').exists())


class PbfTests(unittest.TestCase):
    def test_pbf_for_multiple_courses(self):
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
            course = dict(id='one', route=[[-.01,0],[.01,0]], layers=[layer('water','nwr','natural','water')])
            extractor.extract(pbf, {'courses': [course, dict(course, id='two')]}, Path(tmp)/'out')
            rows = json.loads((Path(tmp)/'out/one/water.json').read_text())['elements']
            self.assertEqual([e['id'] for e in rows], [11,20])

class NativeFilteringTests(unittest.TestCase):
    def test_no_python_nodes_without_relevant_tags_or_per_course_far_work(self):
        from benchmark_osm_extract import generate
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp)/'noise.osm.pbf'
            generate(source, nodes=20_000, ways=2_000)
            job = benchmark_job()
            progress = []
            with patch.object(extractor, 'matches', wraps=extractor.matches) as calls:
                extractor.extract(source, job, Path(tmp)/'out', progress=lambda **v: progress.append(v))
            self.assertEqual(progress[-1]['objects'], 0)  # Far tagged noise stays out of the feature pass
            # All features are outside the combined box. No per-course selectors.
            self.assertEqual(calls.call_count, 0)

    def test_native_candidate_ids_are_separate_for_nodes_and_ways(self):
        xml = '<osm version="0.6"><node id="1" lat="2" lon="2"><tag k="historic" v="memorial"/></node>'
        xml += '<node id="2" lat="0" lon="-.1"/><node id="3" lat="0" lon=".1"/>'
        xml += '<way id="1"><nd ref="2"/><nd ref="3"/><tag k="highway" v="primary"/></way></osm>'
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp)/'ids.osm'
            source.write_text(xml)
            summary = extractor.extract(source, {'courses': [dict(id='test', route=[[-.01,0],[.01,0]],
                layers=[layer('roads','way','highway'), layer('near','node','historic')])]}, Path(tmp)/'out')
            self.assertEqual(summary['featureObjects'], 1)

    def test_untagged_relation_nodes_and_ways_survive_native_filters(self):
        xml = '<osm version="0.6"><node id="1" lat="0" lon="0"/>'
        xml += '<node id="2" lat="0.001" lon="0"/>'
        xml += '<way id="3"><nd ref="1"/><nd ref="2"/></way>'
        xml += '<relation id="4"><member type="way" ref="3" role="outer"/>'
        xml += '<member type="node" ref="1" role="label"/><tag k="natural" v="water"/></relation></osm>'
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp)/'relation.osm'
            source.write_text(xml)
            job = {'courses': [dict(id='test', route=[[-.01,0],[.01,0]],
                                   layers=[layer('water','nwr','natural','water')])]}
            extractor.extract(source, job, Path(tmp)/'out')
            result = json.loads((Path(tmp)/'out/test/water.json').read_text())
            self.assertEqual(result['elements'][0]['id'], 4)
            self.assertEqual(len(result['elements'][0]['members'][0]['geometry']), 2)
            self.assertEqual(json.loads((Path(tmp)/'out/meta.json').read_text())['incompleteRelations'], 0)

    def test_irrelevant_missing_way_does_not_fail_key_prefilter(self):
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp)/'missing.osm'
            source.write_text('<osm version="0.6"><way id="1"><nd ref="999"/>'
                              '<tag k="natural" v="scrub"/></way></osm>')
            job = {'courses': [dict(id='test', route=[[-.01,0],[.01,0]],
                                   layers=[layer('water','nwr','natural','water')])]}
            extractor.extract(source, job, Path(tmp)/'out')
            self.assertEqual(json.loads((Path(tmp)/'out/test/water.json').read_text()), {'elements': []})

    def test_bounds_preserve_spherical_bulge_and_dateline(self):
        # A great-circle segment at 60N bulges north of its endpoint box.
        a, b = (60,-45), (60,45)
        mid = extractor.unit(tuple(x+y for x,y in zip(extractor.vector(a), extractor.vector(b))))
        latitude = math.degrees(math.asin(mid[2]))
        self.assertTrue(extractor.overlaps(extractor.bounds([[a,b]]),
                                          extractor.bounds([[(latitude,0)]], 1)))
        self.assertTrue(extractor.overlaps(extractor.bounds([[(0,179),(0,-179)]]),
                                          extractor.bounds([[(0,180)]], 1)))

    def test_cli_success_publishes_complete_files_and_final_counts(self):
        with tempfile.TemporaryDirectory() as tmp:
            job = Path(tmp)/'job.json'
            job.write_text(json.dumps({'courses': [dict(id='test', route=[[-.01,0],[.01,0]],
                layers=[layer('water','nwr','natural','water')])]}))
            result = subprocess.run([sys.executable, str(SCRIPT),
                str(Path(__file__).parent/'fixtures/layers.osm'), str(job),
                '--out', str(Path(tmp)/'out'), '--limit-seconds', '5'],
                capture_output=True, text=True, timeout=10)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn('[complete]', result.stderr)
            self.assertIn('matches=2', result.stderr)
            self.assertEqual([e['id'] for e in json.loads(
                (Path(tmp)/'out/test/water.json').read_text())['elements']], [11,20])
            self.assertFalse(list((Path(tmp)/'out').glob('.osm-sheet-*')))

    def test_limit_and_progress_during_native_scan(self):
        # A FIFO with no input stalls the native reader before any object arrives.
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp)/'blocked.osm'
            os.mkfifo(source)
            job = Path(tmp)/'job.json'
            job.write_text(json.dumps(benchmark_job()))
            started = time.monotonic()
            result = subprocess.run([sys.executable, str(SCRIPT), str(source), str(job),
                                     '--out', str(Path(tmp)/'out'), '--limit-seconds', '0.5',
                                     '--progress-seconds', '0.1'], capture_output=True, text=True, timeout=5)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn('Time limit exceeded', result.stderr)
            self.assertGreaterEqual(result.stderr.count('objects read'), 2)
            self.assertIn('matches=', result.stderr)
            self.assertLess(time.monotonic()-started, 4)
            self.assertFalse(list((Path(tmp)/'out').rglob('*.json')))


def benchmark_job(mixed=False):
    layers = [layer('roads','way','highway'), layer('near','nwr','historic')]
    if mixed:
        layers += [layer('water','nwr','natural','water', radius=1000),
                   layer('sea','way','natural','coastline', radius=5000),
                   layer('far','nwr','historic', output='center', radius=2000),
                   layer('rail','way','railway','rail')]
    return {'courses': [dict(id=f'course-{i}', route=[[37+j*.0001,-122+i*.001]
            for j in range(1000)], layers=layers) for i in range(40)]}


class ThroughputTests(unittest.TestCase):
    @unittest.skipUnless(os.environ.get('OSM_BENCHMARK'), 'opt-in dense tagged benchmark')
    def test_dense_tagged_noise(self):
        from benchmark_osm_extract import generate
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp)/'dense.osm.pbf'
            generate(source, nodes=200_000, ways=100_000, dense=True)
            events = []
            started = time.monotonic()
            summary = extractor.extract(source, benchmark_job(mixed=True), Path(tmp)/'out',
                progress=lambda **v: events.append((time.monotonic(), v)))
            elapsed = time.monotonic()-started
            feature_start = next(t for t,v in events if v['phase'] == 'features')
            feature_end = next(t for t,v in events if v['phase'] == 'assemble-relations')
            print(f'DENSE BENCHMARK: total={elapsed:.3f}s, features={feature_end-feature_start:.3f}s, '
                  f'prefilter={summary["prefilterObjects"]:,}, feature objects={summary["featureObjects"]:,}', flush=True)
            self.assertEqual(summary['prefilterObjects'], 300_000)
            self.assertEqual(summary['featureObjects'], 0)

    @unittest.skipUnless(os.environ.get('OSM_BENCHMARK'), 'opt-in 2.2 million object benchmark')
    def test_statewide_noise_throughput(self):
        from benchmark_osm_extract import generate
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp)/'synthetic.osm.pbf'
            generate(source, mixed=True)
            started = time.monotonic()
            progress = []
            extractor.extract(source, benchmark_job(mixed=True), Path(tmp)/'out',
                              progress=lambda **v: progress.append(v))
            elapsed = time.monotonic()-started
            rate = 2_200_000/elapsed
            print(f'BENCHMARK: {elapsed:.3f}s, {rate:,.0f} objects/s, California projection {165_000_000/rate/60:.2f} minutes', flush=True)
            self.assertGreater(rate, 250_000)
            self.assertGreater(progress[-1]['matches'], 0)
            self.assertIn('relation-members', [v['phase'] for v in progress])
            water = json.loads((Path(tmp)/'out/course-0/water.json').read_text())
            self.assertTrue(any(e['type'] == 'relation' for e in water['elements']))


if __name__ == '__main__':
    unittest.main()
