"""Measure Kaikōura optical/RTC tracking, brightness, coherence and terrain."""
import argparse
from datetime import date, timedelta
from functools import lru_cache
import json
from pathlib import Path

import geopandas as gpd
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from pyproj import Transformer
import rasterio
from rasterio.features import geometry_mask
from scipy.ndimage import binary_erosion
from scipy.interpolate import RegularGridInterpolator
from scipy.signal import correlate
from shapely.ops import substring

from kaikoura_inspector import image_data, shake_data
from railwatch.coverage import sample_raster
from sekeroba_image_tracking import MAX_CLOSURE_PX, MIN_NCC, SEARCH_PX, measure

SITE = {"Hundalee": 24550, "Papatēā": 76150}
FILE_SITE = {"Hundalee": "Hundalee", "Papatēā": "Papatea"}
RADAR_EVENT = (date(2016, 11, 3), date(2016, 11, 27))
OPTICAL_OPTIONS = [
    (date(2016,11,5),date(2016,11,15)),
    (date(2016,11,12),date(2016,11,22)),
    (date(2016,11,5),date(2016,11,25)),
]
QUALITY_BAND_MIN = 8
OPTICAL_MIN_CLEAR = .70


def rail_profiles(root):
    line = gpd.read_file(root/"outputs/corridor_phase_screen/kaikoura/railway.geojson").to_crs(2193).geometry.iloc[0]
    for site, midpoint in SITE.items():
        chainage = np.arange(midpoint - 2200, midpoint + 2201, 100)
        endpoints = sorted(set(np.r_[chainage-250,chainage+250]))
        yield site, line, chainage, {s:line.interpolate(s) for s in endpoints}


@lru_cache(maxsize=12)
def crop(context, metric, site, day):
    p = context / "crops" / f"{metric}_{FILE_SITE[site]}_{day}.npz"
    if not p.is_file():
        return None
    with np.load(p) as data:
        layers = {name:data[name] for name in data.files if name != "transform"}
        return layers, rasterio.Affine(*data["transform"][:6])


@lru_cache(maxsize=12)
def image(context, metric, site, day):
    data = crop(context, metric, site, day)
    if data is None:
        return None
    layers, transform = data
    values = layers["B08" if metric == "optical" else "vv"]
    okay = np.isfinite(values) & (values>0)
    if metric == "optical":
        okay &= binary_erosion(np.isin(layers["SCL"], (4,5)), iterations=2)
        return values, okay, transform
    amplitude = np.zeros_like(values)
    amplitude[okay] = 10*np.log10(values[okay])
    return amplitude, okay, transform


def date_list(context, metric, site):
    return sorted(date.fromisoformat(p.stem[-10:]) for p in (context/"crops").glob(f"{metric}_{FILE_SITE[site]}_*.npz"))


def masked_shift(template, valid_template, search, valid_search):
    if valid_template.sum() < OPTICAL_MIN_CLEAR * template.size:
        return np.nan, np.nan, np.nan
    good0, good1 = valid_template.astype(float), valid_search.astype(float)
    t, u = np.where(valid_template, template, 0).astype(float), np.where(valid_search, search, 0).astype(float)
    def corr(a, b):
        return correlate(a,b,mode="valid",method="fft")
    n = corr(good1,good0).round()
    okay = n >= OPTICAL_MIN_CLEAR * template.size
    n = np.maximum(n,1)
    sum_t, sum_u = corr(good1,t),corr(u,good0)
    tv = np.maximum(corr(good1,t*t)-sum_t**2/n,0)
    uv = np.maximum(corr(u*u,good0)-sum_u**2/n,0)
    cross = corr(u,t)-sum_t*sum_u/n
    score = np.full(n.shape,-np.inf)
    denom = np.sqrt(tv*uv)
    np.divide(cross,denom,out=score,where=okay&(denom>0))
    row,col = np.unravel_index(int(score.argmax()),score.shape)
    peak=score[row,col]
    if not np.isfinite(peak) or not (0<row<score.shape[0]-1 and 0<col<score.shape[1]-1):
        return np.nan,np.nan,np.nan
    offsets=[]
    for left,right in [(score[row-1,col],score[row+1,col]),(score[row,col-1],score[row,col+1])]:
        curve=left-2*peak+right
        offsets.append(.5*(left-right)/curve if np.isfinite(curve) and curve<0 else 0.)
    return row+offsets[0]-SEARCH_PX,col+offsets[1]-SEARCH_PX,peak


