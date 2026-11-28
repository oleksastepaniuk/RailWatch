"""Compare localized and original reach screening with each case held out."""

import argparse
from html import escape
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

from railwatch.localization import KEYS, QUIET_REVIEW_BUDGET, fit_quiet_threshold, localize, review_rate
from railwatch.screening import (
    RULE, _consistent_tracking, matched_replay_inputs, rank_reaches, score_positions,
    validate_measurements,
)
from replay_shared_screen import render_table, saved_cases, standardize


def score_case(name, inputs):
    anchors, measurements, water, prior = inputs
    rows = standardize(measurements, anchors)
    validate_measurements(rows)
    raw_event = rows[rows.role.eq("event")]
    controls = rows[rows.role.eq("control")]
    event = _consistent_tracking(score_positions(raw_event, controls))
    base = rank_reaches(anchors, event, water)
    selected_before = base.outcome.eq("imagery_review")
    episode = pd.concat([
        localize(anchors, bundle).assign(event_pair=pair)
        for pair, bundle in event.groupby("pair")
    ], ignore_index=True)
    cohort = episode[episode.contrast.notna()].sort_values("contrast", ascending=False)
    top = cohort.drop_duplicates(KEYS)[KEYS + [
        "contrast", "family", "flagged_cells", "measured_cells", "neighbor_flagged_cells",
        "neighbor_measured_cells", "event_pair",
    ]]
    event = base.merge(top, on=KEYS, how="left", validate="one_to_one")
    event["water_lead"] = event.evidence_families.str.contains("water_proximity")
    event["original_review_rule"] = selected_before.to_numpy()

    replay_rows = []
    for event_pair, quiet_pair, _, quiet, observed in matched_replay_inputs(raw_event, controls):
        q = localize(anchors, quiet)
        e = localize(anchors, observed)
        merged = q.merge(e, on=KEYS, suffixes=("_quiet", "_event"), validate="one_to_one")
        use = merged.contrast_quiet.notna() & merged.contrast_event.notna()
        matched = merged.loc[use, KEYS + [
            "reach_end_m_quiet", "contrast_quiet", "contrast_event", "outcome_quiet", "outcome_event"
        ]].copy()
        matched["covered_m"] = matched.reach_end_m_quiet - matched.reach_start_m
        matched["event_pair"] = event_pair
        matched["quiet_pair"] = quiet_pair
        replay_rows.append(matched)
    replay = pd.concat(replay_rows, ignore_index=True).assign(case=name)
    legacy = prior.assign(reach_start_m=(prior.chainage_m // RULE.reach_m * RULE.reach_m).astype(int))
    return event, replay, legacy[KEYS].drop_duplicates()


def baseline_rate(rows, column):
    return 10000 * rows[column].eq("imagery_review").sum() / rows.covered_m.sum()


def evaluation(name, event, matched, legacy, training):
    assert name not in training.case.unique()
    threshold = fit_quiet_threshold(training)
    result = event.copy()
    result["outcome"] = np.select(
        [result.contrast.isna(), result.contrast.gt(threshold)],
        ["insufficient_local_context", "localized_imagery_review"],
        default="below_localized_cutoff",
    )
    result["fold_cutoff"] = threshold
    result = result.sort_values(
        ["contrast", "max_flagged_cells", "route", "reach_start_m"],
        ascending=[False, False, True, True],
    )
    result = result.merge(legacy.assign(previous_report_area=True), on=KEYS, how="left", validate="one_to_one")
    result["previous_report_area"] = result.previous_report_area.eq(True)
    shortlisted = result.outcome.eq("localized_imagery_review")
    prior = result[result.previous_report_area]
    q = matched.assign(contrast=matched.contrast_quiet)
    e = matched.assign(contrast=matched.contrast_event)
    totals = {
        "case": name,
        "calibration_cases": ", ".join(sorted(training.case.unique())),
        "contrast_cutoff": threshold,
        "total_reaches": len(result),
        "first_rule_reviews": int(result.original_review_rule.sum()),
        "localized_reviews": int(shortlisted.sum()),
        "insufficient_local_context": int(result.contrast.isna().sum()),
        "prior_review_bins": len(prior),
        "prior_bins_kept": int(prior.outcome.eq("localized_imagery_review").sum()),
        "water_leads_outside_localized_list": int((result.water_lead & ~shortlisted).sum()),
        "matched_quiet_replays": int(len(q[["event_pair", "quiet_pair"]].drop_duplicates())),
        "matched_coverage_km": q.covered_m.sum() / 1000,
        "old_quiet_per_10_km": baseline_rate(q, "outcome_quiet"),
        "localized_quiet_per_10_km": review_rate(q, threshold),
        "old_event_per_10_km": baseline_rate(e, "outcome_event"),
        "localized_event_per_10_km": review_rate(e, threshold),
    }
    train = training.groupby("case").apply(lambda g: review_rate(g, threshold), include_groups=False)
    totals["training_mean_quiet_per_10_km"] = train.mean()
    result["lat"] = result.lat.round(6)
    result["lon"] = result.lon.round(6)
    return result, totals


def rate_plot(stats, out):
    x = np.arange(len(stats))
    fig, ax = plt.subplots(figsize=(9, 4))
    ax.bar(x - .18, stats.old_quiet_per_10_km, .36, label="First rule", color="#bd8b4c")
    ax.bar(x + .18, stats.localized_quiet_per_10_km, .36, label="With localization", color="#17565f")
    ax.axhline(QUIET_REVIEW_BUDGET, color="#81394a", ls="--", lw=1, label="Training target")
    ax.set(xticks=x, xticklabels=stats.case.str.replace("-", " "), ylabel="Held-out quiet flags per 10 km")
    ax.grid(axis="y", alpha=.25)
    ax.legend()
    fig.tight_layout()
    fig.savefig(out / "held-out-quiet-rates.png", dpi=150)
    plt.close(fig)


def rows_for_report(stats):
    for r in stats.itertuples():
        yield [r.case, f"{r.first_rule_reviews}/{r.total_reaches}",
               f"{r.localized_reviews}/{r.total_reaches}", r.insufficient_local_context,
               f"{r.prior_bins_kept}/{r.prior_review_bins}",
               f"{r.old_quiet_per_10_km:.2f} → {r.localized_quiet_per_10_km:.2f}",
               f"{r.old_event_per_10_km:.2f} → {r.localized_event_per_10_km:.2f}"]


def case_section(totals, result):
    name = totals["case"]
    selected = result[result.outcome.eq("localized_imagery_review")]
    columns = ["Route", "Start km", "Evidence", "Local flags/cells", "Nearby flags/cells",
               "Contrast", "Previously reviewed"]
    leaders = render_table(columns, [
        [r.route, f"{r.reach_start_m / 1000:.2f}", r.family, f"{r.flagged_cells:.0f}/{r.measured_cells:.0f}",
         f"{r.neighbor_flagged_cells:.0f}/{r.neighbor_measured_cells:.0f}", f"{r.contrast:.3f}",
         "Yes" if r.previous_report_area else "—"]
        for r in selected.head(10).itertuples()
    ]) if len(selected) else "<p>No reach passed the localized cutoff.</p>"
    prior = result[result.previous_report_area]
    earlier = render_table(["Route", "Start km", "Contrast", "Outcome", "Water lead"], [
        [r.route, f"{r.reach_start_m / 1000:.2f}", f"{r.contrast:.3f}" if pd.notna(r.contrast) else "—",
         r.outcome.replace("_", " "), "Yes" if r.water_lead else "—"]
        for r in prior.itertuples()
    ])
    return f"""<section><h2>{escape(name.replace('-', ' '))}</h2>
<p>Cutoff &gt; {totals['contrast_cutoff']:.6f}. Fitted using quiet pairs from {escape(totals['calibration_cases'])}.
Surviving water leads outside the calibrated shortlist: {totals['water_leads_outside_localized_list']}.</p>
<h3>Highest-priority imagery reviews</h3>{leaders}<h3>Previously reported areas</h3>{earlier}
<p><a href="{name}/event-reaches.csv">All reaches</a> · <a href="{name}/matched-replays.csv">Held-out quiet and event measurements by reach</a></p></section>"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    ml = Path(__file__).resolve().parents[1]
    parser.add_argument("--archive", type=Path, required=True)
    parser.add_argument("--out", type=Path, default=ml / "output/localized-screen")
    args = parser.parse_args()
    out = args.out
    out.mkdir(parents=True, exist_ok=True)
    cases = {}
    for name, load in saved_cases(ml, ml.parent / "web/public", args.archive).items():
        cases[name] = score_case(name, load())
        print(f"{name}: prepared event and {len(cases[name][1])} matched reach observations", flush=True)

    stats, sections = [], []
    for name, (event, replay, prior) in cases.items():
        training = pd.concat([
            q.assign(contrast=q.contrast_quiet)
            for other, (_, q, _) in cases.items() if other != name
        ], ignore_index=True)
        result, totals = evaluation(name, event, replay, prior, training)
        target = out / name
        target.mkdir(exist_ok=True)
        result.to_csv(target / "event-reaches.csv", index=False)
        replay.assign(fold_cutoff=totals["contrast_cutoff"]).to_csv(
            target / "matched-replays.csv", index=False
        )
        stats.append(totals)
        sections.append(case_section(totals, result))
        print(name, totals, flush=True)
    stats = pd.DataFrame(stats)
    stats.to_csv(out / "comparison.csv", index=False)
    rate_plot(stats, out)
    overview = render_table(
        ["Case", "First rule", "Localized rule", "Insufficient local context", "Prior bins kept",
         "Quiet flags per 10 km", "Matched event flags per 10 km"],
        rows_for_report(stats),
    )
    (out / "index.html").write_text(f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>RailWatch | Localized review replay</title>
<style>body{{margin:0;background:#f5f6f2;color:#172e3b;font:16px/1.6 system-ui}}header{{background:#143c42;color:white;padding:2rem max(5vw,calc((100vw - 1050px)/2))}}main{{max-width:1050px;margin:auto;padding:1rem 1.5rem}}section{{padding:1rem 0 2rem;border-bottom:1px solid #cfddda;overflow:auto}}table{{border-collapse:collapse;width:100%;background:white}}td,th{{padding:.4rem .55rem;text-align:left;border-bottom:1px solid #dce4e1}}img{{max-width:100%;height:auto}}a{{color:#17565f}}h1,h2,h3{{line-height:1.2}}</style></head>
<body><header><p>RailWatch · Held-out calibration</p><h1>Localized change along the railway</h1></header><main>
<section><h2>Results on held-out cases</h2><p>For each evidence family and date pair, compare the share of flagged cells in a 500 m reach with the share in neighboring reaches up to 1 km away on the same alignment. A family needs at least two flagged 100 m cells in the target reach and four usable cells in its neighborhood. Widespread change with a similar flag rate in the neighborhood scores near zero.</p>
<p>Fit each cutoff on the other four cases' quiet replays. Choose the most permissive cutoff that meets the provisional mean workload target of one review reach per 10 km. The held-out event and its quiet pairs do not choose the cutoff. Previous recommendations do not enter calibration.</p>
<p>The matched rate comparison uses identical available positions on the two date pairs. The overall event shortlist takes the strongest localized result across its measurement bundles. It has no fully matched multi-date quiet equivalent. Water-only flags remain visible as exposure context because the saved flood masks lack matched quiet observations.</p>
<p>The five cases previously informed the project. This is a retrospective held-out calibration test. Inspected-clear track and independently geolocated damage limits were unavailable, so the test measures workload and prior-area overlap.</p>
{overview}<figure><img src="held-out-quiet-rates.png" alt="Comparison of held-out quiet flags per ten kilometres under the original and localized rules"></figure>
<p><a href="comparison.csv">Download comparison</a></p></section>{"".join(sections)}</main></body></html>""", encoding="utf-8")


if __name__ == "__main__":
    main()
