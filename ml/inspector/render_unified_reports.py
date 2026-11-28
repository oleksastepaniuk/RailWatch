"""Render the four comparison cases with a shared Türkiye-style report template."""

import argparse
from html import escape
import json
from pathlib import Path
from io import BytesIO
import shutil

import geopandas as gp
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from PIL import Image
from pyproj import Transformer
import requests
from shapely.geometry import Point
from shapely.ops import linemerge, substring

from replay_shared_screen import render_table

TABS = (("Türkiye", "index.html"), ("Croatia", "petrinja/index.html"),
        ("Thessaly", "thessaly/index.html"), ("Storm Daniel", "daniel/index.html"),
        ("Ahr Valley", "ahr/index.html"))
FAMILY = {"surface_change": "Surface change", "ground_motion": "Ground motion"}
CASES = {
    "Croatia": {
        "slug": "petrinja", "date": "29 December 2020 · Croatia",
        "title": "Petrinja earthquake", "length": "13.7 km", "positions": "138",
        "regional": "regional-preview.png", "geometry": "screened-track.geojson", "epsg": 32633,
        "region": "Teal shows the railway screened at modeled MMI 7.5 and above. The solid outline marks MMI 7.5 and the dashed outline marks MMI 7.",
        "credit": "USGS ShakeMap · OpenStreetMap contributors",
        "scope": "Two Sentinel-1 views over the screened railway near Sisak. Optical tracking had no usable event comparisons. Native range and azimuth tracking was unavailable.",
        "plots": [
            ("Phase displacement and coherence","phase.png","Phase is a 500 m line-of-sight difference. The Kupa crossing lacked usable phase. Sub-centimetre phase from the earlier shortlist did not pass the shared 1 cm screening floor."),
            ("Radar brightness","brightness.png","VV and VH measure change around the track. Brightness remained within historical bands at the bridge in the original bridge-centered comparison."),
            ("Radar tracking","tracking.png","The plot shows the 0.60 correlation run with a 3.5 m round-trip limit. The shared rule requires both window sizes to flag the same cell. Projected image shifts can reflect changes in surface patterns."),
            ("Shaking and terrain","terrain.png","Modeled shaking and slope explain exposure and terrain. They do not contribute to the localized anomaly score."),
        ],
        "data": [("summary.csv","Event evidence"),("measurements.csv","Event and control pairs"),("optical.csv","Optical coverage")],
        "field_image":"sisak-field-map.png", "field_title": "Kupa railway bridge",
        "field": "HŽ Infrastruktura documented damage to the fixed bearing and its support at the Sisak abutment. The operator also reported that the Zagreb–Sisak line was undamaged, without inspected-clear chainages. Both facts are kept out of the satellite ranking.",
        "field_links": [("Operator repair record","https://www.hzinfra.hr/wp-content/uploads/2021/12/REBALANS-PLANA-POSLOVANJA-2021..pdf")],
    },
    "Thessaly": {
        "slug": "thessaly", "date": "3 March 2021 · Greece",
        "title": "Thessaly earthquake", "length": "5.6 km", "positions": "58",
        "regional": "regional.png", "geometry": "screened-rail.geojson", "epsg": 32634,
        "region": "The assessed alignments are inside modeled MMI 6.5 or higher. No mapped railway reached MMI 7. The strongest mapped displacement was west of the railway.",
        "credit": "USGS ShakeMap · LiCSAR · OpenStreetMap contributors",
        "scope": "One Sentinel-1 viewing direction and ten six-day quiet controls. The saved run covers phase, coherence, radar brightness and projected radar tracking. No optical measurements were run for this case.",
        "plots": [
            ("Phase displacement and coherence","phase-coherence.png","The largest usable phase difference was 0.85 mm over 500 m. Coherence fell below the historical band at 12 positions. The review area lacks usable phase at the original two flagged points."),
            ("Radar brightness","brightness.png","VH exceeded its historical band at two positions. VV exceeded it at none. This helps explain why brightness alone gives little support for a field visit."),
            ("Radar tracking","tracking.png","The two window sizes disagreed at the original review area. Lowering correlation to 0.60 did not increase event coverage. Shared screening uses window agreement before allowing tracking to vote."),
        ],
        "data": [("summary.csv","Phase and coherence"),("radar-summary.csv","Radar measurements"),("radar-per-pair.csv","Radar controls")],
        "field_image":"satellite.png", "field_title":"Railway near Larissa",
        "field":"The reconnaissance report published a railway exposure profile. Track condition in the satellite review area remains unverified, with no documented damage location or inspected-clear chainages for comparison.",
        "field_links":[("Thessaly reconnaissance","https://edcm.edu.gr/images/docs/newsletters/Newsletter_22_2021-Thessaly-EQs.pdf")],
    },
    "Storm-Daniel": {
        "slug":"daniel", "date":"September 2023 · Greece", "title":"Storm Daniel flood",
        "length":"66.5 km", "positions":"635", "regional":"rail-flood-exposure.png",
        "geometry":"data/work/daniel/corridor.geojson", "epsg":32634,
        "region":"Blue shows Copernicus water across observations. The regional map's orange lines show track within 30 m of mapped water. The route length counts separately mapped parallel tracks.",
        "credit":"Copernicus EMSR692 · OpenStreetMap contributors",
        "scope":"Coherence, phase and mapped drainage cover 635 positions. The brightness, tracking, optical and slope measurements cover 114 positions around the first-pass flood review area. The standalone radar water screen covers the whole corridor.",
        "plots":[
            ("Floodwater and radar observations","radar-by-date.png","The water screen uses VV ≤ −15 dB and tests darkening cutoffs of 2, 3 and 4 dB. The 3 dB rule flagged 6.25 km on either early date and 0.22 km on both. Exposure remains visible separately from the localized list."),
            ("Radar brightness","evidence/brightness-tukey.png","Depending on the track and polarization, 69–98 of 114 positions exceeded their bands. A high proportion of flagged samples across the corridor alone gives little local contrast."),
            ("Optical change and tracking","evidence/optical-tukey.png","Near-infrared change exceeded its band at 108 of 114 positions. Optical tracking produced no usable 500 m comparison."),
            ("Radar tracking","evidence/tracking.png","Neither tracking cutoff recovered a usable event comparison in the focus area. The plot is coverage by configuration. Native offsets require authenticated SLC access."),
            ("Phase displacement and coherence","evidence/phase-tukey.png","Only 20 of 635 positions had usable event phase. Coherence fell below its historical band at 205. Missing phase leaves ground motion unresolved."),
            ("Recession checks","evidence/recession.png","The direct pre-flood to recession pair recovered 38 usable phase comparisons, with none in the earlier water-based Area A."),
            ("Terrain and drainage","evidence/terrain.png","Slope and mapped drainage distance describe the surroundings. They do not establish track or culvert condition."),
        ],
        "data":[("overlap-by-product.csv","Copernicus overlap"),("rtc-screen.csv","Water threshold sensitivity"),("review-areas.csv","Earlier water shortlist"),("evidence/summary.csv","Expanded evidence"),("evidence/per-pair.csv","Event and control pairs")],
        "field_image":"rail-flood-exposure.png","field_title":"Domokos and Doxaras",
        "field":"The inventory locations are station-area references. Published reconnaissance describes erosion beneath rails and mud on track in the Domokos area. The original early radar flags were 0.76 km and 2.22 km from the Domokos and Doxaras references respectively. Exact damage limits and inspected-clear chainages are unavailable.",
        "field_links":[("Thessaly damage reconnaissance","https://www.mdpi.com/2673-7094/5/1/16"),("Copernicus EMSR692","https://mapping.emergency.copernicus.eu/activations/EMSR692/")],
    },
    "Ahr-Valley": {
        "slug":"ahr", "date":"14–15 July 2021 · Germany", "title":"Ahr Valley flood",
        "length":"18.6 km","positions":"181","regional":"regional.png","geometry":"corridor.geojson","epsg":32632,
        "region":"Blue shows water detected by DLR on 16 July. Teal shows the screened route. The route uses current OpenStreetMap geometry, which can reflect rebuilding since 2021.",
        "credit":"DLR ZKI water mask · OpenStreetMap contributors",
        "scope":"Track 37 and 139 radar, same-orbit optical imagery, and Track 88 LiCSAR across the sampled route. The flood-spanning LiCSAR pair covers 6–30 July and includes changes after the flood.",
        "plots":[
            ("Floodwater proximity","water-track.png","Either early radar view flagged 3.90 km. Both views flagged 1.02 km. The radar and DLR water screens agreed on 0.14 km, and can share source radar observations."),
            ("Radar brightness","brightness.png","VV and VH were available at all 181 positions. Depending on view and polarization, 44–77 positions exceeded their event-period historical bands."),
            ("Radar tracking","tracking.png","Both window sizes were compared. The report shows the 0.60 run. Apparent metre-scale shifts can be driven by altered surface patterns. Native offsets require authenticated SLC access."),
            ("Optical change and tracking","optical.png","Near-infrared change was usable at 75 positions; tracking at 30 and 35. Four optical control pairs were too few for a Tukey band."),
            ("Phase displacement and coherence","phase.png","Flood-spanning phase was usable at 76 positions. The peak 500 m line-of-sight difference was 5.5 mm. The recession comparison uses a separate six-day baseline."),
            ("Terrain and drainage","terrain.png","Slope and drainage distance add exposure context. The ranking does not use them as damage evidence."),
        ],
        "data":[("flood-by-date.csv","Water threshold sensitivity"),("summary.csv","All measured metrics"),("per-pair.csv","Event and control pairs"),("terrain-drainage.csv","Terrain and drainage")],
        "field_image":"field.png","field_title":"Aerial mapping and documented damage",
        "field":"The DLR aerial footprint intersects 6.64 km of the screened railway. It covers about 495 m of the earlier km 8.50–9.00 review area, which the localized screen also retained. The aerial footprint identifies flood-affected areas. Copernicus separately mapped destroyed railway in the valley, including in the Heimersheim area. Inspected-clear chainages remain unavailable.",
        "field_links":[("DLR aerial flood products","https://services.zki.dlr.de/en/activations/items/ACT152/"),("Copernicus railway damage map","https://emergency.copernicus.eu/mapping/system/files/components/EMSR517_AOI15_GRA_MONIT01_r1_RTP01_v3.pdf")],
    },
}


