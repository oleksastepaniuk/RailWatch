# Kaikōura railway inspection briefing

The second retrospective example covers the 14 November 2016 Mw 7.8 Kaikōura
earthquake and 112.5 km of the historical Main North Line. It uses the first
case-selection preference, a railway with published damage documentation.

Run from Cassini's `ml/` directory after `uv sync --locked`:

```sh
.venv/bin/python inspector/kaikoura_inspector.py --root . \
  --context data/work/kaikoura-inspector --out output/kaikoura-inspector
```

The generator writes a self-contained HTML briefing, CSV and GeoJSON of the
proposed reaches, and a CSV of the usable phase comparisons. Its local case
inputs are the historical route and phase results in
`outputs/corridor_phase_screen/kaikoura/`, product coverage summary in
`outputs/rail_deformation_coverage/`, field-site table in
`outputs/kaikoura_2016_phase_screen/`, and rupture traces in
`data/raw/kaikoura_2016/faults_ecan.geojson`. These are saved outputs from the
original RailWatch experiments. The ShakeMap XML and optional Sentinel-2
background are held in `data/work/kaikoura-inspector/`. Natural Earth
boundaries are shared with the Şekeroba local checkpoint.

## Screening rule and result

Intersect the complete assessed route with a 100 m buffer around
[Environment Canterbury's mapped 2016 surface ruptures](https://gis2.ecan.govt.nz/arcgis/rest/services/Public/EarthquakeFaults/MapServer/1).
Extend each resulting reach by 250 m in both directions along the railway and
merge overlaps. These distances give an inspection search extent. They are
analyst choices and the mapped fault positions vary in accuracy.

Five reaches total **7.18 km**, with median modeled shaking between
**MMI 7.8 and 8.3**. The [USGS ShakeMap grid](https://earthquake.usgs.gov/earthquakes/eventpage/us1000778i/shakemap)
provides the regional context and the shaking estimates along each reach. The
100 m buffer produced a Hundalee reach near Oaro, a reach near traces in the
Hope Fault layer, and reaches near Paparoa Point, Papatēā and Kekerengu.
The map-based rule screens rupture exposure only. Landslide and structure
hazards need other evidence.

The [reconnaissance study](https://bulletin.nzsee.org.nz/article/view/67)
documents railway damage at the Oaro and Papatēā checks. All three documented
comparison positions lie in proposed reaches. The approximate Papatēā
photograph locations were inferred in part from mapped rupture geometry, so
those two checks share evidence with the geographic screen. No inspected-clear
labels were available for this comparison.

## Phase evidence

Only one of 1,120 route positions meets coherence 0.30 at both endpoints.
At km 45.45, the 3–27 November pair gives a 500 m line-of-sight difference of
**+0.55 cm**, with a largest corresponding historical magnitude of **0.18 cm**
across three controls. The shorter 3–15 November pair yields **+0.23 cm** at
that position and lacks matched controls in this analysis. Neither supplies
phase displacement at the documented damage locations. The independent UCSD
phase product increases overall coverage at a 100 m endpoint access radius,
and also leaves the three field checks unsupported under that rule.

The satellite basemap is EOxCloudless by EOX IT Services GmbH, containing
modified Copernicus Sentinel data 2016 and 2017. It provides geographic context.
The original field photographs are linked from the final section of the report.

## Multi-sensor evidence

The optical, VV image tracking, and brightness comparisons cover two 4.4 km
pilot reaches around Hundalee and Papatea. Each has 45 sample positions at
100 m spacing and compares endpoints 500 m apart. Coherence, phase, shaking
and mapped rupture are assessed over the full route. The terrain panels
summarize Copernicus GLO-30 slopes in the two pilot reaches.

The historical bands are per-position Tukey fences (1.5 times the interquartile
range) where at least eight controls are usable. Adjacent positions overlap,
and some controls share acquisitions. For optical tracking the available
control counts support only an observed range at some positions.

The radar tracker uses terrain-corrected Track 52 VV imagery and estimates
shifts in map coordinates. Native Sentinel-1 range and azimuth offset
processing remains outstanding. The event reference acquisition has VV only,
so the event has no comparable VH brightness result.

Run the following from the Cassini `ml` directory. The archived RailWatch
workspace supplies the downloaded imagery crops and coherence GeoTIFFs for
the measurement step. The crop preparation scripts are under
`data/work/kaikoura-inspector` in that workspace.

```sh
PYTHONPATH=src .venv/bin/python inspector/kaikoura_evidence.py \
  --root /home/krk/projects/RailWatch \
  --context /home/krk/projects/RailWatch/data/work/kaikoura-inspector \
  --out output/kaikoura-inspector

.venv/bin/python inspector/kaikoura_inspector.py \
  --root . --context data/work/kaikoura-inspector \
  --out output/kaikoura-inspector
```

The measurement step writes `evidence_by_pair.csv`, `evidence_summary.csv`,
`evidence_pairs.json` and `terrain_shaking.csv`. The HTML generator reads the
saved figures and metrics from that output directory.
