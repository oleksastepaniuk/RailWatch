"""Build a retrospective Kaikōura railway inspection report from archived evidence."""
import argparse
from base64 import b64encode
import io
import json
from html import escape
from pathlib import Path
import xml.etree.ElementTree as ET

import geopandas as gpd
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from PIL import Image
from pyproj import Transformer
from scipy.interpolate import RegularGridInterpolator
from shapely.geometry import Point
from shapely.ops import substring


FAULTS = "https://gis2.ecan.govt.nz/arcgis/rest/services/Public/EarthquakeFaults/MapServer/1"
USGS = "https://earthquake.usgs.gov/earthquakes/eventpage/us1000778i/shakemap"
PAPER = "https://bulletin.nzsee.org.nz/article/view/67"
PHOTOS = "https://bulletin.nzsee.org.nz/article/download/67/53"
CRS = 2193
NEAR_M = 100
APPROACH_M = 250
INK = "#192f3a"
RED = "#b5462f"
BLUE = "#266481"
TEAL = "#31776b"
MUTED = "#536a73"


def lines(geometry):
    if geometry.geom_type == "LineString" and not geometry.is_empty:
        yield geometry
    elif hasattr(geometry, "geoms"):
        for part in geometry.geoms:
            yield from lines(part)


def route_sections(rail, faults, near_m=NEAR_M):
    spans = []
    for name, group in faults.groupby("NAME", dropna=False):
        for part in lines(rail.intersection(group.geometry.union_all().buffer(near_m))):
            first, last = sorted(rail.project(Point(x)) for x in (part.coords[0], part.coords[-1]))
            spans.append((max(0, first-APPROACH_M), min(rail.length, last+APPROACH_M),
                          {name if isinstance(name, str) else "Unnamed mapped rupture"}))
    merged = []
    for start, end, names in sorted(spans, key=lambda row: row[:2]):
        if merged and start <= merged[-1][1]:
            first, last, prior = merged.pop()
            merged.append((first, max(last, end), prior | names))
        else:
            merged.append((start, end, names))
    return merged


def shake_data(path):
    xml = ET.parse(path).getroot()
    cols = {i.attrib["name"]: int(i.attrib["index"])-1 for i in xml if i.tag.endswith("grid_field")}
    values = np.fromstring(next(i.text for i in xml if i.tag.endswith("grid_data")), sep=" ")
    values = values.reshape(-1, len(cols))
    lon, lat = values[:, cols["LON"]], values[:, cols["LAT"]]
    x, y = np.unique(lon), np.unique(lat)
    intensity = values[np.lexsort((lon,lat)), cols["MMI"]].reshape(len(y), len(x))
    return x, y, intensity


def image_data(fig):
    buffer = io.BytesIO()
    fig.savefig(buffer, format="png", dpi=157, facecolor="white", bbox_inches="tight", pad_inches=.14)
    plt.close(fig)
    return "data:image/png;base64," + b64encode(buffer.getvalue()).decode()


def region_map(states, rail, faults, shake):
    fig, ax = plt.subplots(figsize=(8.4, 5.2), layout="constrained")
    x, y, mmi = shake
    xx, yy = np.meshgrid(x,y)
    ax.set_facecolor("#e2eff1")
    states.cx[171.3:175.4,-44:-40.7].plot(ax=ax, color="#f2f3ec", edgecolor="#9eafab",linewidth=.6)
    ax.contourf(xx,yy,mmi,[6,7,8,12], colors=["#f9db9f","#f6b67f","#e38c77"],alpha=.83)
    faults.to_crs(4326).plot(ax=ax,color=RED,linewidth=.8,zorder=4)
    rail.to_crs(4326).plot(ax=ax,color=BLUE,linewidth=2.3,zorder=6)
    for name,x0,y0 in [("Kaikōura",173.68,-42.40),("Blenheim",173.96,-41.51),
                       ("Amberley",172.73,-43.16),("Wellington",174.78,-41.28)]:
        ax.scatter(x0,y0,s=9,color=INK,zorder=6)
        ax.annotate(name,(x0,y0),xytext=(5,4),textcoords="offset points",color=INK,fontsize=8,
                    bbox=dict(fc="white",ec="none",alpha=.65,pad=1))
    ax.set(xlim=(171.70,175.15),ylim=(-43.65,-40.95),aspect=1/np.cos(np.deg2rad(42.2)),
           xlabel="Longitude",ylabel="Latitude")
    ax.tick_params(labelsize=8)
    return image_data(fig)


