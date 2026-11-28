/**
 * "What the satellites measured" for the Greece and Germany examples, drawn
 * with the same interactive charts as Türkiye and Croatia: the event pair as
 * a line, the band of earlier pairs as an area, unusual positions as dots,
 * and the listed stretches shaded. Every chart shares one cursor.
 */
import { createStore } from './charts.js';
import { evidenceTabs } from './inspector.js';
import { loadCaseView } from './viewer.js';

const STEP_M = 100;

function parseCsv(text) {
  const [head, ...lines] = text.trim().split(/\r?\n/);
  const columns = head.split(',');
  return lines.map((line) => {
    const cells = line.split(',');
    return Object.fromEntries(columns.map((column, i) => [column, cells[i] ?? '']));
  });
}

const number = (cell) => (cell === undefined || cell === '' || /^nan$/i.test(cell) ? null : Number(cell));

function metricKind(metric) {
  if (/^phase|ground movement/i.test(metric)) return { metric: 'phase' };
  if (/^coherence/i.test(metric)) return { metric: 'coherence' };
  if (/brightness/i.test(metric)) return { metric: 'brightness' };
  if (/nir change/i.test(metric)) return { metric: 'plain', unit: '%', digits: 1 };
  if (/optical tracking/i.test(metric)) return { metric: 'optical' };
  if (/tracking/i.test(metric)) return { metric: 'tracking' };
  return { metric: 'plain' };
}

/** A panel is worth drawing when it has at least one non-zero measurement. */
const informative = (panel) => panel.points.some((p) => p && p.event !== null && Math.abs(p.event) > 1e-9);

function fillGaps(points, count) {
  const out = [];
  for (let i = 0; i < count; i += 1) {
    out.push(points[i] ?? { chainage_m: i * STEP_M, event: null, lower: null, upper: null, controls: 0, flagged: false });
  }
  return out;
}

const ROLE = { event: 'event pair', recession: 'after the water', 'pre-to-recession': '24 days across' };
const SHORT = {
  'Phase difference (cm)': 'ground movement', 'Phase difference (cm) · 24 day': 'ground movement',
  Coherence: 'signal quality', 'Coherence · 24 day': 'signal quality',
  'VV brightness (dB)': 'VV brightness', 'VH brightness (dB)': 'VH brightness',
  'Optical NIR change (%)': 'Sentinel-2 near-infrared change', 'Optical tracking 480 m': 'Sentinel-2 tracking, 480 m window',
  'VV tracking 480 m / 0.60': 'tracking, 480 m window',
};

/** Flood examples publish one long table: metric, radar track, pair and role for every anchor. */
async function floodPanels(base, anchorsFile) {
  const [summary, anchorsText] = await Promise.all([
    fetch(new URL('summary.csv', base)).then((r) => r.text()),
    fetch(new URL(anchorsFile, base)).then((r) => r.text()),
  ]);
  const anchors = parseCsv(anchorsText).map((row, i) => ({ index: i, latLng: [Number(row.lat), Number(row.lon)] }));
  const groups = new Map();
  for (const row of parseCsv(summary)) {
    if (!(row.metric in SHORT)) continue;
    const key = `${row.metric}|${row.track}|${row.role}`;
    if (!groups.has(key)) groups.set(key, { metric: row.metric, track: row.track, role: row.role, pair: row.pair, points: [] });
    const upper = number(row.upper);
    groups.get(key).points[Number(row.anchor)] = {
      chainage_m: Number(row.anchor) * STEP_M, event: number(row.value),
      lower: upper === null ? null : number(row.lower), upper, controls: Number(row.controls) || 0, flagged: row.flag === 'True',
    };
  }
  const panels = new Map();
  for (const g of groups.values()) {
    const source = g.track === 'S2' ? '' : `Track ${g.track} `;
    const title = `${source}${SHORT[g.metric]}, ${ROLE[g.role] ?? g.role}`.replace(/^./, (c) => c.toUpperCase());
    const panel = { title, ...metricKind(g.metric), track: g.track, role: g.role, pair: g.pair, points: fillGaps(g.points, anchors.length) };
    if (informative(panel)) panels.set(title, panel);
  }
  return { panels, anchors };
}

