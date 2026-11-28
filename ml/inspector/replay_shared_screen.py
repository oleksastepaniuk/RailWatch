"""Replay saved RailWatch measurements through the shared screening rule."""

import argparse
from html import escape
from pathlib import Path
import re

import geopandas as gpd
from matplotlib import use
import numpy as np
import pandas as pd
from shapely import (
    line_locate_point,
    points,
)
from shapely.ops import linemerge

from railwatch.screening import RULE, replay_case

use("Agg")


def read(path):
    return pd.read_csv(path)


def indexed_anchors(path, route_column, distance_column):
    return read(path).rename(columns={route_column: "route", distance_column: "chainage_m"}).rename_axis("anchor").reset_index()


def standardize(rows, anchors):
    """Translate stored measurement names and keep one preregistered tracking cutoff."""
    rows = rows[rows.role.isin(["event", "control"])].copy()
    rows = rows[~rows.metric.str.contains(r" / 0\.70$", regex=True)].copy()
    rows["track"] = rows.track.astype(str)
    rows["series"] = rows.track + " / " + rows.metric
    tracking = rows.metric.str.contains("tracking", case=False)
    phase = rows.metric.str.startswith("Phase")
    native = rows.metric.str.startswith("Native")
    optical = rows.metric.str.startswith("Optical")
    rows["family"] = np.where(tracking | phase | native, "ground_motion", "surface_change")
    rows["kind"] = np.select([phase, tracking], ["phase_cm", "window_tracking"], default="direct")
    rows["view"] = np.where(optical, "optical", "radar") + " " + rows.track
    rows["tail"] = np.where(rows.metric.str.startswith("Coherence"), "low", "high")
    # Match acquisition pairs across metric files even when tile or formatting differs.
    def dates(pair):
        parts = re.findall(r"\d{4}-\d{2}-\d{2}|(?<!\d)\d{8}(?!\d)", str(pair))
        if len(parts) != 2:
            raise ValueError(f"Invalid acquisition pair: {pair}")
        return "/".join(x.replace("-", "") for x in parts)

    lookup = {p: dates(p) for p in rows.pair.unique()}
    rows["pair"] = rows.pair.map(lookup)
    dates = rows.pair.str.split("/", expand=True)
    start = pd.to_datetime(dates[0], format="%Y%m%d")
    end = pd.to_datetime(dates[1], format="%Y%m%d")
    duration = (end - start).dt.days
    event = rows.role.eq("event")
    expected = pd.DataFrame({
        "series": rows.loc[event, "series"],
        "start": start[event],
        "duration": duration[event],
    }).drop_duplicates().set_index("series")
    if not expected.index.is_unique:
        raise ValueError("A measurement series has incompatible event windows")
    rows = rows[event | (
        end.le(rows.series.map(expected.start))
        & duration.eq(rows.series.map(expected.duration))
    )].copy()
    return rows.drop(columns=["route", "chainage_m"], errors="ignore").merge(anchors[["anchor", "route", "chainage_m"]], on="anchor", validate="many_to_one")


def fold_events(rows):
    return rows.assign(role=np.where(rows.event, "event", "control"))


def turkiye(ml, web):
    base = ml / "outputs/sekeroba_pilot"
    points = gpd.read_file(web / "data/sekeroba/samples.geojson")
    anchors = pd.DataFrame({
        "anchor": points.chainage_m,
        "chainage_m": points.chainage_m,
        "route": "Şekeroba",
        "lon": points.geometry.x,
        "lat": points.geometry.y,
    })
    native = read(base / "radar_14_21_era5_set_measurements.csv")
    native = native[native.pair.isin(["event", "control"])].rename(columns={"pair": "role", "dates": "pair"})
    native["value"] = native.difference_m.abs().where(native.usable)
    native["metric"] = "Native " + native.direction
    radar = []
    for name in ("brightness", "coherence"):
        p = fold_events(read(base / f"radar_{name}_control_measurements.csv")).rename(columns={"dates": "pair"})
        if name == "brightness":
            p["metric"] = p.metric + " brightness"
        radar.append(p)
    optical = read(base / "optical_iqr_control_measurements.csv").rename(
        columns={"pair": "role", "difference_m": "value"}
    )
    optical["track"] = "S2"
    optical["metric"] = "Optical tracking " + optical.chip_m.astype(str) + " m"
    optical["pair"] = optical.start + "/" + optical.end
    rows = pd.concat([native, *radar, optical], ignore_index=True)
    rows["anchor"] = rows.center_m + 2200
    prior = anchors.chainage_m.between(1750, 2050) | anchors.chainage_m.between(2150, 2550) | anchors.chainage_m.between(2950, 3650)
    return anchors, rows, None, anchors[prior]