def route_map(rail, faults, regions, context, imagery):
    fig, ax = plt.subplots(figsize=(9.0, 6.5), layout="constrained")
    if imagery:
        spec=json.loads((context/"context-mosaic.json").read_text())
        x0,y0,x1,y1=spec["bounds"]
        ax.imshow(Image.open(context/"context-mosaic.jpg"),extent=(x0,x1,y0,y1), zorder=0)
        ax.set_facecolor("#1b3338")
    else:
        ax.set_facecolor("#edf4f2")
    minx,miny,maxx,maxy=rail.bounds
    draw=faults.cx[minx-3000:maxx+3000,miny-3000:maxy+3000]
    draw.plot(ax=ax,color="#ead081" if imagery else RED,linewidth=.9,zorder=2)
    ax.plot(*rail.xy,color="#182e38",linewidth=3.8,zorder=3)
    ax.plot(*rail.xy,color="#f8f8f1",linewidth=1.65,zorder=4)
    for label,(a,b,_) in regions:
        part=substring(rail,a,b)
        ax.plot(*part.xy,color="#261d1a",lw=7.3,zorder=5)
        ax.plot(*part.xy,color="#ff835e",lw=4.7,zorder=6)
        mid=rail.interpolate((a+b)/2)
        shifts={"A":(26,-7),"B":(-34,-5),"C":(17,4),"D":(22,2),"E":(18,5)}
        ax.annotate(label,(mid.x,mid.y),xytext=shifts.get(label,(19,3)),textcoords="offset points",fontsize=9,
                    color="white",weight="bold",ha="center",va="center",zorder=8,
                    bbox=dict(boxstyle="round,pad=.3",fc=RED,ec="white",lw=.7),
                    arrowprops=dict(arrowstyle="-",color=INK,lw=1))
    ax.text(.96,.94,"↑ N",transform=ax.transAxes,color="white" if imagery else INK,weight="bold",ha="right")
    ax.plot([minx+4500,minx+14500],[miny-950,miny-950],color="white" if imagery else INK,lw=1.8,zorder=10)
    ax.text(minx+9500,miny+750,"10 km",color="white" if imagery else INK,ha="center",fontsize=8)
    ax.set(xlim=(minx-6500,maxx+5500),ylim=(miny-5000,maxy+4500),aspect="equal")
    ax.axis("off")
    return image_data(fig)


def evidence_plot(phase, regions):
    fig, (upper, lower) = plt.subplots(2,1,figsize=(9.5,4.7),sharex=True,layout="constrained",
                                      gridspec_kw={"height_ratios":[3,2]})
    trace = phase[phase.event.eq("20161103_20161127")].sort_values("chainage_m")
    x = trace.chainage_m / 1000
    weakest = trace[["start_coherence","end_coherence"]].min(axis=1,skipna=False)
    upper.plot(x,weakest,color=TEAL,lw=.95,label="Weaker endpoint coherence")
    upper.axhline(.30,color=MUTED,lw=.9,ls="--",label="0.30 phase quality floor")
    upper.set(ylabel="Coherence", ylim=(0,1))
    upper.legend(loc="upper right",fontsize=8,frameon=False)
    measured = trace[trace.difference_cm.notna()]
    lower.scatter(measured.chainage_m/1000,measured.difference_cm,color=BLUE,zorder=4,marker="D",
                  s=43,label="Usable 500 m LOS difference")
    lower.scatter(measured.chainage_m/1000,measured.local_max_cm,color=TEAL,zorder=4,marker="_",
                  s=120,label="Largest historical magnitude")
    if not measured.empty:
        m=measured.iloc[0]
        lower.annotate(f"{m.difference_cm:+.2f} cm",(m.chainage_m/1000,m.difference_cm),
                       xytext=(11,5),textcoords="offset points",fontsize=9,color=BLUE)
    lower.set(xlabel="Distance along the assessed railway from the south end (km)",ylabel="500 m LOS\ndifference (cm)",ylim=(-.02,.85))
    lower.legend(loc="upper right",fontsize=8,frameon=False)
    for ax in (upper,lower):
        for _, (a,b,_) in regions:
            ax.axvspan(a/1000,b/1000,color="#ed8b6f",alpha=.22,lw=0)
        ax.grid(axis="y",alpha=.23)
        ax.spines[["top","right"]].set_visible(False)
    return image_data(fig)


def field_comparison(rail, regions, sites, project):
    items=[]
    for row in sites.itertuples():
        x,y=project.transform(row.source_lon,row.source_lat)
        chainage=rail.project(Point(x,y))
        hit=[label for label,(first,end,_) in regions if first<=chainage<=end]
        items.append((row.site,chainage,hit,row.snap_distance_m,row.field_source))
    return items


