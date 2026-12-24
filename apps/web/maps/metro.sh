#!/usr/bin/env bash
# The map of the whole São Paulo metropolitan region (plan DM-09): one PMTiles archive in the OpenMapTiles schema,
# from the OpenStreetMap extract of Geofabrik, plus the font of its names. Everything is public data.
#
#   maps/metro.sh FOLDER            the latest extract
#   maps/metro.sh FOLDER 261221     the extract of 21/12/2026
#
# Leaves in FOLDER/publicar exactly what goes to the bucket: metro-YYYYMMDD.pmtiles and fonts/. Needs Java 21 or later,
# curl, unzip, and about 8 GB free. Downloads are kept in FOLDER/entrada, so a second run starts from them.
set -euo pipefail

out="${1:?Informe a pasta de trabalho}"
day="${2:-latest}"
[[ "$day" =~ ^(latest|[0-9]{6})$ ]] || { echo "Data do extrato: AAMMDD ou latest" >&2; exit 1; }

# The 39 municipalities, with a small margin. components/mobility/rideCityStyle.ts has the same numbers (tested).
BOUNDS='-47.25,-24.10,-45.65,-23.15'
# Only what the style draws (tested), to keep the archive small.
LAYERS='building,housenumber,landcover,park,place,poi,transportation,transportation_name,water,waterway'
# 0.11 reads the seas from a file on a server of its own; 0.10 reads the official one
PLANETILER_VERSION='0.10.2'
PLANETILER_SHA256='f310bd0413e2e4512b27f4046d418664e8e1d3bf31603c2a70e23de06c167e4d'
FONTS_SHA256='3a7a6c2dcd940a840aa6ffac8f39758252a667a0b329945b071fb44bf00e7f47'
GEOFABRIK='https://download.geofabrik.de/south-america/brazil'

mkdir -p "$out/entrada" "$out/publicar/fonts"
out="$(cd "$out" && pwd)"
get() { [ -s "$2" ] || { curl -fsSL --retry 4 --retry-all-errors -o "$2.parte" "$1" && mv "$2.parte" "$2"; }; }

get "https://github.com/onthegomap/planetiler/releases/download/v$PLANETILER_VERSION/planetiler.jar" "$out/entrada/planetiler-$PLANETILER_VERSION.jar"
echo "$PLANETILER_SHA256  $out/entrada/planetiler-$PLANETILER_VERSION.jar" | sha256sum -c -
get 'https://github.com/openmaptiles/fonts/releases/download/v2.0/v2.0.zip' "$out/entrada/fonts.zip"
echo "$FONTS_SHA256  $out/entrada/fonts.zip" | sha256sum -c -
get 'https://naturalearth.s3.amazonaws.com/packages/natural_earth_vector.sqlite.zip' "$out/entrada/natural-earth.zip"
get 'https://osmdata.openstreetmap.de/download/water-polygons-split-3857.zip' "$out/entrada/water.zip"
get 'https://github.com/acalcutt/osm-lakelines/releases/download/latest/lake_centerline.shp.zip' "$out/entrada/lakes.zip"

# "latest" is resolved to its date first: the name of the archive says which day the streets are from
if [ "$day" = latest ]; then
  extract=sudeste-latest
  head="$(curl -fsSIL --retry 4 --retry-all-errors -w 'final: %{url_effective}\n' "$GEOFABRIK/$extract.osm.pbf" | tr -d '\r')"
  day="$(sed -n 's/^final: .*sudeste-\([0-9]\{6\}\)\.osm\.pbf$/\1/p' <<<"$head")"
  [ -n "$day" ] || day="$(date -u -d "$(sed -n 's/^last-modified: //Ip' <<<"$head" | tail -1)" +%y%m%d)"
else
  extract="sudeste-$day"
fi
pbf="$out/entrada/sudeste-$day.osm.pbf"
if [ ! -s "$pbf" ]; then
  get "$GEOFABRIK/$extract.osm.pbf" "$pbf.novo"
  echo "$(curl -fsSL --retry 4 --retry-all-errors "$GEOFABRIK/$extract.osm.pbf.md5" | cut -d' ' -f1)  $pbf.novo" | md5sum -c -
  mv "$pbf.novo" "$pbf"
fi

archive="$out/publicar/metro-20$day.pmtiles"
rm -f "$out"/publicar/metro-*.pmtiles
(cd "$out/entrada" && java -Xmx"${METRO_JAVA_MEMORY:-6g}" -jar "planetiler-$PLANETILER_VERSION.jar" \
  --osm-path="$pbf" --output="$archive" --force --tmpdir="$out/entrada/tmp" \
  --natural-earth-path=natural-earth.zip --water-polygons-path=water.zip --lake-centerlines-path=lakes.zip \
  --bounds="$BOUNDS" --only-layers="$LAYERS" --languages=pt --maxzoom=14)

unzip -qo "$out/entrada/fonts.zip" 'Noto Sans Regular/*' -d "$out/publicar/fonts"
size="$(stat -c %s "$archive")"
# An archive much smaller than usual means that the extract or the bounds failed
[ "$size" -gt 20000000 ] || { echo "Arquivo pequeno demais: $size bytes" >&2; exit 1; }
[ -s "$out/publicar/fonts/Noto Sans Regular/0-255.pbf" ]
echo "Pronto: $(basename "$archive"), $((size / 1000000)) MB"
