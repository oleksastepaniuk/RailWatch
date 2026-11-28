# RailWatch

## 1. Short project description

**Project name**

RailWatch

**Slogan**

RailWatch turns satellite observations into a shortlist of railway reaches to review after a disaster.

**Problem**

After an earthquake or flood, railway operators may have to assess tens of kilometres of track, bridges and embankments with limited crews and disrupted access. Engineers and emergency coordinators need to know where to look first, what evidence supports that decision, and where observations leave gaps. Delays in assessment can prolong disruption for passengers, freight and emergency logistics.

**Solution**

RailWatch overlays the affected area on the railway network and screens it in 500 m reaches. It compares satellite measurements with local pre-event observations, then checks whether a change stands out from nearby reaches. The prototype combines radar brightness and coherence, ground-motion estimates where the imagery supports them, optical change, and floodwater or terrain context. Its web reports show a regional map, flagged reaches on satellite imagery, the measurements behind each decision, and a separate comparison with documented damage. Railway engineers retain responsibility for inspection, clearance and reopening decisions.

**Value proposition and impact**

RailWatch applies one transparent screening method across hazards and shows the sources, historical range and coverage behind each flag. In a retrospective replay across five earthquake and flood events, the localized rule reduced the imagery-review shortlist from **141 to 39 reaches**. Four of five held-out cases met a provisional workload target of at most one quiet-period flag per 10 km. These results measure screening workload. Damage-detection accuracy and operational time savings still need validation. The intended benefit is to focus scarce review time and support recovery planning for critical rail links. [RailWatch prototype](https://oleksastepaniuk.github.io/RailWatch/)

## 2. Fit with the hackathon theme and challenge

**Local hackathon theme**

12th CASSINI Hackathon, Ukraine · **EU Space for Peace and Resilience**

**Selected challenge**

Challenge 2 · **Space-enabled crisis response and civil resilience**

**Connection to the project**

RailWatch gives infrastructure managers and crisis teams a common view of affected railway corridors when ground access or early reporting is limited. By showing where satellite evidence supports a closer look, it helps teams plan inspections and coordinate recovery of civilian transport links used by passengers, freight and emergency services. [Official Ukraine hackathon and challenges](https://www.cassini.eu/hackathons/ukraine)

## 3. Use of EU space data, services and signals

- **Copernicus Earth observation** supplies Sentinel‑1 radar for VV/VH change, floodwater screening, image tracking and interferometric phase and coherence. Sentinel‑2 supports optical change and tracking where imagery is clear. Copernicus Emergency Management Service maps provide flood context and comparison data. Copernicus DEM GLO‑30 provides terrain context where available.
- **Galileo / EGNOS** are outside the scope of the current prototype. Railway positions use mapped track geometry and geographic coordinates.
- **GOVSATCOM / IRIS²** are outside the scope of the current prototype.

## 4. Technical architecture and stack

- **Data access.** Microsoft Planetary Computer STAC for Sentinel imagery, Copernicus EMS for event mapping, and CEDA LiCSAR for processed Sentinel‑1 phase and coherence. OpenStreetMap supplies railway and drainage geometry.
- **Processing.** Python with GDAL, Rasterio, GeoPandas, Shapely, NumPy, pandas and SciPy. The pipeline aligns inputs, applies measurement quality checks, computes historical Tukey bands, replays quiet periods and ranks reaches. Matplotlib generates the evidence plots.
- **Frontend.** Static HTML, CSS and JavaScript, built with Vite and hosted on GitHub Pages. The reports provide maps, plots and downloadable CSV and GeoJSON evidence.
- **Hardware.** None. RailWatch is a software-only prototype.