def measure_optical(before, after, good_before, good_after, row, col, half):
    radius = half+SEARCH_PX
    if min(row,col)<radius or row+radius>before.shape[0] or col+radius>before.shape[1]:
        return {"status":"outside_grid"}
    patch=np.s_[row-half:row+half,col-half:col+half]
    field=np.s_[row-radius:row+radius,col-radius:col+radius]
    dy,dx,forward=masked_shift(before[patch],good_before[patch],after[field],good_after[field])
    back_y,back_x,backward=masked_shift(after[patch],good_after[patch],before[field],good_before[field])
    closure=np.hypot(dy+back_y,dx+back_x)
    okay=np.isfinite(closure) and closure<=MAX_CLOSURE_PX and min(forward,backward)>=MIN_NCC
    return {"status":"usable" if okay else "low_match_quality", "east_m":dx*10, "north_m":-dy*10,
            "closure_m":closure*10}


def window_support(first, second, endpoints):
    if first is None or second is None:
        return 0
    valid = first[1] & second[1]
    inverse = ~first[2]
    check = {}
    for d, point in endpoints.items():
        col, row = map(int, inverse*(point.x,point.y))
        radius = 20
        check[d]=(min(row,col)>=radius and row+radius<=valid.shape[0] and col+radius<=valid.shape[1]
                  and valid[row-radius:row+radius,col-radius:col+radius].mean() >= OPTICAL_MIN_CLEAR)
    return sum(check[d] and check[d+500] for d in check if d+500 in check)


def choose_pairs(context, metric, site, endpoints):
    if metric == "radar":
        event = RADAR_EVENT
    else:
        dates_available = date_list(context,metric,site)
        cutoff = date(2016,11,14)
        choices = [(a,b) for a in dates_available if a<cutoff for b in dates_available if b>=cutoff
                   and 10 <= (b-a).days <= 100 and (b-a).days%10 == 0]
        event = max(choices, key=lambda pair: (
            window_support(image(context,metric,site,pair[0]),image(context,metric,site,pair[1]),endpoints),
            -(pair[1]-pair[0]).days, -pair[1].toordinal()
        ), default=OPTICAL_OPTIONS[0])
    duration = event[1]-event[0]
    dates = set(date_list(context,metric,site))
    pairs = sorted((a,a+duration) for a in dates if a+duration in dates and a+duration<=event[0])
    if metric=="optical":
        scores = [window_support(image(context,metric,site,a),image(context,metric,site,b),endpoints)
                  for a,b in pairs]
        # First choose clean inputs, using no displacement result.
        pairs = [p for p, support in zip(pairs,scores,strict=True) if support>0]
    return event, pairs[-10:]


def sample_tracking(context, metric, site, chainage, endpoints, event, controls):
    rows = []
    for pair in (event,*controls):
        first, second = [image(context,metric,site,day) for day in pair]
        for half in (16,24):
            matches = {}
            if first is not None and second is not None:
                before, good_before, transform = first
                after, good_after, next_transform = second
                if transform!=next_transform:
                    raise ValueError(f"Different image grids {site} {pair}")
                for d, point in endpoints.items():
                    col,row = map(int,(~transform)*(point.x,point.y))
                    method=measure_optical if metric=="optical" else measure
                    matches[d]=method(before,after,good_before,good_after,row,col,half)
            label = f"{metric} {half*20} m"
            for d in chainage:
                a = matches.get(d-250, {})
                b = matches.get(d+250, {})
                okay = a.get("status")==b.get("status")=="usable"
                e = b["east_m"]-a["east_m"] if okay else np.nan
                n = b["north_m"]-a["north_m"] if okay else np.nan
                closure = max(a["closure_m"],b["closure_m"]) if okay else np.nan
                rows.append([site,label,d,*pair,pair==event,np.hypot(e,n),closure])
    return rows