/** The Thessaly earthquake publishes phase and coherence in one table and radar products in another. */
async function thessalyPanels(base) {
  const [summary, radar] = await Promise.all([
    fetch(new URL('summary.csv', base)).then((r) => r.text()),
    fetch(new URL('radar-summary.csv', base)).then((r) => r.text()),
  ]);
  const rows = parseCsv(summary);
  const anchors = rows.map((row, i) => ({ index: i, latLng: [Number(row.lat), Number(row.lon)] }));
  const series = (title, field, extra, flaggedFn) => ({
    title, ...extra,
    points: rows.map((row, i) => {
      const event = number(row[field]);
      const lower = number(row[`${field}_lower`]);
      const upper = number(row[`${field}_upper`]);
      return { chainage_m: i * STEP_M, event, lower, upper, controls: number(row[`${field}_controls`]) ?? 0, flagged: event !== null && upper !== null && flaggedFn(event, lower, upper) };
    }),
  });
  const panels = new Map();
  panels.set('Track 102 ground movement, event pair', series('Track 102 ground movement, event pair', 'los_difference_cm', { metric: 'phase' }, (v, lo, hi) => v > hi));
  panels.set('Track 102 signal quality, event pair', series('Track 102 signal quality, event pair', 'coherence', { metric: 'coherence' }, (v, lo) => v < lo));
  const byMetric = new Map();
  for (const row of parseCsv(radar)) {
    if (!byMetric.has(row.metric)) byMetric.set(row.metric, []);
    const upper = number(row.upper);
    byMetric.get(row.metric)[Number(row.anchor)] = {
      chainage_m: Number(row.anchor) * STEP_M, event: number(row.value),
      lower: upper === null ? null : number(row.lower), upper, controls: Number(row.controls) || 0, flagged: row.above_band === 'True',
    };
  }
  const NAMES = {
    'VV brightness': 'Track 102 VV brightness, event pair', 'VH brightness': 'Track 102 VH brightness, event pair',
    'VV tracking 480 m / 0.60': 'Track 102 tracking, 480 m window, cutoff 0.60', 'VV tracking 480 m / 0.70': 'Track 102 tracking, 480 m window, cutoff 0.70',
    'VV tracking 320 m / 0.60': 'Track 102 tracking, 320 m window, cutoff 0.60', 'VV tracking 320 m / 0.70': 'Track 102 tracking, 320 m window, cutoff 0.70',
  };
  for (const [metric, points] of byMetric) {
    const title = NAMES[metric];
    if (!title) continue;
    const panel = { title, ...metricKind(metric), points: fillGaps(points, anchors.length) };
    if (informative(panel)) panels.set(title, panel);
  }
  return { panels, anchors };
}

/** Distance in metres from a point to a polyline, on a local flat projection. */
function distanceToLine([lat, lng], line) {
  const k = Math.cos((lat * Math.PI) / 180) * 111320;
  let best = Infinity;
  for (let i = 1; i < line.length; i += 1) {
    const [aLat, aLng] = line[i - 1];
    const [bLat, bLng] = line[i];
    const ax = (aLng - lng) * k, ay = (aLat - lat) * 110540, bx = (bLng - lng) * k, by = (bLat - lat) * 110540;
    const dx = bx - ax, dy = by - ay;
    const t = dx || dy ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy))) : 0;
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

/** Shade each listed stretch over the anchors that lie on it. */
function segmentsFor(view, anchors) {
  const { stretches } = view.select(view.rule.value);
  const segments = [];
  for (const stretch of stretches) {
    if (!stretch.latLngs || stretch.latLngs.length < 2) continue;
    const near = anchors.filter((a) => distanceToLine(a.latLng, stretch.latLngs) < 60).map((a) => a.index).sort((a, b) => a - b);
    if (!near.length) continue;
    // Parallel tracks near stations also pass close by, so keep the longest run of consecutive positions.
    let best = [near[0], near[0]];
    let run = [near[0], near[0]];
    for (const index of near.slice(1)) {
      run = index === run[1] + 1 ? [run[0], index] : [index, index];
      if (run[1] - run[0] > best[1] - best[0]) best = run;
    }
    const [first, last] = best;
    segments.push({ properties: { id: stretch.letter, start_m: first * STEP_M - STEP_M / 2, end_m: last * STEP_M + STEP_M / 2 } });
  }
  return segments;
}