def aligned_routes(site, directory, archive):
    path = (archive if site["slug"] == "daniel" else directory) / site["geometry"]
    geo = gp.read_file(path).to_crs(site["epsg"])
    if site["slug"] == "thessaly":
        return {str(row.reach): row.geometry for row in geo.itertuples()}
    if site["slug"] == "daniel":
        merged = linemerge(geo.geometry.union_all())
        return {str(i): g for i, g in enumerate(merged.geoms)}
    return {"1" if site["slug"] == "petrinja" else "0": geo.geometry.iloc[0]}


def map_assets(site, directory, reaches, routes):
    crs = site["epsg"]
    transform = Transformer.from_crs(crs, 4326, always_xy=True)
    picks = reaches[reaches.localized | reaches.water_lead].copy()
    picks["geometry"] = [
        substring(routes[r.route], r.reach_start_m, r.reach_end_m) for r in picks.itertuples()
    ]
    lines = gp.GeoSeries(list(routes.values()), crs=crs).to_crs(4326)
    picks = gp.GeoDataFrame(picks, geometry="geometry", crs=crs).to_crs(4326)
    picks[["route","reach_start_m","reach_end_m","localized","water_lead","geometry"]].to_file(directory/"review-reaches.geojson")
    fig, ax = plt.subplots(figsize=(8.5, 5.5))
    lines.plot(ax=ax, color="#70878a", linewidth=1)
    for label, mask, color in [("Water exposure outside localized shortlist",~picks.localized,"#3b82ab"),
                                ("Localized review",picks.localized,"#b45038")]:
        if mask.any():
            picks[mask].plot(ax=ax,color=color,linewidth=2.8)
            ax.plot([],[],color=color,label=label)
    top = picks[picks.localized].iloc[0]
    ax.scatter(top.lon,top.lat,color="#b45038",marker="s",s=36)
    ax.annotate("A",(top.lon,top.lat),xytext=(6,4),textcoords="offset points",weight="bold")
    ax.set(xticks=[],yticks=[],xlabel="",ylabel=""); ax.legend(loc="best")
    fig.tight_layout(); fig.savefig(directory/"unified-route.png",dpi=145);plt.close(fig)

    w, s, e, n = top.geometry.bounds
    bbox = [w-.008,s-.005,e+.008,n+.005]
    args = {"bbox": ",".join(map(str,bbox)), "bboxSR":4326, "imageSR":4326, "size":"900,680", "format":"jpg"}
    url = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export"
    cached = directory/"unified-basemap.jpg"
    metadata = directory/"unified-basemap.json"
    if cached.exists() and metadata.exists() and json.loads(metadata.read_text()).get("bbox")==bbox:
        info=json.loads(metadata.read_text())
        base=Image.open(cached)
    else:
        response=requests.get(url,params={**args,"f":"pjson"},timeout=18)
        response.raise_for_status()
        info=response.json()
        response=requests.get(url,params={**args,"f":"image"},timeout=18)
        response.raise_for_status()
        base=Image.open(BytesIO(response.content))
        base.save(cached)
        metadata.write_text(json.dumps({**info,"bbox":bbox}))
    bounds=info["extent"]
    extent=(bounds["xmin"],bounds["xmax"],bounds["ymin"],bounds["ymax"])
    fig,ax=plt.subplots(figsize=(8.4,5.9))
    ax.imshow(base,extent=extent)
    lines.plot(ax=ax,color="white",linewidth=2)
    if (~picks.localized).any():picks[~picks.localized].plot(ax=ax,color="#65c5f1",linewidth=3)
    picks[picks.localized].plot(ax=ax,color="#ffad54",linewidth=4.4)
    p=top.geometry.interpolate(.5,normalized=True)
    ax.annotate("A",(p.x,p.y),xytext=(8,5),textcoords="offset points",
                bbox=dict(boxstyle="round",fc="#ffad54",ec="#56301d"),weight="bold")
    ax.set(xlim=extent[:2],ylim=extent[2:],xticks=[],yticks=[],xlabel="",ylabel="",
           aspect=1/np.cos(np.deg2rad(top.lat)))
    fig.tight_layout(pad=.15);fig.savefig(directory/"unified-satellite.png",dpi=150);plt.close(fig)
    return top