def local_context(context, line, site, chainage, event, controls, shaking):
    terrain = crop(context,"terrain",site,"dem")
    reference = terrain or crop(context,"radar",site,event[0])
    if reference is None:
        return [], []
    grid = reference[1]
    masks = [geometry_mask([substring(line,d-250,d+250).buffer(120)], transform=grid, out_shape=(700,700),
                           invert=True) for d in chainage]
    rows = []
    for pair in (event,*controls):
        first, second = [crop(context,"radar",site,day) for day in pair]
        for pol in ("vv","vh"):
            change = np.full((700,700),np.nan)
            if first and second:
                a,b = first[0][pol],second[0][pol]
                valid = np.isfinite(a)&np.isfinite(b)&(a>0)&(b>0)
                change[valid] = 10*np.abs(np.log10(b[valid])-np.log10(a[valid]))
            for d, mask in zip(chainage,masks,strict=True):
                values = change[mask & np.isfinite(change)]
                value = float(np.median(values)) if len(values) and len(values)>=.8*mask.sum() else np.nan
                rows.append([site,f"brightness {pol.upper()}",d,*pair,pair==event,value,np.nan])
    ll = Transformer.from_crs(2193,4326,always_xy=True)
    lon,lat = ll.transform([line.interpolate(d).x for d in chainage],
                           [line.interpolate(d).y for d in chainage])
    mmi = shaking(np.column_stack([lat,lon]))
    slopes = np.full((700,700),np.nan)
    if terrain:
        dy,dx = np.gradient(terrain[0]["data"],10,10)
        slopes = np.degrees(np.arctan(np.hypot(dx,dy)))
    return rows, [
        {"site":site,"chainage_m":d,"median_slope_deg":np.nanmedian(slopes[mask]),
         "p90_slope_deg":np.nanpercentile(slopes[mask],90),"mmi": intensity}
        for d,mask,intensity in zip(chainage,masks,mmi,strict=True)
    ]


def coherence(root, context, line, profiles):
    frame = root/"data/raw/kaikoura_2016/052A_13183_181613"
    candidate = {p.name:p for directory in (context/"coherence",frame) for p in directory.glob("*.geo.cc.tif")}
    latlon = Transformer.from_crs(2193,4326,always_xy=True)
    rows = []
    for name,path in sorted(candidate.items()):
        a,b = [date.fromisoformat(s) for s in name.split(".")[0].split("_")]
        if (b-a)!=timedelta(days=24) or ((a,b)!=RADAR_EVENT and b>RADAR_EVENT[0]):
            continue
        with rasterio.open(path) as source:
            if source.dtypes[0]!="uint8":
                raise ValueError(f"Unexpected coherence encoding: {path.name}")
            for site,chain in profiles:
                ends = [line.interpolate(d + off) for off in (-250,250) for d in chain]
                xy = np.column_stack(latlon.transform([pt.x for pt in ends],[pt.y for pt in ends]))
                values = sample_raster(source,xy) / 255
                values[values==0]=np.nan
                weaker = np.minimum(values[:len(chain)],values[len(chain):])
                rows.extend([site,"coherence",d,a,b,(a,b)==RADAR_EVENT,val,np.nan]
                            for d,val in zip(chain,weaker,strict=True))
    return rows


def compare(measurements):
    key=["site","metric","chainage_m"]
    control = measurements[~measurements.event].groupby(key).value
    controls=control.agg(controls="count",min_control="min",max_control="max")
    quartiles=control.quantile([.25,.75]).unstack().rename(columns={.25:"q1",.75:"q3"})
    controls=controls.join(quartiles)
    span=1.5*(controls.q3-controls.q1)
    controls["lower"]=(controls.q1-span).clip(lower=0).where(controls.controls.ge(QUALITY_BAND_MIN))
    controls["upper"]=(controls.q3+span).where(controls.controls.ge(QUALITY_BAND_MIN))
    plot=measurements[measurements.event].set_index(key).join(controls).reset_index()
    plot["below_control_min"]=plot.value.lt(plot.min_control).where(plot.value.notna() & plot.min_control.notna())
    plot["above_control_max"]=plot.value.gt(plot.max_control).where(plot.value.notna() & plot.max_control.notna())
    plot["outside_iqr"]=(plot.value.gt(plot.upper)&plot.metric.ne("coherence") | plot.value.lt(plot.lower)&
                          plot.metric.eq("coherence")).where(plot.lower.notna()&plot.value.notna())
    return plot