def render(root, context, output, boundary_file):
    historical = gpd.read_file(root/"outputs/corridor_phase_screen/kaikoura/railway.geojson")
    rail = historical.to_crs(CRS).geometry.iloc[0]
    faults = gpd.read_file(root/"data/raw/kaikoura_2016/faults_ecan.geojson").to_crs(CRS)
    regions=list(zip("ABCDEFGHIJKLMNOPQRSTUVWXYZ",route_sections(rail,faults)))
    if not regions:
        raise ValueError("No mapped rupture exposure along the assessment route")
    phase=pd.read_csv(root/"outputs/corridor_phase_screen/kaikoura/all_comparisons.csv",dtype={"event":str})
    coverage=pd.read_csv(root/"outputs/rail_deformation_coverage/coverage_summary.csv")
    coverage=coverage[coverage.region.eq("kaikoura")].set_index("product").covered
    sites=pd.read_csv(root/"outputs/kaikoura_2016_phase_screen/field_sites.csv")
    fields=field_comparison(rail,regions,sites,Transformer.from_crs(4326,CRS,always_xy=True))
    geo=Transformer.from_crs(CRS,4326,always_xy=True)
    shake=shake_data(context/"shakemap.xml")
    mmi=RegularGridInterpolator((shake[1],shake[0]),shake[2],bounds_error=False,fill_value=np.nan)
    map_1=region_map(gpd.read_file(boundary_file),historical,faults,shake)
    has_imagery=(context/"context-mosaic.jpg").is_file() and (context/"context-mosaic.json").is_file()
    map_2=route_map(rail,faults,regions,context,has_imagery)
    plot=evidence_plot(phase,regions)
    output.mkdir(parents=True,exist_ok=True)
    results=[]
    records=[]
    for key,(start,end,names) in regions:
        midpoint=rail.interpolate((start+end)/2)
        lon,lat=geo.transform(midpoint.x,midpoint.y)
        name=", ".join(sorted(names))
        pts=[rail.interpolate(at) for at in np.linspace(start,end, max(2,int((end-start)/50)+1))]
        sx,sy=geo.transform([pt.x for pt in pts],[pt.y for pt in pts])
        shaking=mmi(np.column_stack([sy,sx]))
        median_mmi=float(np.nanmedian(shaking)) if np.isfinite(shaking).any() else np.nan
        text_mmi=f"{median_mmi:.1f}" if np.isfinite(median_mmi) else "Unavailable"
        records.append(dict(segment=key,start_m=round(start,2),end_m=round(end,2),length_m=round(end-start,2),
                            faults=name,midpoint_lat=lat,midpoint_lon=lon,median_mmi=median_mmi))
        results.append(f"<tr><th scope='row'>{key}</th><td>{start/1000:.2f}–{end/1000:.2f}</td>"
                       f"<td>{end-start:.0f} m</td><td>{escape(name)}</td><td>{text_mmi}</td><td>{lat:.5f}, {lon:.5f}</td></tr>")
    pd.DataFrame(records).to_csv(output/"inspection_segments.csv",index=False)
    geometries=[substring(rail,start,end) for _,(start,end,_) in regions]
    gpd.GeoDataFrame(records,geometry=geometries,crs=CRS).to_crs(4326).to_file(
        output/"inspection_segments.geojson",driver="GeoJSON")
    names={"oaro_hundalee":"Oaro / Hundalee","papatea_south":"Papatēā south","papatea_north":"Papatēā north"}
    field_rows=[]
    for name,chainage,hit,distance,ref in fields:
        field_rows.append(f"<tr><th scope='row'>{names[name]}</th><td>{chainage/1000:.2f}</td>"
                          f"<td>{', '.join(hit) if hit else 'Outside mapped priority'}</td>"
                          f"<td>{escape(ref)} · {distance:.0f} m source-to-rail snap</td></tr>")
    total=sum(x[1][1]-x[1][0] for x in regions)
    sensitivity={}
    for width in (50,150):
        sections=route_sections(rail,faults,width)
        sensitivity[width]=(len(sections), sum(b-a for a,b,_ in sections)/1000)
    reviewed=phase[phase.difference_cm.notna()]
    pd.DataFrame(reviewed).to_csv(output/"usable_phase_comparisons.csv",index=False)
    if has_imagery:
        map_credit=('EOxCloudless <a href="https://cloudless.eox.at">cloudless.eox.at</a> by EOX IT Services GmbH '
                    '(contains modified Copernicus Sentinel data 2016 and 2017). The mosaic is a map background.')
    else:
        map_credit="Diagram of the historical railway, mapped rupture traces and proposed segments."
    page=f"""<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>RailWatch · Kaikōura railway inspection briefing</title>
<style>
*{{box-sizing:border-box}}body{{margin:0;background:#f5f6f2;color:{INK};font:17px/1.6 system-ui,sans-serif}}
.shell{{width:min(1030px,calc(100% - 38px));margin:auto}} header{{background:#143e43;color:#fff;padding:46px 0 40px}}
nav{{display:flex;flex-wrap:wrap;gap:16px;font-size:.89rem;margin-top:16px}}nav a{{color:#d1e6dc}}
h1{{font-size:clamp(2.3rem,6vw,4.2rem);line-height:1.05;letter-spacing:-.045em;margin:10px 0}}
h2{{font-size:clamp(1.55rem,4vw,2.25rem);line-height:1.12;margin-bottom:.35em}}
section{{padding:30px 0;border-bottom:1px solid #cfdad6}}p{{max-width:840px}}a{{color:#21636a}}
figure{{margin:15px 0;border:1px solid #d1dbd8;border-radius:10px;overflow:hidden;background:#fff}}
figure img{{max-width:100%;display:block;margin:auto}}figcaption{{padding:10px 16px;color:{MUTED};font-size:.87rem}}
.callout{{padding:14px 18px;background:#e5f0ea;border-left:4px solid {TEAL};border-radius:0 7px 7px 0}}
.scroll{{overflow-x:auto}}table{{border-collapse:collapse;width:100%;background:#fff;font-size:.91rem}}
th,td{{text-align:left;padding:8px 13px;border-bottom:1px solid #d9e2df;vertical-align:top}}
thead{{background:#224d52;color:white}}footer{{padding:24px 0;color:{MUTED};font-size:.9em}}
</style><body>
<header><div class="shell"><strong>RailWatch</strong><div>14 November 2016 · New Zealand · Retrospective inspection example</div>
<h1>Kaikōura railway inspection</h1><p>Earthquake exposure and satellite measurement coverage along {rail.length/1000:.1f} km of the Main North Line.</p>
<nav aria-label="Report sections"><a href="#region">Region</a><a href="#route">Route</a><a href="#inspection">Inspection</a>
<a href="#evidence">Evidence</a><a href="#field">Field comparison</a></nav></div></header>
<main class="shell"><section id="region"><h2>Shaking and railway coverage</h2>
<p>The Mw 7.8 earthquake affected a broad part of the South Island. This assessment follows the coastal railway on its pre-earthquake alignment. The shaking map provides regional context.</p>
<figure><img alt="Estimated shaking with the assessed railway and mapped rupture traces" src="{map_1}"><figcaption>
Yellow, orange and terracotta show estimated MMI VI, VII and VIII or higher. Blue marks assessed railway. Red marks mapped 2016 rupture traces.
<a href="{USGS}">USGS ShakeMap</a> · © OpenStreetMap contributors · Natural Earth boundaries.</figcaption></figure></section>
<section id="route"><h2>Proposed inspection segments</h2>
<p>Orange highlights the proposed segments. Pale yellow lines on the satellite view show mapped ground rupture.</p>
<figure><img alt="Map showing the historical railway and the proposed inspection segments" src="{map_2}"><figcaption>{map_credit}. Railway © OpenStreetMap contributors.</figcaption></figure></section>
<section id="inspection"><h2>Where to inspect first</h2>
<p class="callout"><strong>{len(regions)} reaches, {total/1000:.2f} km in total.</strong> Intersect the railway with a 100 m buffer around mapped event ruptures, add 250 m on each approach and merge overlaps. The distances define a review area for this exercise. They are independent of the field damage labels.</p>
<div class="scroll"><table><thead><tr><th>Segment</th><th>Route km</th><th>Length</th><th>Mapped rupture</th><th>Median MMI</th><th>Approximate midpoint lat, lon</th></tr></thead>
<tbody>{"".join(results)}</tbody></table></div>
<p>Using a 50 m buffer yields {sensitivity[50][0]} reaches totalling {sensitivity[50][1]:.2f} km. Using 150 m yields {sensitivity[150][0]} reaches totalling {sensitivity[150][1]:.2f} km. These are sensitivity checks on map proximity. Median MMI is interpolated from USGS ShakeMap along each proposed reach.</p>
<p>Check horizontal alignment and level, then check ballast, embankments and adjoining structures for ground movement. Treat access and slope hazards on the approaches as part of the field review. This rupture screen covers one mechanism. Widespread landslide obstructions and structure damage require separate evidence and inspections.</p>
<p><a href="{FAULTS}">Environment Canterbury mapped 2016 ruptures</a></p></section>
<section id="evidence"><h2>Radar phase measurements</h2>
<p>The 3–27 November Sentinel-1 pair has three preceding 24-day controls. Both endpoints must pass coherence 0.30 to report a 500 m difference. Only one of 1,120 positions passed. The same position was usable in the 3–15 November pair, which had no matched controls in this analysis.</p>
<figure><img alt="Along-route endpoint coherence and the sole phase displacement comparison" src="{plot}"><figcaption>Orange shading marks proposed inspection reaches. Blank parts of the displacement panel lack a usable 500 m phase comparison.</figcaption></figure>
<div class="scroll"><table><thead><tr><th>Measurement</th><th>Result</th><th>Interpretation</th></tr></thead><tbody>
<tr><th scope="row">24-day LiCSAR phase at km 45.45</th><td>+0.55 cm along radar line of sight over 500 m</td><td>Largest of three earlier magnitudes 0.18 cm. Below the original 1 cm screening floor. The range of three controls gives no fixed confidence level.</td></tr>
<tr><th scope="row">12-day LiCSAR phase at the same location</th><td>+0.23 cm over 500 m</td><td>Event measurement with no matched 12-day controls in this analysis.</td></tr>
<tr><th scope="row">Independent UCSD Sentinel-1 phase</th><td>{int(coverage["UCSD Sentinel-1 same dates ≤100m"])} / 1,120 positions</td><td>Both endpoints have a published sample within 100 m. The coverage check has no comparable coherence or uncertainty threshold.</td></tr>
<tr><th scope="row">Aerial photogrammetry</th><td>{int(coverage["Aerial photogrammetry horizontal field"])} / 1,120 positions</td><td>Published horizontal fields cover a small part of the railway.</td></tr>
</tbody></table></div><p>Radar phase measures the change in separation between satellite and ground. The 500 m differences compare ground around the ends of a span. Field survey is needed to determine track geometry.</p>
<p><a href="https://comet.nerc.ac.uk/kaikoura-new-zealand-earthquake/">COMET satellite context</a> · <a href="https://topex.ucsd.edu/NZ_EQ/">UCSD processed radar fields</a> · <a href="https://zenodo.org/records/3561223">Photogrammetry data</a></p>
</section><section id="field"><h2>Field comparison</h2>
<p>Three published photo locations are checked against the proposed reaches after drawing them. Oaro is a rounded reported coordinate. The Papatēā photo positions were inferred from figures and mapped rupture geometry. Those positions therefore share evidence with the exposure screen. This comparison cannot establish independent detection accuracy.</p>
<div class="scroll"><table><thead><tr><th>Field location</th><th>Route km</th><th>Inspection segment</th><th>Location source</th></tr></thead>
<tbody>{"".join(field_rows)}</tbody></table></div>
<p>The photos document displaced or damaged railway at the fault crossings. LiCSAR, the tested UCSD phase field and photogrammetry supplied no usable 500 m comparison at these three locations under the applied quality and proximity rules. Adjacent sections lack inspected-clear labels in this analysis.</p>
<p><a href="{PHOTOS}">Open the original field photographs · Figures 7, 11 and 12</a> · <a href="{PAPER}">Stirling et al. reconnaissance study</a></p>
</section></main><footer class="shell">RailWatch retrospective inspection example · Historical rail geometry © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> · Follow the railway operator’s procedures for operational clearance.</footer></body></html>"""
    if not has_imagery:
        page=page.replace("Pale yellow lines on the satellite view show mapped ground rupture.","Red traces mark mapped ground rupture.")
    if (output/"evidence_figures.json").is_file():
        from kaikoura_evidence_report import evidence_section

        supplement, comparison = evidence_section(output)
        page = page.replace('<section id="field">', supplement + '<section id="field">')
        page = page.replace(f'<p><a href="{PHOTOS}">', comparison + f'<p><a href="{PHOTOS}">')
    (output/"index.html").write_text(page,encoding="utf-8")
    print(pd.DataFrame(records).to_string(index=False))
    print(fields)
    print("Rupture-buffer sensitivity:", sensitivity)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root",type=Path,required=True,help="case root containing the saved analysis inputs")
    parser.add_argument("--context",type=Path,required=True,help="local ShakeMap and optional satellite context")
    parser.add_argument("--out",type=Path,required=True)
    args=parser.parse_args()
    render(args.root,args.context,args.out,args.root/"data/work/inspector_brief/countries.zip")


if __name__=="__main__":
    main()
