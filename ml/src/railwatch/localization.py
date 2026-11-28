"""Spatial localization and quiet-only calibration for RailWatch review leads."""

import numpy as np
import pandas as pd

from railwatch.screening import RULE, rank_reaches


KEYS = ["route", "reach_start_m"]
NEIGHBOR_RADIUS_M = 1000
MIN_BACKGROUND_CELLS = 4
QUIET_REVIEW_BUDGET = 1.0


def localize(anchors: pd.DataFrame, scored: pd.DataFrame) -> pd.DataFrame:
    """Score each family against nearby, separately covered reaches on the same route."""
    reaches = rank_reaches(anchors, scored)
    eligible = scored[scored.eligible].copy()
    tracking = eligible[eligible.kind.eq("window_tracking")]
    if not tracking.empty:
        same_view = ["route", "chainage_m", "view"]
        both_windows = tracking.groupby(same_view).series.transform("nunique").ge(2)
        eligible = eligible.drop(tracking.index[~both_windows])

    eligible["cell"] = (eligible.chainage_m // RULE.sample_m).astype(int)
    eligible["reach_start_m"] = (eligible.chainage_m // RULE.reach_m * RULE.reach_m).astype(int)
    cells = eligible.groupby(KEYS + ["family", "cell"], as_index=False).flag.max()
    counts = cells.groupby(KEYS + ["family"], as_index=False).agg(
        measured_cells=("cell", "size"), flagged_cells=("flag", "sum")
    )
    evidence = []
    for (_, family), group in counts.groupby(["route", "family"]):
        starts = group.reach_start_m.to_numpy()
        measured = group.measured_cells.to_numpy()
        flagged = group.flagged_cells.to_numpy()
        for i, row in enumerate(group.itertuples(index=False)):
            distance = np.abs(starts - row.reach_start_m)
            outside = (distance > 0) & (distance <= NEIGHBOR_RADIUS_M)
            n = int(measured[outside].sum())
            if row.measured_cells < RULE.minimum_samples or n < MIN_BACKGROUND_CELLS:
                continue
            local_rate = row.flagged_cells / row.measured_cells
            local_baseline = float(flagged[outside].sum() / n)
            # Two distinct sample cells are still required before a family votes.
            contrast = max(0.0, local_rate - local_baseline) if row.flagged_cells >= RULE.minimum_samples else 0.0
            evidence.append({
                "route": row.route,
                "reach_start_m": row.reach_start_m,
                "family": family,
                "contrast": round(contrast, 6),
                "flagged_cells": int(row.flagged_cells),
                "measured_cells": int(row.measured_cells),
                "neighbor_flagged_cells": int(flagged[outside].sum()),
                "neighbor_measured_cells": n,
            })
    columns = KEYS + ["family", "contrast", "flagged_cells", "measured_cells",
                      "neighbor_flagged_cells", "neighbor_measured_cells"]
    best = pd.DataFrame(evidence, columns=columns)
    if not best.empty:
        best = best.sort_values(["contrast", "flagged_cells", "measured_cells"], ascending=False)
        best = best.drop_duplicates(KEYS)
    return reaches.merge(best, on=KEYS, how="left", validate="one_to_one")


def review_rate(reaches: pd.DataFrame, threshold: float) -> float:
    covered_km = reaches.covered_m.sum() / 1000
    return 10 * reaches.contrast.gt(threshold).sum() / covered_km if covered_km else np.nan


def fit_quiet_threshold(quiet: pd.DataFrame, budget: float = QUIET_REVIEW_BUDGET) -> float:
    """Find the most permissive cutoff meeting an equal-case mean workload budget."""
    if quiet.empty or quiet.groupby("case").covered_m.sum().le(0).any():
        raise ValueError("Quiet calibration requires covered reaches in every training case")
    candidates = np.r_[0, np.sort(quiet.loc[quiet.contrast.gt(0), "contrast"].unique())]
    for threshold in candidates:
        rates = [review_rate(g, threshold) for _, g in quiet.groupby("case")]
        if np.mean(rates) <= budget:
            return float(threshold)
    raise AssertionError("The highest observed quiet score should reject every quiet reach")