def croatia(web):
    base = web / "petrinja"
    anchors = indexed_anchors(base / "anchors.csv", "reach", "distance_m")
    radar = fold_events(read(base / "measurements.csv"))
    optical = fold_events(read(base / "optical.csv")).rename(columns={"chainage_m": "distance_m"})
    optical = optical.merge(anchors[["anchor", "chainage_m"]], left_on="distance_m", right_on="chainage_m", validate="many_to_one")
    optical["pair"] = optical.start + "/" + optical.end
    optical["track"] = "S2"
    optical["metric"] = optical.metric.str.replace("optical ", "Optical tracking ", regex=False)
    prior = read(base / "candidate-reaches.csv").iloc[0]
    return anchors, pd.concat([radar, optical], ignore_index=True), None, anchors[anchors.anchor.between(prior.start_anchor, prior.end_anchor)]


def thessaly(web):
    base = web / "thessaly"
    anchors = indexed_anchors(base / "summary.csv", "reach", "distance_m")
    phase = read(base / "per-pair.csv").melt(
        id_vars=["anchor", "pair", "event"], value_vars=["coherence", "los_difference_cm"],
        var_name="metric", value_name="value"
    )
    phase["metric"] = phase.metric.map({"coherence": "Coherence", "los_difference_cm": "Phase difference (cm)"})
    rows = fold_events(pd.concat([phase, read(base / "radar-per-pair.csv")], ignore_index=True))
    rows["track"] = "102"
    return anchors, rows, None, anchors[anchors.anchor.isin([7, 8])]


def ahr(web):
    base = web / "ahr"
    anchors = read(base / "anchors.csv").rename(columns={"way": "route"})
    anchors["chainage_m"] = (anchors.km * 1000).round(3)
    water = read(base / "flood-route-samples.csv")
    water = water[water.either & water.dlr].assign(route=anchors.route.iloc[0], support_m=20)
    p = read(base / "review-areas.csv").iloc[0]
    prior = anchors[anchors.chainage_m.between(p.from_km * 1000, p.to_km * 1000)]
    return anchors, read(base / "per-pair.csv"), water, prior


