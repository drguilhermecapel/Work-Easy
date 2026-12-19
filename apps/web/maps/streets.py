"""Build the on-device São Paulo index from a public OSM PBF. See maps/README.md."""

from collections import defaultdict
import gzip
import json
from pathlib import Path
import re
import sys
import unicodedata

import osmium
import shapely

OUT = Path(__file__).parent.parent / "public" / "maps" / "sp-20261218.json.gz"
GEOMETRY = osmium.geom.WKBFactory()
ROAD_TYPES = {
    "motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential",
    "living_street", "pedestrian", "road", "service",
}
POI_TYPES = {
    "aeroway": {"aerodrome", "terminal"},
    "amenity": {"bus_station", "university", "hospital", "theatre", "cinema", "marketplace", "library"},
    "leisure": {"park", "stadium"},
    "railway": {"station", "halt"},
    "shop": {"mall"},
    "tourism": {"museum", "attraction", "zoo", "aquarium", "gallery", "viewpoint", "theme_park"},
}


def clean(value):
    return " ".join(value.split())[:120] if value else ""


def search_key(text):
    # Do this once at generation time, keeping mobile startup work small.
    folded = "".join(c for c in unicodedata.normalize("NFD", text.lower()) if not unicodedata.combining(c))
    return re.sub("[^a-z0-9]+", " ", folded).strip()


def extract(path):
    # Only district relations of the municipality (IBGE 3550308) define coverage.
    regions = {}
    candidates = []
    processor = (osmium.FileProcessor(path).with_locations("sparse_mem_array")
                 .with_areas(osmium.filter.TagFilter(("admin_level", "9")))
                 .with_filter(osmium.filter.KeyFilter("name"))
                 .with_filter(osmium.filter.KeyFilter("highway", "boundary", *POI_TYPES)))
    for obj in processor:
        if obj.is_area():
            if re.fullmatch(r"3550308\d\d", obj.tags.get("IBGE:GEOCODIGO", "")):
                regions[obj.tags["name"]] = shapely.from_wkb(GEOMETRY.create_multipolygon(obj))
            continue
        if obj.is_relation():
            continue
        first = obj.location if obj.is_node() else obj.nodes[0].location
        if not first.valid() or not (-46.84 < first.lon < -46.34 and -24.03 < first.lat < -23.32):
            continue
        road = obj.is_way() and obj.tags.get("highway") in ROAD_TYPES
        if not road and not any(obj.tags.get(key) in values for key, values in POI_TYPES.items()):
            continue
        if obj.tags.get("access") == "private":
            continue
        label = clean(obj.tags.get("name:pt") or obj.tags["name"])
        if len(label) < 3:
            continue
        if obj.is_node():
            point = shapely.Point(first.lon, first.lat)
        else:
            line = shapely.from_wkb(GEOMETRY.create_linestring(obj))
            if not road and line.is_ring:
                point = shapely.Polygon(line).representative_point()
            else:
                point = line.interpolate(0.5, normalized=True)
        # Search aliases are confined to public landmarks, never residential addresses.
        aliases = []
        address = ""
        if not road:
            for key in ("iata", "short_name", "alt_name"):
                value = clean(obj.tags.get(key))
                if value and value != label:
                    aliases.append(value)
            street = clean(obj.tags.get("addr:street"))
            number = clean(obj.tags.get("addr:housenumber"))
            if street and number:
                address = f"{street}, {number}"
        candidates.append((label, point, None if road else [list(map(search_key, aliases)), address]))
    return regions, candidates


def build(regions, candidates):
    if len(regions) != 96:
        raise ValueError(f"Expected 96 districts, found {len(regions)}. Check the extract.")
    districts = sorted(regions)
    tree = shapely.STRtree([regions[name] for name in districts])
    roads = defaultdict(list)
    rows = []
    for label, point, alias in candidates:
        matches = tree.query(point, predicate="intersects")
        if not len(matches):
            continue
        district = int(min(matches))
        if alias is None:
            roads[label, district].append(point)
        else:
            rows.append([label, district, round(point.y * 1e5), round(point.x * 1e5), search_key(label), *alias])
    for (label, district), segments in roads.items():
        # Prefer a segment near the middle of the street, always on an actual way.
        center = shapely.MultiPoint(segments).centroid
        point = min(segments, key=center.distance)
        rows.append([label, district, round(point.y * 1e5), round(point.x * 1e5), search_key(label)])
    return {
        "source": "© OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright",
        "districts": districts,
        "places": sorted(rows),
    }


if __name__ == "__main__":
    index = build(*extract(sys.argv[1]))
    data = json.dumps(index, ensure_ascii=False, separators=(",", ":"))
    OUT.write_bytes(gzip.compress(data.encode("utf-8"), compresslevel=9, mtime=0))
    print(len(index["places"]), "locations in", OUT)