def plots(plots, terrain):
    groups = [
        ("Optical tracking",("optical 320 m","optical 480 m"),"500 m difference (m)"),
        ("Radar tracking on terrain-corrected VV",("radar 320 m","radar 480 m"),"500 m map-plane shift difference (m)"),
        ("Radar brightness change",("brightness VV","brightness VH"),"Median absolute change (dB)"),
        ("Radar phase consistency",("coherence",),"Weaker endpoint coherence"),
    ]
    result = {}
    for title,metrics,units in groups:
        fig,axes=plt.subplots(len(metrics),2,figsize=(9.2,2.45*len(metrics)+.55),sharex="col",
                              squeeze=False,layout="constrained")
        for i,metric in enumerate(metrics):
            for j,site in enumerate(SITE):
                ax=axes[i,j]
                rows=plots[plots.metric.eq(metric)&plots.site.eq(site)].sort_values("chainage_m")
                x=rows.chainage_m/1000
                if len(x):
                    ax.set_xlim(float(x.min()),float(x.max()))
                ax.fill_between(x,rows.min_control.where(rows.controls.ge(3)),rows.max_control.where(rows.controls.ge(3)),
                                color="#c9d9d6",alpha=.67,label="Observed control range (3+ pairs)")
                ax.fill_between(x,rows.lower,rows.upper.clip(upper=1) if metric=="coherence" else rows.upper,
                                color="#5aa398",alpha=.29,label="IQR screening band (8+ pairs)")
                ax.plot(x,rows.value,"-o",ms=2,lw=1.3,color="#235d80",label="Earthquake pair")
                ax.set_title(f"{site} · {metric.split(' ',1)[-1] if metric!='coherence' else 'coherence'}",loc="left",fontsize=10)
                if j==0:
                    ax.set_ylabel(units,fontsize=8)
                if i==len(metrics)-1:
                    ax.set_xlabel("Route km",fontsize=8)
                ax.grid(axis="y",alpha=.2)
                ax.spines[["top","right"]].set_visible(False)
                if not rows.value.notna().any():
                    ax.text(.5,.5,"No usable event measurement",transform=ax.transAxes,
                            ha="center",va="center",fontsize=9,color="#596c72")
        handles,labels=axes[0,0].get_legend_handles_labels()
        fig.legend(handles,labels,loc="outside lower center",ncol=3,fontsize=7.8,frameon=False)
        result[title]=image_data(fig)
    fig,axes=plt.subplots(2,2,figsize=(9.2,4.3),sharex="col",layout="constrained")
    for j,site in enumerate(SITE):
        r=terrain[terrain.site.eq(site)]
        x=r.chainage_m/1000
        axes[0,j].plot(x,r.median_slope_deg,color="#266481",label="Median")
        axes[0,j].plot(x,r.p90_slope_deg,color="#b5462f",lw=1,label="90th percentile")
        axes[1,j].plot(x,r.mmi,color="#31776b")
        axes[0,j].set_title(site,loc="left")
        axes[1,j].set_xlabel("Route km")
        for row in (0,1):
            axes[row,j].grid(axis="y",alpha=.24)
            axes[row,j].spines[["top","right"]].set_visible(False)
    axes[0,0].set_ylabel("Ground slope (°)")
    axes[0,0].legend(fontsize=8,frameon=False)
    axes[1,0].set_ylabel("Modeled MMI")
    result["Terrain and shaking"]=image_data(fig)
    return result


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root",type=Path,required=True)
    p.add_argument("--context",type=Path,required=True)
    p.add_argument("--out",type=Path,required=True)
    args=p.parse_args()
    rows,ground,plans,local=[],[],[],[]
    shake=shake_data(args.context/"shakemap.xml")
    shaking=RegularGridInterpolator((shake[1],shake[0]),shake[2],bounds_error=False,fill_value=np.nan)
    for site,line,chainage,endpoints in rail_profiles(args.root):
        local.append((site,chainage))
        for sensor in ("optical","radar"):
            event,controls=choose_pairs(args.context,sensor,site,endpoints)
            plans.append(dict(site=site,sensor=sensor,event=[str(d) for d in event],
                              controls=[[str(d) for d in pair] for pair in controls]))
            rows.extend(sample_tracking(args.context,sensor,site,chainage,endpoints,event,controls))
            if sensor=="radar":
                brightness,context=local_context(args.context,line,site,chainage,event,controls,shaking)
                rows.extend(brightness)
                ground.extend(context)
    route_phase=pd.read_csv(args.root/"outputs/corridor_phase_screen/kaikoura/all_comparisons.csv")
    whole=np.sort(route_phase.chainage_m.unique())
    rows.extend(coherence(args.root,args.context,line,local+[("Entire route",whole)]))
    columns=["site","metric","chainage_m","start","end","event","value","closure_m"]
    measurements=pd.DataFrame(rows,columns=columns)
    result=compare(measurements)
    terrain=pd.DataFrame(ground)
    args.out.mkdir(parents=True,exist_ok=True)
    result.to_csv(args.out/"evidence_summary.csv",index=False)
    measurements.to_csv(args.out/"evidence_by_pair.csv",index=False)
    terrain.to_csv(args.out/"terrain_shaking.csv",index=False)
    (args.out/"evidence_pairs.json").write_text(json.dumps(plans,indent=2))
    figures=plots(result[result.site.isin(SITE)],terrain)
    (args.out/"evidence_figures.json").write_text(json.dumps(figures))
    print(result.groupby(["site","metric"]).agg(event_used=("value","count"),max_controls=("controls","max"),
          positions_with_8=("lower","count"),largest_event=("value","max")).to_string(),flush=True)
    print(json.dumps(plans,indent=1),flush=True)


if __name__=="__main__":
    main()