const CASES = {
  thessaly: {
    load: (base) => thessalyPanels(base),
    view: { route: 'screened-rail.geojson' },
    tabs: [
      { id: 'phase', label: 'Ground movement', heading: 'Sentinel-1 ground movement', dates: 'Track 102 · 25 February–3 March 2021 · ten earlier pairs for the band', text: 'The difference in ground movement along the radar line of sight between two points 500 m apart. The largest was below a millimetre, inside the normal range.', panels: ['Track 102 ground movement, event pair'] },
      { id: 'coherence', label: 'Signal quality', heading: 'Sentinel-1 coherence', dates: 'Same pair', text: 'How steady the radar signal stayed between the two passes. A drop lowers confidence in the reading there and says nothing about damage by itself.', panels: ['Track 102 signal quality, event pair'] },
      { id: 'brightness', label: 'Brightness', heading: 'Sentinel-1 radar brightness change', dates: 'Same dates · ten earlier pairs', text: 'How much the radar picture of the ground changed around the railway. It also responds to moisture and vegetation.', panels: ['Track 102 VV brightness, event pair', 'Track 102 VH brightness, event pair'] },
      { id: 'tracking', label: 'Tracking', heading: 'Sentinel-1 radar image tracking', dates: 'Same dates · two windows, two matching cutoffs', text: 'Tracking follows how patches of the picture moved. A result that changes with the setting earns a closer look, not an alarm.', panels: ['Track 102 tracking, 480 m window, cutoff 0.60', 'Track 102 tracking, 480 m window, cutoff 0.70', 'Track 102 tracking, 320 m window, cutoff 0.60', 'Track 102 tracking, 320 m window, cutoff 0.70'] },
    ],
  },
  daniel: {
    load: (base) => floodPanels(new URL('evidence/', base), 'anchors.csv'),
    view: { anchors: 'evidence/anchors.csv' },
    tabs: [
      { id: 'phase', label: 'Ground movement', heading: 'Sentinel-1 ground movement', dates: 'Track 102 · storm pair 26 August–7 September 2023 · pair after the water 7–19 September', text: 'The difference in ground movement between two points 500 m apart. Under water the radar loses the ground, so this line has many gaps.', match: /ground movement/ },
      { id: 'coherence', label: 'Signal quality', heading: 'Sentinel-1 coherence', dates: 'Same pairs', text: 'How steady the radar signal stayed. Flood water and wet soil make it drop across the plain, so it qualifies the other readings rather than raising an alarm.', match: /signal quality/ },
      { id: 'brightness', label: 'Brightness', heading: 'Sentinel-1 radar brightness change', dates: 'Tracks 80 and 102 · the storm pair', text: 'How much the radar picture of the ground changed around the railway. Water and mud change it strongly.', match: /brightness, event pair/ },
      { id: 'optical', label: 'Sentinel-2', heading: 'Sentinel-2 optical change', dates: '31 August and 15 September 2023', text: 'Change in the near-infrared picture of the ground beside the track, between a clear day before the storm and one after.', match: /Sentinel-2/ },
    ],
  },
  ahr: {
    load: (base) => floodPanels(base, 'anchors.csv'),
    view: { route: 'corridor.geojson' },
    tabs: [
      { id: 'phase', label: 'Ground movement', heading: 'Sentinel-1 ground movement', dates: 'Track 88 · 24 days across the flood, 6–30 July 2021 · pair after the water 18–24 July', text: 'The difference in ground movement between two points 500 m apart. Where the valley floor was reshaped the radar loses the ground and the line breaks.', match: /ground movement/ },
      { id: 'coherence', label: 'Signal quality', heading: 'Sentinel-1 coherence', dates: 'Same pairs', text: 'How steady the radar signal stayed. It drops where the flood changed the surface, and qualifies the other readings.', match: /signal quality/ },
      { id: 'brightness', label: 'Brightness', heading: 'Sentinel-1 radar brightness change', dates: 'Tracks 37 and 139 · the flood pairs', text: 'How much the radar picture of the ground changed around the railway.', match: /brightness, event pair/ },
      { id: 'tracking', label: 'Tracking', heading: 'Sentinel-1 radar image tracking', dates: 'Tracks 37 and 139 · 480 m window', text: 'Tracking follows how patches of the radar picture moved between the passes.', match: /tracking, 480 m window, event pair/ },
      { id: 'optical', label: 'Sentinel-2', heading: 'Sentinel-2 optical change', dates: '16 June and 21 July 2021', text: 'Change in the near-infrared picture of the ground beside the track, before and after the flood.', match: /Sentinel-2/ },
    ],
  },
};

export async function initCaseEvidence(host = document.querySelector('#evidence[data-evidence]')) {
  if (!host) return;
  const id = host.dataset.evidence;
  const config = CASES[id];
  if (!config) return;
  const base = new URL(`${import.meta.env.BASE_URL}${id}/`, document.baseURI);
  const [{ panels, anchors }, view] = await Promise.all([config.load(base), loadCaseView(id, config.view).catch(() => null)]);
  const lengthM = (anchors.length - 1) * STEP_M;
  const tabs = config.tabs.map((tab) => ({
    ...tab,
    panels: (tab.panels ?? [...panels.keys()].filter((title) => tab.match.test(title))).filter((title) => panels.has(title)).slice(0, 4),
  })).filter((tab) => tab.panels.length);
  const segments = view ? segmentsFor(view, anchors) : [];
  const shared = { segments, lengthM, cursor: createStore(null), pin: createStore(null), selected: createStore(null) };
  evidenceTabs(host, panels, shared, tabs);
  const axis = host.querySelector('[data-axis-note]');
  if (axis) axis.textContent = 'Positions run every 100 m along the checked railway, with its tracks joined end to end. Orange shading marks the stretches on the list.';
  if (!segments.length && axis) axis.textContent = 'Positions run every 100 m along the checked railway, with its tracks joined end to end.';
}
