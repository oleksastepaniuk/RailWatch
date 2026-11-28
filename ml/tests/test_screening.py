"""Regression checks for the shared railway screening rule."""

import unittest

import pandas as pd

from railwatch.screening import RULE, rank_reaches, replay_case, score_positions


class ScreeningTests(unittest.TestCase):
    def setUp(self):
        self.anchors = pd.DataFrame({
            "route": ["A", "A"],
            "chainage_m": [50, 150],
            "lon": [7.0, 7.0],
            "lat": [50.0, 50.001],
        })

    def series(self, name, event, quiet, **attrs):
        rows = []
        for pair, value in [("event", event), *[(f"quiet{i}", v) for i, v in enumerate(quiet)]]:
            for location in self.anchors.itertuples(index=False):
                rows.append({
                    "route": location.route, "chainage_m": location.chainage_m,
                    "series": name, "family": "surface_change", "kind": "direct",
                    "pair": pair, "role": "event" if pair == "event" else "control",
                    "tail": "high", "value": value, "view": "Track 1", **attrs,
                })
        return pd.DataFrame(rows)

    def test_quiet_pair_is_excluded_from_its_own_fence(self):
        data = self.series("VV", event=3, quiet=[0] * 6 + [1, 1, 3])
        event, _, quiet = replay_case(self.anchors, data)
        self.assertEqual(event.iloc[0].outcome, "imagery_review")
        # The 1-value pair shares its baseline with a 3-value outlier.
        # Its exclusion reduces the upper fence from 2.5 to 0.625.
        result = quiet.set_index("quiet_pair")
        self.assertEqual(result.loc["quiet6", "reviewed_reaches"], 1)
        self.assertEqual(result.loc["quiet0", "reviewed_reaches"], 0)

    def test_replay_keeps_only_pairs_with_the_event_bundle(self):
        vv = self.series("VV", event=5, quiet=[0] * 10)
        vh = self.series("VH", event=5, quiet=[0] * 9)
        _, _, quiet = replay_case(self.anchors, pd.concat([vv, vh], ignore_index=True))
        self.assertNotIn("quiet9", quiet.quiet_pair.tolist())
        self.assertTrue(quiet.observed_series.eq(2).all())

    def test_two_polarizations_at_one_position_do_not_form_a_reach(self):
        data = pd.concat([
            self.series("VV", event=4, quiet=[0] * 9),
            self.series("VH", event=4, quiet=[0] * 9),
        ], ignore_index=True)
        data.loc[data.role.eq("event") & data.chainage_m.eq(150), "value"] = 0
        reaches, _, _ = replay_case(self.anchors, data)
        self.assertEqual(reaches.iloc[0].outcome, "no_satellite_priority")

    def test_tracking_needs_both_windows_and_phase_needs_cm_floor(self):
        small = self.series("320", event=5, quiet=[0] * 9,
                            family="ground_motion", kind="window_tracking")
        large = self.series("480", event=0, quiet=[0] * 9,
                            family="ground_motion", kind="window_tracking")
        phase = self.series("phase", event=.8, quiet=[0] * 9,
                            family="ground_motion", kind="phase_cm")
        data = pd.concat([small, large, phase], ignore_index=True)
        reaches, _, _ = replay_case(self.anchors, data)
        self.assertEqual(reaches.iloc[0].outcome, "no_satellite_priority")

    def test_water_uses_the_same_two_cells_and_stays_out_of_quiet_replay(self):
        data = self.series("VV", event=0, quiet=[0] * 9)
        water = self.anchors.assign(support_m=RULE.water_support_m)
        event, _, quiet = replay_case(self.anchors, data, water)
        self.assertEqual(event.iloc[0].evidence_families, "water_proximity")
        self.assertEqual(event.iloc[0].outcome, "imagery_review")
        self.assertTrue(quiet.reviewed_reaches.eq(0).all())
        self.assertTrue(quiet.event_reaches_on_same_coverage.eq(0).all())

    def test_too_few_controls_stays_insufficient(self):
        data = self.series("VV", event=5, quiet=[0] * 7)
        scores = score_positions(data[data.role.eq("event")], data[data.role.eq("control")])
        reaches = rank_reaches(self.anchors, scores)
        self.assertEqual(reaches.iloc[0].outcome, "insufficient_coverage")
