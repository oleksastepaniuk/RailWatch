"""Regression tests for spatial contrast and quiet workload calibration."""

import unittest

import numpy as np
import pandas as pd

from railwatch.localization import fit_quiet_threshold, localize, review_rate


class LocalizationTests(unittest.TestCase):
    def setUp(self):
        self.anchors = pd.DataFrame({
            "route": "A",
            "chainage_m": np.arange(50, 1500, 100),
            "lat": 50.0,
            "lon": 7.0,
        })

    def measure(self, flags):
        return self.anchors.assign(
            eligible=True, flag=flags, kind="direct", family="surface_change"
        )

    def test_broad_change_has_zero_local_contrast(self):
        reaches = localize(self.anchors, self.measure(True))
        self.assertTrue(reaches.contrast.eq(0).all())

    def test_center_anomaly_is_compared_with_other_reaches(self):
        flags = [False] * 5 + [True, True, True, False, False] + [False] * 5
        reaches = localize(self.anchors, self.measure(flags)).set_index("reach_start_m")
        self.assertEqual(reaches.loc[500, "contrast"], 0.6)
        self.assertEqual(reaches.loc[500, "neighbor_measured_cells"], 10)
        self.assertEqual(reaches.loc[0, "contrast"], 0.0)

    def test_missing_neighbors_are_not_treated_as_unflagged(self):
        data = self.measure(False)
        data.loc[data.chainage_m.between(500, 1000), "flag"] = True
        data.loc[~data.chainage_m.between(500, 1000), "eligible"] = False
        reaches = localize(self.anchors, data).set_index("reach_start_m")
        self.assertTrue(pd.isna(reaches.loc[500, "contrast"]))

    def test_cutoff_matches_the_quiet_budget_and_keeps_ties_consistent(self):
        quiet = pd.DataFrame({
            "case": ["A"] * 20 + ["B"] * 20,
            "contrast": [0.8, 0.5] + [0.0] * 18 + [0.7, 0.5] + [0.0] * 18,
            "covered_m": 500,
        })
        threshold = fit_quiet_threshold(quiet, budget=1)
        self.assertEqual(threshold, 0.5)
        self.assertEqual(review_rate(quiet, threshold), 1)
