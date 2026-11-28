"""Shared experimental ranking of railway reaches from measured evidence."""

from dataclasses import dataclass

import numpy as np
import pandas as pd


@dataclass(frozen=True)
class ScreeningRule:
    """Fixed defaults for the cross-case replay."""

    reach_m: int = 500
    sample_m: int = 100
    minimum_controls: int = 8
    minimum_samples: int = 2
    iqr_multiplier: float = 1.5
    phase_floor_cm: float = 1.0
    water_support_m: float = 20.0


RULE = ScreeningRule()
IDENTITY = ["route", "chainage_m", "series"]


def validate_measurements(rows: pd.DataFrame) -> None:
    required = set(IDENTITY + ["family", "kind", "pair", "role", "value", "tail", "view"])
    absent = required.difference(rows.columns)
    if absent:
        raise ValueError(f"Missing measurement columns: {sorted(absent)}")
    if rows[IDENTITY + ["pair", "role"]].isna().any().any():
        raise ValueError("Missing measurement identity")
    if rows.duplicated(IDENTITY + ["pair", "role"]).any():
        raise ValueError("Duplicate position, measurement series and acquisition pair")
    if not set(rows["role"]).issubset({"event", "control"}):
        raise ValueError("Only event and matched historical controls enter the ranker")
    if not set(rows["tail"]).issubset({"high", "low"}):
        raise ValueError("Unexpected anomaly direction")
    if not np.isfinite(rows.chainage_m).all() or rows.chainage_m.lt(0).any():
        raise ValueError("Chainage must be finite and nonnegative")
    if rows.groupby(IDENTITY)[["family", "kind", "tail", "view"]].nunique().gt(1).any().any():
        raise ValueError("An evidence series changes its interpretation between pairs")
    event_pairs = rows[rows.role.eq("event")].groupby("series").pair.nunique()
    if event_pairs.gt(1).any():
        raise ValueError("Select exactly one event pair per measurement series")


def score_positions(
    samples: pd.DataFrame, history: pd.DataFrame, rule: ScreeningRule = RULE
) -> pd.DataFrame:
    """Score candidates against earlier, duration-matched observations."""
    history = history[np.isfinite(history.value)]
    grouped = history.groupby(IDENTITY).value
    stats = grouped.agg(controls="size", q1=lambda x: x.quantile(.25), q3=lambda x: x.quantile(.75))
    spread = rule.iqr_multiplier * (stats.q3 - stats.q1)
    stats["lower"] = stats.q1 - spread
    stats["upper"] = stats.q3 + spread

    scored = samples.join(stats, on=IDENTITY).copy()
    scored["controls"] = scored.controls.fillna(0).astype(int)
    scored["eligible"] = np.isfinite(scored.value) & scored.controls.ge(rule.minimum_controls)
    scored["flag"] = scored.eligible & np.where(
        scored["tail"].eq("low"), scored.value.lt(scored.lower), scored.value.gt(scored.upper)
    )
    scored.loc[scored.kind.eq("phase_cm") & scored.value.lt(rule.phase_floor_cm), "flag"] = False
    return scored


def _consistent_tracking(scored: pd.DataFrame) -> pd.DataFrame:
    """Require both saved window sizes on the same view before tracking votes."""
    tracker = scored[scored.kind.eq("window_tracking")]
    if tracker.empty:
        return scored
    grouping = ["route", "chainage_m", "view"]
    consensus = tracker.groupby(grouping).flag.transform("sum").ge(2)
    result = scored.copy()
    result.loc[tracker.index, "flag"] = tracker.flag & consensus
    return result


