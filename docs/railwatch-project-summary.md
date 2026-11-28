# RailWatch project summary

**28 November 2026 · Research prototype and reproducibility guide**

## 1. Project and current results

RailWatch uses satellite observations to help railway engineers decide which sections to review first after an earthquake or flood. It overlays mapped railways with hazard footprints, compares satellite measurements with historical observations, and ranks short sections where the event looks unusual. An inspector can see the contributing measurements, the historical range, and the gaps in coverage before deciding whether a field visit is warranted. Engineering teams retain responsibility for inspections and operational decisions.

The prototype includes a Şekeroba, Türkiye reference report and four reports generated from one shared screening method. The method was replayed on five cases. Adding a comparison with neighboring railway reduced the event imagery-review list from **141 to 39 intervals**. On matched historical replays the same change reduced review workload in every case. The evidence establishes a workload reduction in this retrospective experiment. Sensitivity to actual damage and performance on new events remain unknown. [RailWatch reports](https://oleksastepaniuk.github.io/RailWatch/)

## 2. Data and provenance

| Input | Source and use |
| --- | --- |
| Railway network | OpenStreetMap alignments, including historical extracts where available. Track geometry sets the sampling locations and along-track distances. Parallel mapped tracks can contribute separately to exposure totals. Current geometry can reflect reconstruction, particularly in the Ahr Valley. [OpenStreetMap and licensing](https://www.openstreetmap.org/copyright) |
| Earthquake exposure | USGS ShakeMap modelled Modified Mercalli Intensity (MMI) and published rupture traces where available. Contours define candidate corridors. Rupture proximity and shaking intensity give hazard context. [USGS ShakeMap documentation](https://ghsc.code-pages.usgs.gov/esi/shakemap/) |
| Flood exposure and terrain | Copernicus Emergency Management Service and DLR inundation or damage products, satellite-derived water masks, Copernicus DEM GLO-30 slope, and mapped drainage. Maps distinguish direct intersections from buffered near-track exposure. [Copernicus DEM](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM.html) · [Storm Daniel EMSR692](https://mapping.emergency.copernicus.eu/activations/EMSR692/) · [DLR Ahr activation](https://services.zki.dlr.de/en/activations/items/ACT152/) |
| Sentinel-1 detected radar | Radiometrically terrain-corrected VV and VH intensity from the Microsoft Planetary Computer STAC catalogue. Used for brightness change, flood darkening, and projected VV patch tracking. [Sentinel-1 RTC catalogue](https://planetarycomputer.microsoft.com/dataset/sentinel-1-rtc) |
| Sentinel-1 complex radar | SLC scenes from the Alaska Satellite Facility archive with Earthdata authentication, where available. Used for native range and azimuth patch offsets in the Şekeroba pilot. [ESA Sentinel-1 products](https://sentiwiki.copernicus.eu/web/s1-products) · [ASF search API](https://docs.asf.alaska.edu/api/basics/) |
| Processed interferometry | COMET LiCSAR unwrapped phase and coherence, downloaded by frame and acquisition pair from CEDA. Separate published displacement rasters were used in targeted comparisons. Frame coverage and processing schedules vary. [LiCSAR paper](https://doi.org/10.3390/rs12152430) · [CEDA archive](https://dap.ceda.ac.uk/neodc/comet/data/licsar_products/) |
| Sentinel-2 optical | Level-2A near-infrared reflectance (B08) and scene classification (SCL) for masking. Used for reflectance change and optical patch tracking. [ESA Level-2A product](https://sentinels.copernicus.eu/sentinel-data-access/sentinel-products/sentinel-2-data-products/collection-1-level-2a) |
| Field and aerial records | Railway repair records, reconnaissance publications, geolocated images and aerial flood or damage maps. The supplied disaster case inventory also records dates, locations and reported outcomes at varying spatial precision. Broad location references are treated as context. Reliable chainage-level inspected-clear records are missing. |

## 3. Measurements

| Measure | How RailWatch computes it | How to read it |
| --- | --- | --- |
| **Phase-based displacement (InSAR)** | Sample the unwrapped Sentinel-1 phase and convert radians to line-of-sight motion using the radar wavelength divided by 4π and the product’s sign convention. Difference two endpoints 500 m apart along the route. Apply coherence and historical coverage checks. The shared screen also applies a provisional **1 cm** minimum absolute differential. | The measure is differential ground motion along the radar view across a 500 m span. Each endpoint reflects its surrounding radar resolution cell. The 1 cm minimum screens small signals in this prototype. It has no status as an engineering tolerance. |
| **Radar phase consistency (coherence)** | Sample the LiCSAR coherence layer for the event and compare it with historical pairs at the same location. Test the lower tail for unusual loss. A coherence floor of 0.30 is used in the phase screening where applicable. | Low coherence can indicate a surface change or unreliable phase measurement. Water, vegetation, snow and acquisition geometry can also reduce coherence. |
| **Radar brightness change** | Compare pre/post VV and VH in decibels and summarize absolute change with local medians where supported. The flood workflow also uses signed darkening with a low post-event backscatter threshold. Match controls by orbit and measurement setup. | Brightness responds to water, roughness, moisture, vegetation and structures. A brightness anomaly supplies surface-change evidence. |
| **Projected radar patch tracking** | Compare terrain-corrected VV intensity patches using normalized correlation. Search for the best match in the second image, evaluate its consistency by tracking back to the first, and estimate the differential over 500 m where valid. The common replay uses the 0.60 correlation run where available and requires agreement of the 320 m and 480 m windows. Earlier experiments also tested 0.70. | Patch movement is measured in the projected imagery. Correlation and round-trip mismatch are matching diagnostics. Historical controls show the size of apparent movement on ordinary dates. |
| **Native radar range and azimuth tracking** | Use ISCE2 Ampcor on Sentinel-1 SLC amplitude pairs. Range measures motion along the radar viewing direction and azimuth along the flight direction. Compare independent viewing geometries, alternative matching settings and pre-event controls. The Şekeroba pilot tested ERA5 wet/dry atmospheric delays and solid Earth tide corrections on range. | Distinct directions and tracks add constraints. The native offsets can respond to large motion where phase decorrelates. They are sensitive to window size, sampling, alignment and scene geometry. RailWatch tested these components without building a native 3D inversion. |
| **Optical patch tracking** | Track patterns of light and dark in cloud-screened Sentinel-2 B08 patches using a local normalized-correlation search. Estimate horizontal offset, check round-trip mismatch, and compare endpoint offsets 500 m apart. Two window sizes test sensitivity to the patch scale. | The estimate describes horizontal differential motion of image texture. Misregistration, shadows, surface changes and poor texture can create large apparent shifts, including in pre-event pairs. |
| **Optical reflectance change** | Compare valid Sentinel-2 NIR measurements over matched patches, record relative reflectance change, and compare with historical pairs where available. | Changes can support vegetation, water or other surface disturbance. Cloud masking leaves gaps, and seasonal differences can raise the background range. |
| **Flood exposure, slope and rupture** | Intersect mapped rail with water and rupture products. Check distance-to-water sensitivity, including a 30 m proximity check, and use DEM slope and drainage to interpret terrain. The archived shared replay requires at least 20 m of water agreement within a cell for a qualifying water lead. | These are exposure and interpretation layers. A nearby water polygon can justify a review even when the track intersection is sensitive to map alignment. Imagery does not give water depth or establish whether ballast was washed out. |

The 500 m differential subtracts one endpoint’s displacement from the other. A broad translation can produce little differential, and adjacent measurements share much of their spatial support. This measure describes the ground over a span and cannot resolve rail geometry, a bridge bearing, or a specific structural component.

## 4. Unified processing and decision pipeline

1. **Define the search area.** Select the event, relevant pre/post windows and hazard footprint. Clip mapped railways to the screening area, preserve connected alignments and assign chainage. Show the extent of the hazard and the smaller search footprint on the regional map.
2. **Assemble comparable acquisition pairs.** Match by orbit or frame, viewing geometry, date separation and processing settings. Use pre-event pairs as historical controls. Keep different modalities and acquisition pairs identifiable.
3. **Measure and check quality.** Apply cloud, nodata, coherence, correlation and tracking consistency checks appropriate to each input. Record usable positions and failure reasons. Measurements and bands remain blank where coverage is inadequate.
4. **Calculate historical outlier fences.** With at least **eight valid historical pairs** at a position, compute Q1 and Q3 and the interquartile range (IQR). Test upward changes against **Q3 + 1.5 × IQR** and coherence loss against **Q1 − 1.5 × IQR**. The plotted band is an empirical outlier reference. It carries no specified confidence level or false-alarm probability. Control pairs can share acquisitions. [NIST box plots and Tukey fences](https://www.itl.nist.gov/div898/handbook/eda/section3/eda337.htm)
5. **Aggregate along each railway.** Use 100 m cells inside fixed 500 m intervals. Count each evidence family at most once per cell even if several related metrics exceed their bands. The initial shared rule flagged an interval if at least two distinct cells in one family exceeded their historical limits. Ground-motion and surface-change evidence are retained as separate families. Water-only leads are kept visible because quiet-date water masks are unavailable.
6. **Compare each interval with its neighbors.** For each family and event pair, subtract the nearby flagged fraction from the target flagged fraction, with negative values floored at zero. Nearby reaches are on the same alignment and start within 1 km of the target start. Require at least two measured target cells and four measured neighboring cells. A positive vote also needs two flagged target cells. The event shortlist takes the strongest score across available pairs and families and applies the calibrated cutoff.
7. **Calibrate and replay quiet dates.** In each fold, hold out one case and choose the most permissive cutoff meeting an equal-case average budget of at most one imagery-review interval per 10 km on the other four cases’ quiet pairs. Recompute event and quiet rates at matched usable positions. Keep the held-out pair out of its own reference band. The budget is a prototype workload setting.
8. **Generate the inspector report.** Show the regional hazard and railway network, satellite imagery with suggested sections, the reason each section was selected, and evidence plots with event lines and available historical bands. Put confirmed damage and field evidence on a separate page and compare it with the ranked intervals afterward.

A review interval is a location to inspect in imagery or discuss with a railway engineer. An interval with no localized flag has no priority under the available evidence. An interval with insufficient context lacks the measurements needed to make that comparison.

## 5. Results across the five replayed cases

The event columns count fixed 500 m intervals, including partial end intervals. The last column counts reviews per 10 km across matched quiet replays with sufficient local coverage. Event shortlist counts use the available event bundles. The quiet rates measure the workload of a matched single-pair screen.

| Case | Rail assessed | Event intervals assessed | Initial rule → localized | Insufficient local context | Matched quiet replays | Quiet reviews per 10 km, initial → localized |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Şekeroba, Türkiye, February 2023 earthquakes | 4.4 km | 9 | 9 → **4** | 0 | 29 | 5.20 → **2.06** |
| Petrinja, Croatia, December 2020 earthquake | 13.7 km at MMI ≥ 7.5 | 28 | 16 → **4** | 0 | 23 | 3.26 → **0.60** |
| Thessaly, Greece, March 2021 earthquake | 5.6 km at MMI ≥ 6.5 | 14 | 4 → **1** | 2 | 10 | 4.17 → **0.73** |
| Storm Daniel, Greece, September 2023 floods | 66.55 km of mapped track | 131 | 78 → **15** | 2 | 30 | 2.45 → **0.54** |
| Ahr Valley, Germany, July 2021 floods | 18.6 km | 37 | 34 → **15** | 0 | 30 | 2.42 → **0.66** |
| **Total** | | **219** | **141 → 39** | **4** | **122** | |

The fitted contrast cutoffs were 0.30 for the Türkiye holdout and 0.35 for the other four. The localized rule retained 5 of 19 intervals that overlapped earlier case-specific suggestions. Four additional Storm Daniel water leads lay outside the localized list. Earlier recommendations and localized flags can overlap spatially even when different measurements drive them. [Replay methodology](research/shared-reach-screening.md) · [Local comparison CSV](../ml/output/localized-screen/comparison.csv)

### Şekeroba, Türkiye

The public reference report evaluates 45 positions and suggests three field-check sections using its original case-specific rules. A railway crossing has documented track disruption. The shared replay of this corridor produces four imagery-review intervals under the localized rule in the table. Native Sentinel-1 processing on Tracks 14 and 21 reproduced directional evidence, with sensitivity to matching-window and map-sampling choices. In an early Track 14 comparison, the crossing magnitude was 55 cm with fine sampling, 47 cm after smoothing, and 4 cm with the published matching settings. The published grid itself gave 44 cm at its nominal origin and 4 cm under a half-cell sampling shift. These are processing sensitivity estimates. The native SLC quiet replay had ten Track 14 pairs and nine Track 21 pairs. At the crossing, Track 14 exceeded its historical range limit on two of ten quiet replays and its azimuth limit on three of ten. Track 21 had zero of nine quiet crossing exceedances in either component. These small samples describe the tested crossing under those settings. Optical control pairs also produced decimeter-to-meter apparent motion, which limits how the event optical estimate can be interpreted. [Public Türkiye report](https://oleksastepaniuk.github.io/RailWatch/) · [Reproducibility pilot](research/sekeroba_reproducibility_pilot_2026-11-27.md) · [Xu et al. displacement study](https://doi.org/10.1038/s43247-023-01030-x)

### Petrinja, Croatia

The screened route covers 13.7 km at MMI ≥ 7.5. Relaxing the projected radar correlation gate from 0.70 to 0.60 increased usable 480 m-window positions from 49 to 87 on Track 146 and from 68 to 98 on Track 124. The strongest reported coherent phase cluster near the Kupa crossing area was 0.60–0.93 cm over 500 m and fell below the unified 1 cm phase minimum. The top localized priority, km 6.50–7.00, includes the bridge and was driven by Track 124 VV brightness change in three of five target cells and zero of twenty neighboring cells. The Croatian railway repair record documents work on the Kupa bridge bearing and support. Satellite and repair evidence agree on the area to review. The satellite result identifies a local surface anomaly. [Croatia report](https://oleksastepaniuk.github.io/RailWatch/petrinja/) · [HŽ Infrastruktura repair record](https://www.hzinfra.hr/wp-content/uploads/2021/12/REBALANS-PLANA-POSLOVANJA-2021..pdf)

### Thessaly, Greece

The 5.6 km eastern mainland corridor at MMI ≥ 6.5 was screened at 58 positions. For Track 102, 38 positions had phase and a historical band. The largest corresponding differential was about 0.85 mm over 500 m. Twelve positions had unusual coherence loss. The unified method selected one imagery-review interval on surface-change evidence. Two intervals had insufficient local context. The available field sources did not provide a chainage-level damaged and inspected-clear benchmark for this corridor. [Thessaly report](https://oleksastepaniuk.github.io/RailWatch/thessaly/) · [Event reconnaissance](https://edcm.edu.gr/images/docs/newsletters/Newsletter_22_2021-Thessaly-EQs.pdf)

### Storm Daniel, Greece

The archive covers 66.55 km of mapped track. Many sampled positions showed unusual radar brightness or optical reflectance, while usable phase coverage was sparse. Only 20 of 635 positions had an event phase measurement in the flood-spanning view used in the early analysis. Projected optical and radar tracking yielded no usable event results in the focused analysis. Rail exposure estimates were sensitive to alignment and mapping tolerance. Published inundation came within 30 m of about 10.83 km of mapped rail across the tested dates. The localized screen kept 15 imagery-review intervals and four additional water leads. Reconnaissance reports document railway impacts at broader locations, with insufficient precision for a direct chainage-level hit rate. [Storm Daniel report](https://oleksastepaniuk.github.io/RailWatch/daniel/) · [Copernicus EMSR692](https://mapping.emergency.copernicus.eu/activations/EMSR692/) · [Damage reconnaissance](https://www.mdpi.com/2673-7094/5/1/16)

### Ahr Valley, Germany

The analysis covers 18.6 km. Track 88 flood-spanning phase was usable at 76 of 181 locations, with a peak 500 m differential of about 5.5 mm in the matched 24-day phase comparison. Optical tracking had limited event coverage and at most four historical control pairs in the pilot, below the eight-pair band requirement. The localized rule produced 15 imagery-review intervals. The earlier priority at km 8.50–9.00 remained on the list. Archived DLR aerial and Copernicus products show extensive flood exposure and damage in the valley, though the available references do not provide a complete checked-clear railway alignment. The ESA APEx flood workflow was explored. Process validation succeeded, but the hosted execution returned an authentication error. The local threshold sensitivity exercise is separate from the published screening pipeline. [Ahr report](https://oleksastepaniuk.github.io/RailWatch/ahr/) · [DLR mapping](https://services.zki.dlr.de/en/activations/items/ACT152/) · [Copernicus mapping](https://emergency.copernicus.eu/mapping/system/files/components/EMSR517_AOI15_GRA_MONIT01_r1_RTP01_v3.pdf) · [ESA APEx flood algorithm](https://algorithm-catalogue.apex.esa.int/apps/flood_detection)

## 6. Additional research and what it established

| Study | Finding |
| --- | --- |
| **Kaikōura, New Zealand, 2016** | A local, rupture-led inspector study covered approximately 112.5 km of railway and proposed five reaches totaling about 7.18 km from mapped rupture context. LiCSAR phase was usable under the pilot rule at 1 of 1,120 positions. An independently processed phase product increased usable coverage to 348 of 1,120. Optical and projected radar tracking contributed little near the focal areas. The satellite additions did not establish an extra inspection reach. This study was outside the five-case calibration. [Local study](research/kaikoura-inspector.md) · [Field reconnaissance](https://bulletin.nzsee.org.nz/article/view/67) |
| **Larissa and regional phase audit** | At Larissa the sampled railway did not cross the strongest deformation seen in the regional map. Ordinary pre-event pairs could yield larger differential values or longer flagged stretches than the event. In a separate audit of the Türkiye route, LiCSAR yielded usable event phase at only 9 of 2,603 sampled route positions under the 0.30 coherence screen. The 2,603 is the number of positions along the route. Seven usable positions came from Track 14 and two from Track 21. [Larissa replay](research/larissa_replay_and_validation_2026-11-27.md) · [Phase coverage audit](research/earthquake_rail_phase_coverage_2026-11-27.md) |
| **Alternative displacement coverage** | Independent processing and pixel-offset products can recover coverage missed by a LiCSAR phase screen. Their viewing geometry, footprint, window size and grid spacing determine whether that extra coverage helps at railway scale. The Türkiye published 3D product combines multiple observations. RailWatch used it as a comparison product and reproduced selected Sentinel-1 offsets locally. Combining the two published Sentinel-1 tracks provided nominal-grid coverage at 2,218 of 2,603 route positions in range (85.2%) and 2,091 in azimuth (80.3%) under the published fit-quality checks. Historical offset calibration was limited to the Şekeroba pilot. [Published offset grids](https://zenodo.org/records/10040732) [Alternative coverage audit](research/alternative_rail_deformation_coverage_2026-11-27.md) · [Xu et al. study](https://doi.org/10.1038/s43247-023-01030-x) · [Associated displacement data](https://doi.org/10.5285/df93e92a3adc46b9a5c4bd3a547cd242) |
| **Ridgecrest and historical replay** | Ridgecrest was a processing consistency check. The historical replay work established how quiet pairs can quantify apparent anomalies and the workload of the screening rule. Neither study supplied an independent set of inspected railway outcomes. [Historical replay notes](research/historical-replay.md) · [Continuous phase screening](research/continuous_rail_phase_screen_2026-11-27.md) |

## 7. Software, outputs and reproduction

| Component | Implementation and data |
| --- | --- |
| Core geospatial software | Python 3.11 with the locked environment in `ml/uv.lock`. NumPy, SciPy and pandas for numerical processing. Rasterio/GDAL, GeoPandas, Shapely and pyproj for raster/vector processing and geometry. Matplotlib and Pillow for evidence plots and assets. Requests and catalogue clients for acquisition. |
| Radar research tooling | ISCE2/Ampcor processes native Sentinel-1 SLC amplitude pairs. ERA5 and PySolid supply atmospheric and solid Earth tide terms used in the Şekeroba range experiments. The processing scripts and manifests live under `ml/inspector/`. [Şekeroba reproduction guide](reproduce-inspector-report.md) |
| Shared screening | `ml/src/railwatch/screening.py` and `localization.py` implement shared decisions. `replay_shared_screen.py` and `replay_localized_screen.py` import saved case measurements. They write interval rankings, measurement-level decisions, matched controls and case-level comparison CSVs. |
| Reports and site | `ml/inspector/render_unified_reports.py` generates the four report and field-evidence page pairs and plots. The site uses HTML, CSS and JavaScript, built with Vite and served by GitHub Pages. The published artifacts were verified in `origin/main` at `52b78c4`. The newer shared replay and renderer source files used here are present in the local Cassini checkout. [Repository](https://github.com/oleksastepaniuk/RailWatch) · [App handoff](inspector-app-handoff.md) |
| Working archive | The original WSL project at `/home/krk/projects/RailWatch` holds the regional and case-specific working inputs under `data/work/`. Cassini keeps saved Şekeroba checkpoint data in Git-ignored `ml/data/` and `ml/outputs/` and replay products in `ml/output/`. The public site carries the report assets. Full replay depends on the archive and checkpoints. |
| Infrastructure | Static reporting, local research computation and external satellite catalogues. No custom hardware. The demonstrated measurements use Copernicus Sentinel-1 and Sentinel-2. Galileo, EGNOS, GOVSATCOM and IRIS² were outside the prototype scope. |

From `ml/` in the local Cassini checkout, with the original working archive and Şekeroba checkpoint available:

```sh
uv sync --locked
export MPLBACKEND=Agg
export PYTHONPATH="$PWD/src"
.venv/bin/python -m unittest discover -s tests
.venv/bin/python inspector/replay_shared_screen.py --archive /home/krk/projects/RailWatch
.venv/bin/python inspector/replay_localized_screen.py --archive /home/krk/projects/RailWatch
.venv/bin/python inspector/render_unified_reports.py --archive /home/krk/projects/RailWatch
```

Build the static site from `web/` using the Node version pinned in `web/.nvmrc`:

```sh
npm ci
npm run build
```

The replay commands regenerate decisions from saved measurements. The raw-data instructions and authentication requirements for Şekeroba are in its reproduction guide. The older case archives provide the other input checkpoints. A full clean-room ingestion run from raw imagery across all cases has yet to be verified. [Şekeroba reproduction guide](reproduce-inspector-report.md) · [Research index](research/README.md)

## 8. Interpretation and evidence limits

- The prototype can rank satellite anomalies and show which evidence contributed, including when only a single modality supported the result. The Croatia bridge interval is a concrete example of overlap with an independently documented asset location.
- Spatial comparison reduces regional and quiet-date review workload. Broad deformation, extensive flooding, and missing neighboring measurements can limit its ability to highlight a reach. Hazard and water overlays preserve context in those cases.
- The 122 quiet observations represent replayed date pairs and may share acquisitions. The reported rates apply to matched single-pair replay. The combined event shortlist takes a maximum across acquisition pairs and families, and its false-alarm rate has yet to be calibrated. Türkiye’s held-out quiet rate exceeded one review per 10 km.
- Every holdout case had already been examined during method design. Earlier suggestions are descriptive comparison labels. Official impact reports, aerial maps and repair records furnish some positive evidence. They can have coarse location precision, and some satellite-derived references share imagery with the screening inputs.
- A damage benchmark needs precise damaged and inspected-clear chainages and consistent asset and event dates. A prospective replay with such records would measure how many damaged sections the screen captures and how much inspection workload it generates.