def figures(directory, row, reaches):
    fig, axes = plt.subplots(len(reaches.route.unique()), 1,
                             figsize=(8.8, min(15, 2.6 * len(reaches.route.unique()))), squeeze=False)
    for axis, (alignment, group) in zip(axes.ravel(), reaches.groupby("route")):
        group = group.sort_values("reach_start_m")
        x = (group.reach_start_m + group.reach_end_m) / 2000
        axis.plot(x, group.contrast, ".-", color="#17565f", label="Reach contrast")
        axis.axhline(row.contrast_cutoff, color="#b45038", ls="--", label="Held-out cutoff")
        yes = group.localized
        axis.scatter(x[yes], group.loc[yes,"contrast"], color="#b45038", s=18, label="Review")
        water = group.water_lead & ~yes
        axis.scatter(x[water], np.zeros(water.sum()), marker="s", color="#3b82ab", s=22, label="Water exposure only")
        axis.set(ylabel=f"Route {alignment}", ylim=(-.06,1.03))
        axis.grid(axis="y", alpha=.22)
    axes[0,0].legend(fontsize=8, ncol=2)
    axes[-1,0].set_xlabel("Distance along sampled alignment (km)")
    fig.tight_layout();fig.savefig(directory/"unified-contrast.png",dpi=145);plt.close(fig)


