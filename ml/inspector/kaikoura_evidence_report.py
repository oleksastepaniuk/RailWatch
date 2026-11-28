"""Add the quantitative multi-sensor evidence to the Kaikōura report."""
from html import escape
import json

import pandas as pd


def describe_plans(plans, sensor):
    return " · ".join(
        f"{p['site']}: {' to '.join(p['event'])} ({len(p['controls'])} historical pairs)"
        for p in plans if p["sensor"] == sensor
    )


def evidence_section(output):
    plots = json.loads((output/"evidence_figures.json").read_text())
    plans = json.loads((output/"evidence_pairs.json").read_text())
    rows = pd.read_csv(output/"evidence_summary.csv")
    context = pd.read_csv(output/"terrain_shaking.csv")
    description = {
        "Optical tracking": (
          "Sentinel-2 near-infrared image matching. A match requires at least 70% clear overlapping pixels, "
          "a correlation of at least 0.70 in both directions, and a forward–backward discrepancy of at most "
          "3.5 m. The event dates were selected using clear-pixel support before comparison of displacement. "
          "Longer pairs can include seasonal and post-earthquake change. "+describe_plans(plans,"optical")),
        "Radar tracking on terrain-corrected VV": (
          "Sentinel-1 Track 52, 3–27 November 2016. We match 320 m and 480 m patches on 10 m projected "
          "RTC images, using the same correlation and round-trip checks as the Türkiye pilot. The result is a "
          "map-plane shift. This run lacks native slant-range and azimuth offset measurements. "
          "A large isolated match needs corroboration before it can support a recommendation."),
        "Radar brightness change": (
          "Median absolute VV change in dB over a 500 m railway section buffered by 120 m. Each view "
          "uses ten 24-day controls. Consecutive controls share images. The pre-earthquake event image "
          "contains VV only, so no VH event comparison is available. The event also changes from single- "
          "to dual-polarization acquisition. Brightness responds to surface and acquisition changes."),
        "Radar phase consistency": (
          "LiCSAR Track 52, 3–27 November. Each point takes the weaker of the two endpoint coherence "
          "values. Up to 17 same-duration controls were available. Low coherence describes the quality "
          "of phase measurements, and can be common even before the earthquake."),
        "Terrain and shaking": (
          "Median and 90th-percentile ground slope within each 500 m section and 120 m buffer. "
          "Copernicus GLO-30 was resampled to the 10 m analysis grid. The slope describes surrounding "
          "ground at the DEM's native scale. MMI is interpolated from the USGS ShakeMap at each center."),
    }
    panels = []
    for title, src in plots.items():
        panels.append(f'<section><h3>{escape(title)}</h3><p>{escape(description[title])}</p>'
                     f'<figure><img loading="lazy" alt="{escape(title)} profiles at both reaches" src="{src}"></figure></section>')

    data = []
    for (site,metric), group in rows.groupby(["site","metric"], sort=False):
        if site == "Entire route" or metric == "brightness VH":
            continue
        event = group[group.value.notna()]
        n_band = int(event.outside_iqr.notna().sum())
        flags = int(event.outside_iqr.eq(True).sum())
        maximum = event.value.max()
        num = f"{maximum:.2f}" if pd.notna(maximum) else "—"
        data.append(f"<tr><th>{escape(site)}</th><td>{escape(metric)}</td><td>{len(event)}/45</td>"
                    f"<td>{int(event.controls.max()) if len(event) and event.controls.notna().any() else 0}</td>"
                    f"<td>{flags}/{n_band}</td><td>{num}</td></tr>")
    field = []
    for site,field_m,label in [("Hundalee",24729,"Oaro / Hundalee"),("Papatēā",75761,"Papatēā south"),
                                ("Papatēā",76983,"Papatēā north")]:
        points=context[context.site.eq(site)]
        nearest=points.loc[(points.chainage_m-field_m).abs().idxmin()]
        d=nearest.chainage_m
        samples=rows[rows.site.eq(site)&rows.chainage_m.eq(d)].set_index("metric")
        values=[]
        for metric in ("optical 480 m","radar 480 m","brightness VV","coherence"):
            v=samples.loc[metric,"value"]
            values.append(f"{v:.2f}" if pd.notna(v) else "—")
        field.append(f"<tr><th>{label}</th><td>{d/1000:.2f}</td>"
                     +"".join(f"<td>{v}</td>" for v in values)
                     +f"<td>{nearest.p90_slope_deg:.1f}°</td><td>{nearest.mmi:.1f}</td></tr>")
    region = rows[(rows.site.eq("Entire route"))&(rows.metric.eq("coherence"))]
    extent = f"{int(region.outside_iqr.eq(True).sum())} of {int(region.outside_iqr.notna().sum())}"
    section=f"""<section id="multi-sensor"><h2>Multi-sensor evidence</h2>
<p>Image tracking, brightness, and slope use two 4.4 km pilots at Hundalee and Papatēā,
each with 45 centers 100 m apart. Coherence was checked along the full route.
Green shows the 1.5 × IQR screening band where at least eight controls were usable.
Grey shows the observed range where at least three controls were usable.
These bands describe historical variation and have no fixed confidence level.</p>
<p>Across the whole route, coherence was below its historical IQR band at {extent} eligible positions.
Use that pattern to see where phase may be unreliable. It does not establish damaged track.</p>
{"".join(panels)}
<h3>Measurement availability</h3><p>Flags are counted only where the event and the IQR band are usable.
Maximum uses the units shown in the corresponding figure. A maximum from a sparse event series can be sensitive to individual matches.</p>
<div class="scroll"><table><thead><tr><th>Reach</th><th>Measure</th><th>Usable event</th><th>Max controls at a usable event point</th><th>IQR flags / eligible</th><th>Event maximum</th></tr></thead><tbody>{"".join(data)}</tbody></table></div>
<p><a href="evidence_summary.csv">Position-level evidence CSV</a> · <a href="evidence_by_pair.csv">Event and control measurements</a> ·
<a href="terrain_shaking.csv">Terrain and shaking</a> · <a href="evidence_pairs.json">Event and control dates</a></p>
<p><a href="https://planetarycomputer.microsoft.com/dataset/sentinel-2-l2a">Sentinel-2 Level-2A catalog</a> ·
<a href="https://planetarycomputer.microsoft.com/dataset/sentinel-1-rtc">Sentinel-1 RTC catalog</a> ·
<a href="https://dap.ceda.ac.uk/neodc/comet/data/licsar_products/">CEDA LiCSAR archive</a></p></section>"""
    comparison=f"""<h3>Satellite measurements at the nearest sampled centers</h3>
<div class="scroll"><table><thead><tr><th>Field location</th><th>Route km</th><th>Optical 480 m (m)</th>
<th>RTC VV tracking 480 m (m)</th><th>VV brightness (dB)</th><th>Coherence</th><th>Slope P90</th><th>MMI</th>
</tr></thead><tbody>{"".join(field)}</tbody></table></div><p>A dash indicates an unavailable measurement. These readings summarize the neighboring ground. The proposed reaches are based on the mapped rupture screen.</p>"""
    return section, comparison