def rank_reaches(
    anchors: pd.DataFrame,
    scored: pd.DataFrame,
    water: pd.DataFrame | None = None,
    rule: ScreeningRule = RULE,
) -> pd.DataFrame:
    """Summarize correlated observations once per family and 100 m sample cell."""
    if anchors.empty:
        raise ValueError("At least one corridor position is required")
    keys = ["route", "reach_start_m"]

    def assign(frame):
        return frame.assign(
            reach_start_m=(frame.chainage_m // rule.reach_m * rule.reach_m).astype(int),
            sample_block=(frame.chainage_m // rule.sample_m).astype(int),
        )

    locations = assign(anchors)
    reaches = locations.groupby(keys).agg(
        sample_cells=("sample_block", "nunique"), lon=("lon", "mean"), lat=("lat", "mean")
    )
    checked = assign(scored)
    coverage = checked[checked.eligible].groupby(keys).sample_block.nunique()
    reaches["calibrated_cells"] = coverage.reindex(reaches.index, fill_value=0)

    votes = checked[checked.flag][keys + ["family", "sample_block"]]
    if water is not None and not water.empty:
        water = assign(water)
        supported = water.groupby(keys + ["sample_block"], as_index=False).support_m.sum()
        wet_votes = supported[supported.support_m.ge(rule.water_support_m)].assign(
            family="water_proximity"
        )
        votes = pd.concat([votes, wet_votes[votes.columns]], ignore_index=True)
    voting = votes.groupby(keys + ["family"]).sample_block.nunique()
    voting = voting[voting.ge(rule.minimum_samples)]
    reaches["evidence_families"] = (
        voting.reset_index().groupby(keys).family.agg(", ".join).reindex(reaches.index, fill_value="")
    )
    reaches["family_count"] = voting.groupby(level=[0, 1]).size().reindex(reaches.index, fill_value=0)
    reaches["max_flagged_cells"] = voting.groupby(level=[0, 1]).max().reindex(
        reaches.index, fill_value=0
    )
    reaches["outcome"] = np.select(
        [reaches.family_count.gt(0), reaches.calibrated_cells.ge(rule.minimum_samples)],
        ["imagery_review", "no_satellite_priority"],
        default="insufficient_coverage",
    )
    reaches = reaches.reset_index()
    reaches["reach_end_m"] = reaches.reach_start_m + rule.reach_m
    # The final interval on each alignment can be shorter than 500 m.
    last = anchors.groupby("route").chainage_m.max() + rule.sample_m / 2
    reaches["reach_end_m"] = np.minimum(reaches.reach_end_m, reaches.route.map(last))
    return reaches.sort_values(
        ["family_count", "max_flagged_cells", "calibrated_cells", "route", "reach_start_m"],
        ascending=[False, False, False, True, True],
    )


def matched_replay_inputs(event, history, rule=RULE):
    """Yield holdout and event scores aligned on their usable series and positions."""
    for event_pair, event_bundle in event.groupby("pair"):
        # A quiet pair must offer the same measurement series as the event pair.
        series = set(event_bundle.series)
        baseline = history[history.series.isin(series)]
        for pair, sample in baseline.groupby("pair"):
            if set(sample.series) != series:
                continue
            reference = baseline[baseline.pair.ne(pair)]
            held_out = score_positions(sample, reference, rule)
            event_scored = score_positions(event_bundle, reference, rule)
            common = held_out.loc[held_out.eligible, IDENTITY].merge(
                event_scored.loc[event_scored.eligible, IDENTITY], on=IDENTITY, validate="one_to_one"
            )
            quiet_scored = _consistent_tracking(held_out.merge(common, on=IDENTITY))
            event_scored = _consistent_tracking(event_scored.merge(common, on=IDENTITY))
            yield event_pair, pair, len(series), quiet_scored, event_scored


def replay_case(
    anchors: pd.DataFrame,
    measurements: pd.DataFrame,
    water: pd.DataFrame | None = None,
    rule: ScreeningRule = RULE,
) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """Rank the event and replay each shared historical acquisition pair out of sample."""
    validate_measurements(measurements)
    history = measurements[measurements.role.eq("control")]
    event = measurements[measurements.role.eq("event")]
    scores = _consistent_tracking(score_positions(event, history, rule))
    reaches = rank_reaches(anchors, scores, water, rule)
    quiet = []
    keys = ["route", "reach_start_m"]
    for event_pair, pair, series_count, quiet_scored, event_scored in matched_replay_inputs(
        event, history, rule
    ):
        replay = rank_reaches(anchors, quiet_scored, rule=rule)
        event_reaches = rank_reaches(anchors, event_scored, rule=rule)
        aligned = replay.merge(event_reaches, on=keys, suffixes=("_quiet", "_event"))
        shared = aligned[
            aligned.calibrated_cells_quiet.ge(rule.minimum_samples)
            & aligned.calibrated_cells_event.ge(rule.minimum_samples)
        ]
        covered_km = (shared.reach_end_m_quiet - shared.reach_start_m).sum() / 1000
        quiet.append(
            dict(
                event_pair=event_pair,
                quiet_pair=pair,
                observed_series=series_count,
                calibrated_km=round(covered_km, 5),
                reviewed_reaches=int(shared.outcome_quiet.eq("imagery_review").sum()),
                event_reaches_on_same_coverage=int(shared.outcome_event.eq("imagery_review").sum()),
            )
        )
    return reaches, scores, pd.DataFrame(quiet, columns=[
        "event_pair", "quiet_pair", "observed_series", "calibrated_km",
        "reviewed_reaches", "event_reaches_on_same_coverage",
    ])
