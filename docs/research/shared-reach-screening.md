# Shared reach-screening replay

The replay runs the same experimental ranking rule on saved measurements for
Türkiye, Croatia, Thessaly, Storm Daniel, and Ahr Valley. It produces an HTML
comparison and CSVs for the event ranking, measurement-level decisions, and
matched historical replay. The case reports retain their original selections.

## Run

From `ml`, using the local Cassini Python environment:

```sh
PYTHONPATH=src .venv/bin/python inspector/replay_shared_screen.py \
  --archive /home/krk/projects/RailWatch
```

Output goes to `ml/output/unified-screen`. The importer uses the per-pair
measurement archives in the web report folders and the corrected Şekeroba
measurement files under `ml/outputs/sekeroba_pilot`. The Daniel adapter uses
the original corridor geometry and water flags from
`data/work/daniel` in the supplied archive. Daniel chainage is projected onto
each connected alignment because the exported kilometre column is northing.

## Frozen rule

- Bin positions into 100 m cells inside fixed 500 m intervals along each
  alignment. Use the same boundaries for event and quiet observations.
- Use at least eight valid controls for a one-sided Tukey comparison. Controls
  end no later than the event pair starts and match its duration. Coherence
  flags the lower tail. The other saved absolute measures flag the upper tail.
  Missing values contribute no vote.
- Count each evidence family once per cell. Ground motion uses the saved
  native offsets, phase, or tracking. Phase needs a difference of at least
  1 cm as well as a historical exceedance. Image tracking uses the 0.60
  projected-radar run where available and requires both saved window sizes
  to exceed their bands at the same point and on the same view.
- A water cell needs at least 20 m of agreement between the saved radar
  darkening and published water-proximity flags. The existing water masks
  lack quiet-date equivalents. Water enters the event shortlist and is
  excluded from the quantitative quiet-pair comparison.
- Give a reach an imagery-review outcome when one family flags at least two
  distinct cells. Rank by the number of qualifying families, then by the
  most flagged cells in any family and by usable-control coverage. With no
  qualifying family, at least two calibrated cells give no satellite
  priority. Sparser evidence gives insufficient coverage.

These are provisional screening parameters, not engineering limits. This
replay cannot authorize field dispatch or clear track. It has no inspected
clear labels and reuses the cases that informed the method. Source products
may share imagery, and neighboring comparisons overlap.

## Reading the quiet rates

A historical replay holds out that pair from its own controls and uses the
same measurement series as the event pair. The event and quiet runs are
compared at the same usable measurement positions against the same controls. The rate is the number of imagery-review
intervals per 10 km of reaches with such coverage, summed across replays.
Some replays share acquisitions. The table is a diagnostic for each matched
single-pair screen. It does not estimate a false-alarm rate for the combined
multi-date event shortlist. A kept legacy bin indicates spatial overlap,
including cases where a different measurement family supplies the new flag.

## Quiet-calibrated spatial contrast

Run the localized comparison from `ml` with:

```sh
PYTHONPATH=src .venv/bin/python inspector/replay_localized_screen.py \
  --archive /home/krk/projects/RailWatch
```

The output is `ml/output/localized-screen`. Each fold fits a cutoff using only
the matched quiet observations from the other four cases. The chosen cutoff
is the smallest observed cutoff that achieves an equal-case training mean
of at most one flagged reach per 10 km. A reach must strictly exceed it.
This budget is a provisional workload choice.

For each evidence family and acquisition pair, subtract the flagged fraction
among usable nearby cells from the flagged fraction in the target reach.
The neighborhood contains other reaches on the same alignment whose starts
are within 1 km of the target start. The target needs two measured cells, a
positive vote needs two flagged cells, and the neighborhood needs four
measured cells. A missing neighborhood leaves the score unavailable.
Multiple measurements from the same family count once per cell. The event
shortlist takes the strongest localized score across its acquisition pairs.

The matched quiet comparisons use exactly the same eligible measurement
positions and series as the corresponding event pair. Earlier and localized
quiet rates are recomputed on the same reach set with enough neighborhood
coverage. These single-pair rates do not calibrate the multi-date maximum
used by the overall event shortlist. Water-only evidence is recorded
separately because the archived flood masks lack quiet controls.

The calibration withholds each case from threshold fitting. All five cases
had been examined before proposing spatial contrast. The prior-review
comparison is descriptive and is not an independent damage benchmark.
