"""Generate disposable statewide-scale noise; run the opt-in throughput test.

OSM_BENCHMARK=1 python -B -m unittest discover -s scripts/tests
"""
import osmium


def generate(path, nodes=2_000_000, ways=200_000, mixed=False, dense=False):
    # Sparse modern OSM IDs catch accidentally using a huge dense ID index.
    base = 10_000_000_000
    reserve = 200 if mixed else 0
    with osmium.SimpleWriter(str(path)) as writer:
        for i in range(nodes):
            near = i >= nodes-reserve
            writer.add_node(osmium.osm.mutable.Node(
                id=base+i, location=((-122+(i % 40)*.001, 37.05) if near else
                          (-120+(i % 1000)*.00001, 35+(i % 997)*.00001)),
                tags={'historic': 'memorial'} if dense or i % (10 if near else 100) == 0 else {}))
        for i in range(ways):
            near = mixed and i >= ways-100
            writer.add_way(osmium.osm.mutable.Way(
                id=i+1, nodes=([base+nodes-reserve+(i % 100)*2+j for j in range(2)] if near else
                       [base+(i*7+j) % (nodes-reserve) for j in range(10)]),
                tags={'highway': 'residential'} if dense or i % 2 else {}))
        if mixed:
            for i in range(10):
                # Even i: untagged member way, requiring the native ID pass.
                writer.add_relation(osmium.osm.mutable.Relation(
                    id=i+1, members=[('w', ways-99+i, 'outer')],
                    tags={'natural': 'water'}))