def img(file, alt, credit=""):
    return (f'<figure class="map"><a href="{file}"><img src="{file}" alt="{escape(alt)}" loading="lazy"></a>'
            + (f"<figcaption>{escape(credit)}</figcaption>" if credit else "") + "</figure>")


def page(site, body, field=False):
    root = "../../" if field else "../"
    local = "../" if field else "./"
    links = []
    for name, target in TABS:
        active = target.startswith(site["slug"] + "/")
        state = (' aria-current="true"' if field else ' aria-current="page"') if active else ""
        links.append(f'<a href="{root}{target}"{state}>{name}</a>')
    nav = "".join(f'<a href="{local}index.html#{target}">{label}</a>'
                  for target,label in (("region","Region"),("route","Route"),("inspection","Review"),("evidence","Evidence")))
    title = "Field comparison" if field else site["title"]
    return f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>RailWatch | {title}</title><link rel="stylesheet" href="{root}unified-report.css"><link rel="stylesheet" href="{root}report-tabs.css"></head>
<body><a class="skip" href="#main">Skip to report</a><header class="site-header"><div class="shell header-inner"><a class="brand" href="{local}index.html">Rail<span>Watch</span></a>
<nav aria-label="Report sections">{nav}<a href="{'./index.html' if field else 'field/index.html'}">Field comparison</a></nav></div>
<div class="report-switcher"><nav class="shell" aria-label="Event reports">{''.join(links)}</nav></div></header><main id="main">{body}</main></body></html>"""


def render_case(site, directory, replay, original, archive, stats):
    reaches=pd.read_csv(replay/"event-reaches.csv",dtype={"route":str})
    reaches["localized"]=reaches.outcome.eq("localized_imagery_review")
    routes=aligned_routes(site,directory,archive)
    top=map_assets(site,directory,reaches,routes)
    figures(directory,stats,reaches)
    measures=pd.read_csv(original/"event-measurements.csv",dtype={"route":str})
    selected=measures[measures.flag & measures.route.eq(top.route) & measures.pair.eq(top.event_pair)
                      & measures.chainage_m.between(top.reach_start_m,top.reach_end_m,inclusive="left")
                      & measures.family.eq(top.family)]
    metrics=", ".join(sorted(selected.series.unique()))
    assert metrics,site["slug"]
    passed=reaches[reaches.localized]
    lead_rows=render_table(["Alignment","Distance (km)","Evidence","Local / nearby flags","Contrast","Prior area"],[
        (r.route,f"{r.reach_start_m/1000:.2f}–{r.reach_end_m/1000:.2f}",FAMILY[r.family],
         f"{r.flagged_cells:.0f}/{r.measured_cells:.0f} vs {r.neighbor_flagged_cells:.0f}/{r.neighbor_measured_cells:.0f}",
         f"{r.contrast:.2f}","Yes" if r.previous_report_area else "—") for r in passed.itertuples()
    ])
    old_water=reaches[reaches.water_lead & ~reaches.localized]
    water_note=(f"<p><strong>Mapped-water exposure.</strong> {len(old_water)} additional intervals remain on the route map as water-based leads. They have no matched historical masks for calibration.</p>" if len(old_water) else "")
    prior_note=(f"Of {stats.prior_review_bins} fixed intervals overlapping earlier review areas, "
                f"{stats.prior_bins_kept} passed again under the localized rule.")
    gaps=stats.insufficient_local_context
    body=f"""<section class="hero"><div class="shell hero-inner"><p class="date">{site['date']}</p><h1>Railway screening<br>after the {site['title']}</h1><p class="lede">Satellite evidence and imagery review priorities.</p>