def storm_daniel(web, archive):
    base = web / "daniel/evidence"
    original = archive / "data/work/daniel"
    anchors = read(base / "anchors.csv").rename(columns={"way": "route"})
    # The saved km values are northing, not distance along track.
    geometry = gpd.read_file(original / "corridor.geojson").to_crs(32634).geometry.union_all()
    lines = linemerge(geometry)
    paths = list(lines.geoms) if lines.geom_type == "MultiLineString" else [lines]
    anchors["chainage_m"] = np.nan
    for route, group in anchors.groupby("route"):
        xy = points(group.x, group.y)
        paths_distance = gpd.GeoSeries(xy).distance(paths[route])
        if paths_distance.max() > 0.1:
            raise ValueError("Original Daniel route order does not match the stored anchors")
        anchors.loc[group.index, "chainage_m"] = line_locate_point(paths[route], xy).round(3)

    water = read(original / "rtc-samples.csv")
    water = water[
        water.post.isin(["2023-09-06", "2023-09-07"]) & water.near_darkening & water.near_copernicus_flood
    ].drop_duplicates(["x", "y"])
    route_ids = list(anchors.route.unique())
    nearest, distance = [], []
    for p in points(water.x, water.y):
        best = min(route_ids, key=lambda r: paths[r].distance(p))
        nearest.append(best)
        distance.append(paths[best].distance(p))
    water = water.assign(route=nearest, distance=distance)
    water = water[water.distance.le(0.1)].copy()
    for route, group in water.groupby("route"):
        water.loc[group.index, "chainage_m"] = line_locate_point(paths[route], points(group.x, group.y)).round(3)
    water = water.rename(columns={"weight_m": "support_m"})
    prior = anchors[(anchors.x // 1000 == 605) & (anchors.y // 1000).isin([4359, 4360])]
    return anchors, read(base / "per-pair.csv"), water, prior


def render_table(headers, rows):
    return (
        "<table><thead><tr>"
        + "".join(f'<th scope="col">{escape(str(x))}</th>' for x in headers)
        + "</tr></thead><tbody>"
        + "".join("<tr>" + "".join(f"<td>{escape(str(x))}</td>" for x in row) + "</tr>" for row in rows)
        + "</tbody></table>"
    )


def compare_case(case, inputs, output):
    anchors, measurements, water, prior = inputs
    rows = standardize(measurements, anchors)
    reaches, positions, quiet = replay_case(anchors, rows, water)
    path = output / case
    path.mkdir(exist_ok=True)
    reaches.to_csv(path / "reaches.csv", index=False)
    positions.to_csv(path / "event-measurements.csv", index=False)
    quiet.to_csv(path / "quiet-pairs.csv", index=False)

    BINS = ["route", "reach_start_m"]
    earlier = prior.assign(reach_start_m=(prior.chainage_m // RULE.reach_m * RULE.reach_m).astype(int))
    earlier = earlier[BINS].drop_duplicates()
    comparison = earlier.merge(reaches, on=BINS, validate="one_to_one")
    reviews = reaches[reaches.outcome.eq("imagery_review")]
    supported = quiet[quiet.calibrated_km.gt(0)]
    km = supported.calibrated_km.sum()
    rate = 10 * supported.reviewed_reaches.sum() / km if km else np.nan
    event_rate = 10 * supported.event_reaches_on_same_coverage.sum() / km if km else np.nan
    kept = int(comparison.outcome.eq("imagery_review").sum())
    totals = {
        "event_reaches": len(reaches),
        "event_reviews": len(reviews),
        "insufficient": int(reaches.outcome.eq("insufficient_coverage").sum()),
        "old_review_bins": len(comparison),
        "old_review_bins_kept": kept,
        "replay_pairs": len(supported),
        "quiet_review_rate_per_10_km": rate,
        "matched_event_review_rate_per_10_km": event_rate,
    }
    counts = [case, len(reaches), len(reviews), totals["insufficient"], f"{kept}/{len(comparison)}",
              len(supported), f"{rate:.2f}" if np.isfinite(rate) else "—",
              f"{event_rate:.2f}" if np.isfinite(event_rate) else "—"]
    top = reviews.head(8)
    top_table = render_table(
        ["Alignment", "From km", "Families", "Flagged cells", "Latitude", "Longitude"],
        [(r.route, f"{r.reach_start_m / 1000:.2f}", r.evidence_families, r.max_flagged_cells,
          f"{r.lat:.5f}", f"{r.lon:.5f}") for r in top.itertuples()],
    ) if not top.empty else "<p>No reach met the fixed imagery-review rule.</p>"
    old = render_table(
        ["Alignment", "From km", "Replay outcome", "Evidence"],
        [(r.route, f"{r.reach_start_m / 1000:.2f}", r.outcome.replace("_", " "), r.evidence_families or "—")
         for r in comparison.itertuples()],
    )
    body = (
        f"<section><h2>{escape(case)}</h2><h3>Highest-ranked reaches</h3>{top_table}"
        f"<h3>Overlap with previously reported review areas</h3>{old}"
        f'<p><a href="{case}/reaches.csv">All reaches</a> · '
        f'<a href="{case}/event-measurements.csv">Event measurements and thresholds</a> · '
        f'<a href="{case}/quiet-pairs.csv">Quiet-pair replay</a></p></section>'
    )
    return counts, body, totals


def plot_rates(results, output):
    import matplotlib.pyplot as plt

    x = np.arange(len(results))
    fig, axis = plt.subplots(figsize=(8, 3.8))
    axis.bar(x - .19, results.quiet_review_rate_per_10_km, width=.36,
             label="Quiet pairs", color="#bd8b4c")
    axis.bar(x + .19, results.matched_event_review_rate_per_10_km, width=.36,
             label="Event pairs on matched coverage", color="#17565f")
    axis.set(
        xticks=x, xticklabels=results.case.str.replace("-", " "),
        ylabel="Review reaches per 10 km",
    )
    axis.grid(axis="y", alpha=.2)
    axis.legend()
    fig.tight_layout()
    fig.savefig(output, dpi=145)
    plt.close(fig)


def saved_cases(ml, web, archive):
    return {
        "Turkiye": lambda: turkiye(ml, web),
        "Croatia": lambda: croatia(web),
        "Thessaly": lambda: thessaly(web),
        "Storm-Daniel": lambda: storm_daniel(web, archive),
        "Ahr-Valley": lambda: ahr(web),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    ml = Path(__file__).resolve().parents[1]
    parser.add_argument("--archive", type=Path, required=True)
    parser.add_argument("--out", type=Path, default=ml / "output/unified-screen")
    args = parser.parse_args()
    web = ml.parent / "web/public"
    out = args.out
    out.mkdir(parents=True, exist_ok=True)
    cases = saved_cases(ml, web, args.archive)
    results = []
    sections = []
    for name, load in cases.items():
        stats, body, totals = compare_case(name, load(), out)
        results.append({"case": name, **totals})
        sections.append((stats, body))
        print(name, totals, flush=True)
    comparison = pd.DataFrame(results)
    comparison.to_csv(out / "comparison.csv", index=False)
    plot_rates(comparison, out / "matched-review-rates.png")
    table = render_table(
        ["Case", "Reaches", "Imagery review", "Insufficient coverage", "Prior bins kept",
         "Matched quiet replays", "Quiet reviews / 10 km", "Event reviews / 10 km on matched coverage"], [s for s, _ in sections]
    )
    (out / "index.html").write_text(f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>RailWatch | Unified replay</title>
<style>body{{margin:0;color:#172e3b;background:#f5f6f2;font:16px/1.6 system-ui}}header{{background:#143c42;color:white;padding:2rem max(5vw,calc((100vw - 1050px)/2))}}main{{max-width:1050px;margin:auto;padding:1rem 1.5rem}}section{{padding:1rem 0 2rem;border-bottom:1px solid #cfddda}}img{{max-width:100%;height:auto}}table{{border-collapse:collapse;width:100%;background:white}}td,th{{padding:.4rem .55rem;text-align:left;border-bottom:1px solid #dce4e1}}a{{color:#17565f}}h1,h2,h3{{line-height:1.2}}</style>
</head><body><header><p>RailWatch · Cross-case method check</p><h1>One screening rule across five cases</h1></header><main>
<section><h2>Replay results</h2><p>Fixed 500 m along-route bins and 100 m sample cells. Within a bin, the same evidence family must flag at least two sample cells to recommend imagery review. Signals from the same family count once per cell. Motion requires tracking agreement between saved window sizes on the same view. Phase differences must reach 1 cm as well as exceed the historical band.</p>
<p>The Tukey comparison requires eight usable controls. Floodwater proximity enters the same reach gate where the two saved water screens agree. Floodwater lacks matched historical masks in these archives and enters the event ranking only.</p>
<p>Each quiet replay holds out one historical date pair and uses the remaining pairs as its baseline. It compares the event and quiet pair against the same remaining controls, at the same usable sample positions and for the same measurement series. The two rates are imagery-review bins per 10 km of shared coverage. Some pairs share acquisitions. The rates describe the matched single-pair replays, while the main shortlist also combines evidence across dates and adds mapped water.</p>
<p>Earlier report areas are mapped onto the new fixed bins. A kept bin means some evidence still warrants imagery review. It does not reproduce the previous inspection action. Field dispatch and clearance require separately validated criteria.</p>
{table}<figure><img src="matched-review-rates.png" alt="Quiet and event review rates on matched coverage for each case"></figure><p><a href="comparison.csv">Download cross-case results</a></p></section>
{"".join(body for _,body in sections)}</main></body></html>""", encoding="utf-8")


if __name__ == "__main__":
    main()
