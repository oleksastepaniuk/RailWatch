/**
 * Load the Petrinja 2020 screening tables as published in `public/petrinja/`
 * and shape them like the Şekeroba evidence pack, so the same charts read both.
 */

const STEP_M = 100;
/** Published chainage starts 5 m into the first 100 m cell. */
export const CHAINAGE_OFFSET_M = 5;
/** The screening rule as stated in the Croatia report. */
export const RULE = { minimumCm: 0.5, run: 3, coherenceFloor: 0.3, minimumControls: 8 };

const SERIES = [
  { metric: 'Phase (cm)', kind: 'phase', title: (track) => `Track ${track} phase` },
  { metric: 'Coherence', kind: 'coherence', title: (track) => `Track ${track} coherence` },
  { metric: 'VV brightness (dB)', kind: 'brightness', title: (track) => `Track ${track} VV` },
  { metric: 'VH brightness (dB)', kind: 'brightness', title: (track) => `Track ${track} VH` },
  { metric: 'VV tracking 480 m / 0.60', kind: 'tracking', title: (track) => `Track ${track} tracking, 480 m window` },
  { metric: 'VV tracking 320 m / 0.60', kind: 'tracking', title: (track) => `Track ${track} tracking, 320 m window` },
];

function parseCsv(text) {
  const [head, ...lines] = text.trim().split(/\r?\n/);
  const columns = head.split(',');
  return lines.map((line) => {
    const cells = line.split(',');
    return Object.fromEntries(columns.map((column, i) => [column, cells[i] ?? '']));
  });
}

const number = (cell) => (cell === '' || cell === 'nan' || cell === 'NaN' ? null : Number(cell));

export async function loadCroatiaReport(
  base = new URL(`${import.meta.env.BASE_URL}petrinja/`, document.baseURI),
) {
  async function read(file, as) {
    const response = await fetch(new URL(file, base));
    if (!response.ok) throw new Error(`RailWatch data could not load ${file} (HTTP ${response.status})`);
    return response[as]();
  }
  const [summaryText, anchorText, reachText, track] = await Promise.all([
    read('summary.csv', 'text'), read('anchors.csv', 'text'), read('candidate-reaches.csv', 'text'),
    read('screened-track.geojson', 'json'),
  ]);

  const anchors = parseCsv(anchorText).map((row, index) => ({
    index,
    chainage_m: index * STEP_M,
    latLng: [Number(row.lat), Number(row.lon)],
    mmi: number(row.mmi),
    slope: number(row.slope_deg),
  }));

  const grouped = new Map();
  for (const row of parseCsv(summaryText)) {
    const key = `${row.metric}|${row.track}`;
    if (!grouped.has(key)) grouped.set(key, { pair: row.pair, points: [] });
    const upper = number(row.upper);
    grouped.get(key).points[Number(row.anchor)] = {
      chainage_m: Number(row.anchor) * STEP_M,
      event: number(row.value),
      lower: upper === null ? null : number(row.lower),
      upper,
      controls: Number(row.controls),
      flagged: row.alert === 'True',
    };
  }

  const tracks = [...new Set([...grouped.keys()].map((key) => key.split('|')[1]))].sort((a, b) => b - a);
  const panels = new Map();
  for (const series of SERIES) {
    for (const trackId of tracks) {
      const group = grouped.get(`${series.metric}|${trackId}`);
      if (!group) continue;
      const title = series.title(trackId);
      panels.set(title, { title, metric: series.kind, track: trackId, pair: group.pair, points: group.points });
    }
  }
  const along = (title, field, extra) => ({
    title, metric: 'plain', ...extra,
    points: anchors.map((a) => ({ chainage_m: a.chainage_m, event: a[field], lower: null, upper: null, controls: 0, flagged: false })),
  });
  panels.set('Modelled shaking', along('Modelled shaking', 'mmi', { unit: 'MMI', digits: 2 }));
  panels.set('Terrain slope', along('Terrain slope', 'slope', { unit: '°', digits: 1, floor: 0 }));

  // The rule reads both radar views: beyond the local band and at least 0.5 cm.
  const drivers = tracks.map((trackId) => {
    const phase = panels.get(`Track ${trackId} phase`);
    return {
      ...phase,
      points: phase.points.map((p) => {
        const beyond = p.flagged && p.event !== null;
        return { ...p, flagged: beyond && p.event >= RULE.minimumCm, minor: beyond && p.event < RULE.minimumCm };
      }),
    };
  });

  const segments = parseCsv(reachText).map((row, i) => {
    const first = Number(row.start_anchor);
    const last = Number(row.end_anchor);
    return {
      type: 'Feature',
      properties: {
        id: String.fromCharCode(65 + i),
        start_m: first * STEP_M,
        end_m: last * STEP_M,
        length_m: Number(row.span_m),
        positions: last - first + 1,
        first,
        last,
        // Published distances from the documented bridge to each end of the reach.
        bridge_gap_m: [Number(row.km_a) * 1000, Number(row.km_b) * 1000],
      },
      geometry: { type: 'LineString', coordinates: anchors.slice(first, last + 1).map((a) => [a.latLng[1], a.latLng[0]]) },
    };
  });

  // The report places the bridge by its distance from the proposed reach.
  const [reach] = segments;
  const bridgeIndex = reach ? Math.round((reach.properties.start_m - reach.properties.bridge_gap_m[0]) / STEP_M) : null;
  const bridge = bridgeIndex === null ? null : { ...anchors[bridgeIndex], label: 'Kupa railway bridge' };

  return {
    anchors, panels, drivers, tracks, segments, bridge,
    lengthM: (anchors.length - 1) * STEP_M,
    route: track.features[0].geometry.coordinates.map(([lng, lat]) => [lat, lng]),
    base,
  };
}