<dl class="hero-stats"><div><dt>Railway screened</dt><dd>{site['length']}</dd></div><div><dt>Evidence positions</dt><dd>{site['positions']}</dd></div><div><dt>Localized review reaches</dt><dd>{stats.localized_reviews}</dd></div></dl></div></section>
<div class="shell report">
<section id="region" class="block"><div class="section-heading"><h2>Event footprint and railways</h2></div><div class="split">{img(site['regional'],'Regional exposure and railway map',site['credit'])}<aside class="map-copy"><h3>Regional footprint</h3><p>{site['region']}</p></aside></div></section>
<section id="route" class="block"><div class="section-heading"><h2>Proposed imagery review reaches</h2><p>Area A is the highest-ranked reach. The route map shows the full shortlist.</p></div><div class="split">{img('unified-satellite.png','Satellite close-up with the highest-ranked railway reach in orange','Esri World Imagery, acquisition date unspecified · Railway © OpenStreetMap contributors')}<aside class="map-copy"><h3>Read the route maps</h3><ul class="map-key"><li><span class="swatch priority"></span>Localized imagery review</li><li><span class="swatch assessed"></span>Screened railway</li></ul><p>Where shown, blue marks water exposure outside the localized shortlist.</p></aside></div>{img('unified-route.png','Full route and all flagged reaches','Railway © OpenStreetMap contributors · RailWatch shared replay')}</section>
<section id="inspection" class="block"><div class="section-heading"><h2>Why these reaches</h2><p>Review priorities come from the same rule across all four cases.</p></div>
<div class="callout"><h3>Selection rule</h3><p>Use fixed 500 m reaches and 100 m sample cells. For each date pair and evidence family, subtract the flagged share in nearby reaches within 1 km along the railway from the flagged share in the target reach. Require at least two flagged cells and four usable neighboring cells. The highest contrast across eligible date pairs ranks the reach.</p><p>For this case, the cutoff was <strong>greater than {stats.contrast_cutoff:.2f}</strong>. It was fitted using quiet pairs from the other four events, targeting a training mean of no more than one imagery review per 10 km. Matched quiet replay here gave {stats.localized_quiet_per_10_km:.2f} reviews per 10 km, versus {stats.old_quiet_per_10_km:.2f} under the first rule.</p></div>
<div class="segments"><article><span class="segment-id">A</span><h3>Alignment {escape(top.route)} · km {top.reach_start_m/1000:.2f}–{top.reach_end_m/1000:.2f}</h3><p>{FAMILY[top.family]} contrast {top.contrast:.2f}. The target had {top.flagged_cells:.0f}/{top.measured_cells:.0f} flagged cells, versus {top.neighbor_flagged_cells:.0f}/{top.neighbor_measured_cells:.0f} nearby.</p><small>Flagging series on {escape(top.event_pair)} · {escape(metrics)}</small></article></div>
<p>{prior_note} {gaps} intervals lacked enough local context for a decision.</p>{water_note}<p class="field-note"><strong>Suggested action.</strong> Compare dated imagery and operator records at the shortlisted reaches. Lack of an imagery-review flag does not clear a reach. Field dispatch needs separate evidence.</p>{lead_rows}</section>
<section id="evidence" class="block"><div class="section-heading"><h2>Satellite evidence</h2><p>{site['scope']}</p></div>
<article class="evidence-card"><h3>Localized decision plot</h3><p>Points above the red line pass the held-out cutoff. Gaps indicate insufficient local context. Blue squares below the line preserve water-exposure leads without a matched quiet baseline.</p>{img('unified-contrast.png','Along-track contrast, decision cutoff, and water exposure')}</article>
<div class="callout"><h3>How to read the measurement plots</h3><p>Historical Tukey bands use at least eight usable pre-event controls. Low coherence flags the lower tail. Other measurements use the upper tail. The ranker also requires a 1 cm phase difference and agreement between both tracking window sizes before either tracking result can vote. Related observations count once per family and cell.</p></div>
"""
    for title,file,note in site["plots"]:
        body+=f'<article class="evidence-card"><h3>{escape(title)}</h3><p>{escape(note)}</p>{img(file,title)}</article>'
    series = measures.groupby(["series", "pair"], as_index=False).agg(
        positions=("value", "size"), usable=("value", "count"),
        eligible=("eligible", "sum"), flags=("flag", "sum"),
    )
    body += '<article class="evidence-card"><h3>Measurement coverage and flags</h3><p>Flags include the shared measurement checks and precede the reach-level localization rule. A zero in the historical comparison column means that the series could not vote. Check the full event and control tables for values and units.</p>'
    body += render_table(["Measurement series","Dates","Usable samples","Historical comparisons","Sample flags"],[
        (r.series,r.pair,f"{r.usable}/{r.positions}",r.eligible,r.flags if r.eligible else "—")
        for r in series.itertuples()
    ]) + "</article>"
    exports=[("unified-reaches.csv","Shared ranking"),("unified-quiet.csv","Matched quiet replays"),("review-reaches.geojson","Review geometry"),*site["data"]]
    for file,label in exports[3:]:
        if not (directory/file).is_file():raise FileNotFoundError(directory/file)
    body+='<p class="small">'+ " · ".join(f'<a href="{file}">{label}</a>' for file,label in exports)+"</p></section>"
    body+='<section class="block"><a href="field/index.html">Continue to field comparison →</a></section></div>'
    field_detail=prior_note
    if site["slug"]=="petrinja":
        p=Transformer.from_crs(4326,site["epsg"],always_xy=True).transform(16.3805313,45.4735621)
        km=routes["1"].project(Point(*p))/1000
        bridge=passed[(passed.route=="1") & (passed.reach_start_m<=km*1000) & (passed.reach_end_m>km*1000)]
        field_detail+=f" The bridge is near km {km:.2f} on this alignment. "+("It falls in a shortlisted reach. The triggering surface-change evidence does not resolve the bearing." if not bridge.empty else "It falls outside the localized shortlist.")
    if site["slug"]=="daniel":
        field_detail+=" The earlier flood review area remains visible as exposure context. The wider flood signal and approximate inventory coordinates limit validation."
    links=" · ".join(f'<a href="{url}">{escape(label)}</a>' for label,url in site["field_links"])
    field=f"""<section class="hero"><div class="shell hero-inner"><p class="date">{site['date']}</p><h1>What the field evidence shows</h1><p class="lede">How the satellite shortlist compares with the records available after the event.</p></div></section>
<div class="shell report"><section class="block"><div class="section-heading"><h2>{site['field_title']}</h2></div><div class="split">{img('../'+site['field_image'],'Field comparison location map')}<aside class="map-copy"><h3>Available evidence</h3><p>{site['field']}</p><p>{links}</p></aside></div></section>
<section class="block"><div class="section-heading"><h2>What the screen recovered</h2></div><p>{field_detail}</p><p>Earlier review areas are a record of previous screening decisions. Their overlap with the new list does not measure damage-detection accuracy.</p></section>
<section class="block"><a href="../index.html#inspection">← Back to the review decisions</a></section></div>"""
    shutil.copyfile(replay/"event-reaches.csv",directory/"unified-reaches.csv")
    shutil.copyfile(replay/"matched-replays.csv",directory/"unified-quiet.csv")
    (directory/"index.html").write_text(page(site,body),encoding="utf-8")
    (directory/"field/index.html").write_text(page(site,field,True),encoding="utf-8")
    print(site["title"],len(passed),"reaches",metrics,flush=True)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive",type=Path,required=True)
    args=parser.parse_args()
    ml=Path(__file__).resolve().parents[1]
    web=ml.parent/"web"
    shutil.copyfile(web/"src/style.css",web/"public/unified-report.css")
    replay=ml/"output/localized-screen"
    stats=pd.read_csv(replay/"comparison.csv").set_index("case")
    for name,site in CASES.items():
        render_case(site,web/"public"/site["slug"],replay/name,ml/"output/unified-screen"/name,args.archive,stats.loc[name])


if __name__=="__main__":
    main()
