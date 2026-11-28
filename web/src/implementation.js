/**
 * Implementation examples: one interactive demonstration per processing
 * step, each drawn from the published Şekeroba data pack.
 */
import {
  createStore, domainFor, el, formatKm, formatValue, panelChart, screenPositions, svgEl, xScale,
} from './charts.js';
import { createSelection, ruleControl, scoreChart, scoreKey } from './viewer.js';

const REPORTS = 'https://github.com/oleksastepaniuk/RailWatch/blob/develop/docs/';
const PUBLISHED_FENCE = 1.5;
const PUBLISHED_RULE = { votes: 2, run: 3 };

const quiet = () => ({ cursor: createStore(null), pin: createStore(null), selected: createStore(null) });

function setStats(host, entries) {
  host.replaceChildren(...entries.map(([term, value]) => {
    const row = el('div');
    row.append(el('dt', '', term), el('dd', '', value));
    return row;
  }));
}

function field(text, control, ends) {
  const label = el('label', 'impl-field');
  label.append(el('span', '', text), control);
  if (ends) {
    const row = el('span', 'impl-ends');
    row.append(el('span', '', ends[0]), el('span', '', ends[1]));
    label.append(row);
  }
  return label;
}

function choice(options) {
  const select = el('select');
  options.forEach(([value, text]) => {
    const option = el('option', '', text);
    option.value = value;
    select.append(option);
  });
  return select;
}

function slider({ min, max, step, value }) {
  const input = el('input');
  Object.assign(input, { type: 'range', min, max, step, value });
  return input;
}

function measured(panel) {
  const points = panel.points.filter((p) => p.event !== null);
  const largest = points.reduce((best, p) => (Math.abs(p.event) > Math.abs(best.event) ? p : best), points[0]);
  return { points, outside: panel.points.filter((p) => p.flagged).length, largest };
}

/** Geometry helpers for laying the corridor out along its own chainage. */
function corridorFrame(report, lengthM) {
  const [[south, west], [north, east]] = report.manifest.imagery.leaflet_bounds;
  const kx = Math.cos(((south + north) / 2) * (Math.PI / 180)) * 111320;
  const ky = 110540;
  const metres = ([lng, lat]) => [(lng - west) * kx, (north - lat) * ky];
  const line = report.localRoute.features.find((f) => f.properties.role === 'railway_context')
    .geometry.coordinates.map(metres);
  const reach = [0];
  for (let i = 1; i < line.length; i += 1) {
    reach.push(reach[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  }
  const along = (distance) => {
    const d = Math.min(reach.at(-1), Math.max(0, distance));
    let i = 1;
    while (i < reach.length - 1 && reach[i] < d) i += 1;
    const t = (d - reach[i - 1]) / (reach[i] - reach[i - 1] || 1);
    return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t];
  };
  const locate = ([px, py]) => {
    let best = [Infinity, 0];
    for (let i = 1; i < line.length; i += 1) {
      const [ax, ay] = line[i - 1];
      const dx = line[i][0] - ax;
      const dy = line[i][1] - ay;
      const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
      const gap = Math.hypot(px - ax - t * dx, py - ay - t * dy);
      if (gap < best[0]) best = [gap, reach[i - 1] + t * Math.hypot(dx, dy)];
    }
    return best[1];
  };
  const samples = report.samples.features;
  const first = locate(metres(samples[0].geometry.coordinates));
  const last = locate(metres(samples.at(-1).geometry.coordinates));
  const at = (chainage) => along(first + (chainage * (last - first)) / lengthM);

  // Rotate so that increasing chainage runs left to right, like the charts.
  const a = at(0);
  const b = at(lengthM);
  const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const turn = -Math.atan2(b[1] - a[1], b[0] - a[0]);
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const frame = ([x, y]) => [(x - mid[0]) * cos - (y - mid[1]) * sin, (x - mid[0]) * sin + (y - mid[1]) * cos];
  return {
    at: (chainage) => frame(at(chainage)),
    line: line.map(frame),
    north: [sin, -cos],
    image: {
      href: report.imageUrl, width: (east - west) * kx, height: (north - south) * ky,
      transform: `rotate(${(turn * 180) / Math.PI}) translate(${-mid[0]} ${-mid[1]})`,
    },
  };
}

const path = (points) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');

function mountSampling({ controls, stats, graphic }, { report, lengthM }) {
  const frame = corridorFrame(report, lengthM);
  const width = lengthM + 900;
  const height = width / 2.6;

  const wrap = el('div', 'corridor');
  const root = svgEl('svg', {
    viewBox: `${-width / 2} ${-height / 2} ${width} ${height}`, role: 'img',
    'aria-label': 'Sentinel-2 image of the corridor, turned so the railway runs left to right, with the 500 m comparison marked.',
  });
  root.append(svgEl('image', { ...frame.image, x: 0, y: 0, preserveAspectRatio: 'none' }));
  root.append(svgEl('path', { class: 'corridor-casing', d: path(frame.line) }));
  root.append(svgEl('path', { class: 'corridor-line', d: path(frame.line) }));
  for (let chainage = 0; chainage <= lengthM; chainage += 100) {
    const [x, y] = frame.at(chainage);
    root.append(svgEl('circle', { class: 'corridor-sample', cx: x, cy: y, r: 16 }));
  }
  const span = svgEl('path', { class: 'corridor-span' });
  const ends = [svgEl('circle', { class: 'corridor-end', r: 46 }), svgEl('circle', { class: 'corridor-end', r: 46 })];
  const centre = svgEl('circle', { class: 'corridor-centre', r: 26 });
  root.append(span, ...ends, centre);

  // North arrow.
  const [nx, ny] = frame.north;
  const origin = [width / 2 - 300, -height / 2 + 300];
  root.append(svgEl('path', {
    class: 'corridor-north',
    d: `M${origin[0] - nx * 150} ${origin[1] - ny * 150} L${origin[0] + nx * 150} ${origin[1] + ny * 150}`,
    'marker-end': 'url(#north-head)',
  }));
  const defs = svgEl('defs');
  const head = svgEl('marker', { id: 'north-head', viewBox: '0 0 10 10', refX: 6, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' });
  head.append(svgEl('path', { d: 'M0 0 L10 5 L0 10z', class: 'corridor-north-head' }));
  defs.append(head);
  root.prepend(defs);
  const label = el('span', 'corridor-tag', 'N');
  label.style.left = `${((origin[0] + nx * 250 + width / 2) / width) * 100}%`;
  label.style.top = `${((origin[1] + ny * 250 + height / 2) / height) * 100}%`;
  wrap.append(root, label);

  const input = slider({ min: 0, max: lengthM, step: 100, value: 2200 });
  const update = () => {
    const chainage = Number(input.value);
    const steps = Array.from({ length: 11 }, (_, i) => frame.at(chainage - 250 + i * 50));
    span.setAttribute('d', path(steps));
    [steps[0], steps.at(-1)].forEach(([x, y], i) => { ends[i].setAttribute('cx', x); ends[i].setAttribute('cy', y); });
    const [cx, cy] = frame.at(chainage);
    centre.setAttribute('cx', cx);
    centre.setAttribute('cy', cy);
    setStats(stats, [
      ['Position', `km ${formatKm(chainage)}`],
      ['South end', `km ${formatKm(chainage - 250).replace('-', '−')}`],
      ['North end', `km ${formatKm(chainage + 250)}`],
    ]);
  };
  input.addEventListener('input', update);
  controls.append(field('Position along the railway', input, ['km 0, south', `km ${(lengthM / 1000).toFixed(1)}, north`]));
  graphic.append(wrap);
  update();
}

/** A select of panels with one chart that follows it. */
function mountPanels(options, extras = () => []) {
  return ({ controls, stats, graphic, scene }, { panels, shared }) => {
    const select = choice(options.map(({ panel, label }) => [panel, label]));
    const host = el('div', 'impl-chart');
    let dispose = () => {};
    const update = () => {
      const option = options.find((o) => o.panel === select.value);
      const panel = panels.get(option.panel);
      const { points, outside, largest } = measured(panel);
      scene.textContent = option.scene;
      setStats(stats, [
        ['Positions measured', `${points.length} of ${panel.points.length}`],
        ['Outside the band', String(outside)],
        ['Largest reading', `${formatValue(panel, largest.event)} at km ${formatKm(largest.chainage_m)}`],
      ]);
      dispose();
      dispose = panelChart(host, { ...panel, title: option.label }, { ...shared, ...quiet(), height: 220 });
    };
    select.addEventListener('change', update);
    controls.append(field('Measurement', select), ...extras());
    graphic.append(host);
    update();
    return () => dispose();
  };
}

const TRACK_21 = 'Sentinel-1 SLC · Track 21, descending · 29 January–10 February 2023';
const TRACK_14 = 'Sentinel-1 SLC · Track 14, ascending · 28 January–9 February 2023';
const OPTICAL = 'Sentinel-2 L2A, band 8 · 25 January–9 February 2023';

const mountTracking = mountPanels([
  { panel: 'Track 21 range', label: 'Radar range difference · Track 21', scene: TRACK_21 },
  { panel: 'Track 21 azimuth', label: 'Radar azimuth difference · Track 21', scene: TRACK_21 },
  { panel: 'Track 14 range', label: 'Radar range difference · Track 14', scene: TRACK_14 },
  { panel: 'Track 14 azimuth', label: 'Radar azimuth difference · Track 14', scene: TRACK_14 },
  { panel: 'Optical 320 m', label: 'Optical displacement difference · 320 m window', scene: OPTICAL },
  { panel: 'Optical 480 m', label: 'Optical displacement difference · 480 m window', scene: OPTICAL },
]);

const RTC_21 = 'Sentinel-1 RTC · Track 21 · 29 January–10 February 2023';
const RTC_14 = 'Sentinel-1 RTC · Track 14 · 28 January–9 February 2023';

const mountBrightness = mountPanels([
  { panel: 'Track 21 VH', label: 'Radar brightness change (VH) · Track 21', scene: RTC_21 },
  { panel: 'Track 21 VV', label: 'Radar brightness change (VV) · Track 21', scene: RTC_21 },
  { panel: 'Track 14 VH', label: 'Radar brightness change (VH) · Track 14', scene: RTC_14 },
  { panel: 'Track 14 VV', label: 'Radar brightness change (VV) · Track 14', scene: RTC_14 },
], () => [el('p', 'impl-equation', 'median | 10 × log₁₀ (after ÷ before) |')]);

function mountCoherence({ controls, stats, graphic, scene }, { panels, shared }) {
  const select = choice([['Track 21 coherence', 'Track 21, descending'], ['Track 14 coherence', 'Track 14, ascending']]);
  const input = slider({ min: 0.05, max: 0.6, step: 0.05, value: 0.3 });
  const host = el('div', 'impl-chart');
  let dispose = () => {};
  const update = () => {
    const panel = panels.get(select.value);
    const cutoff = Number(input.value);
    const usable = panel.points.filter((p) => p.event !== null && p.event >= cutoff).length;
    const usual = panel.points.filter((p) => (p.lower + p.upper) / 2 >= cutoff).length;
    const total = panel.points.length;
    scene.textContent = select.value.includes('21') ? TRACK_21 : TRACK_14;
    setStats(stats, [
      ['Cutoff', cutoff.toFixed(2)],
      ['Earthquake pair above it', `${usable} of ${total}`],
      ['Middle of the historical band above it', `${usual} of ${total}`],
    ]);
    dispose();
    dispose = panelChart(host, { ...panel, points: panel.points.map((p) => ({ ...p, flagged: false })) }, {
      ...shared, ...quiet(), height: 220, cutoff,
      summary: `${usable} of ${total} positions at or above ${cutoff.toFixed(2)}`,
    });
  };
  select.addEventListener('change', update);
  input.addEventListener('input', update);
  controls.append(field('Radar view', select), field('Coherence cutoff', input, ['0.05', '0.60']));
  graphic.append(host);
  update();
  return () => dispose();
}

function mountBands({ controls, stats, graphic }, { panels, shared }) {
  const source = panels.get('Track 21 VH');
  const input = slider({ min: 0.5, max: 3, step: 0.25, value: PUBLISHED_FENCE });
  const host = el('div', 'impl-chart');
  // The published band is Q1 − 1.5 × IQR to Q3 + 1.5 × IQR, so the quartiles follow from its two edges.
  const refenced = (k) => ({
    ...source,
    points: source.points.map((p) => {
      const iqr = (p.upper - p.lower) / (1 + 2 * PUBLISHED_FENCE);
      const q1 = p.lower + PUBLISHED_FENCE * iqr;
      const upper = q1 + iqr + k * iqr;
      return { ...p, lower: q1 - k * iqr, upper, flagged: p.event > upper };
    }),
  });
  const domain = domainFor(refenced(3));
  let dispose = () => {};
  const update = () => {
    const k = Number(input.value);
    const panel = refenced(k);
    const outside = panel.points.filter((p) => p.flagged).length;
    setStats(stats, [
      ['Fence', `${k.toFixed(2)} × IQR`],
      ['Positions outside', `${outside} of ${panel.points.length}`],
      ['Published setting', `${PUBLISHED_FENCE} × IQR`],
    ]);
    dispose();
    dispose = panelChart(host, panel, { ...shared, ...quiet(), height: 220, domain });
  };
  input.addEventListener('input', update);
  controls.append(field('Width of the fence', input, ['0.5 × IQR', '3 × IQR']));
  graphic.append(host);
  update();
  return () => dispose();
}

function mountRule({ controls, graphic }, { screen }) {
  let active = true;
  let dispose = () => {};
  graphic.append(el('p', 'small', 'Loading the shared Türkiye replay…'));
  screen.then((view) => {
    if (!active) return;
    const selection = createSelection(view);
    const control = ruleControl(view, selection);
    controls.replaceChildren(control);
    graphic.replaceChildren(scoreKey(view));
    const stop = scoreChart(graphic, view.charts[0], { view, selection, hover: createStore(null) });
    dispose = () => { control.stop(); stop(); };
  }).catch(() => {
    if (active) graphic.replaceChildren(el('p', 'small', 'The shared Türkiye replay could not load.'));
  });
  return () => { active = false; dispose(); };
}

const STEPS = [
  {
    id: 'sampling',
    scene: 'Şekeroba corridor · OpenStreetMap centreline · Sentinel-2, 25 January 2023',
    title: 'Compare the ground 500 m apart',
    text: 'Every 100 m along the line we compare the ground 250 m behind with the ground 250 m ahead. Movement shared by the whole area cancels out. A break between the two ends remains.',
    link: ['./turkiye.html#inspection', 'See the 45 positions in the Türkiye briefing'],
    mount: mountSampling,
  },
  {
    id: 'tracking',
    scene: TRACK_21,
    title: 'Match image patches before and after',
    text: 'Each reading compares the motion of two image patches centred 500 m apart. Radar range is along the viewing direction. Radar azimuth is along the flight path. For optical tracking, 320 m and 480 m are the sizes of the patches being matched.',
    link: [`${REPORTS}research/sekeroba_reproducibility_pilot_2026-11-27.md`, 'Read the Şekeroba pilot'],
    mount: mountTracking,
  },
  {
    id: 'brightness',
    scene: RTC_21,
    title: 'Measure radar brightness change',
    text: 'Each reading is the median absolute change in radar brightness, in decibels, across a 500 m railway section and its 120 m buffer. VV and VH are two radar polarizations.',
    link: [`${REPORTS}reproduce-inspector-report.md`, 'Reproduce the measurement tables'],
    mount: mountBrightness,
  },
  {
    id: 'coherence',
    scene: TRACK_21,
    title: 'Check where radar phase can be trusted',
    text: 'The finest radar reading needs a steady signal between two passes. Move the cutoff to see how little of the line keeps one across the earthquake.',
    link: [`${REPORTS}research/earthquake_rail_phase_coverage_2026-11-27.md`, 'Phase coverage at documented damage sites'],
    mount: mountCoherence,
  },
  {
    id: 'bands',
    scene: 'Track 21 VH brightness · ten control pairs before the earthquake',
    title: 'Let each position set its own normal',
    text: 'Ten earlier pairs of pictures are processed the same way, and each spot gets its own normal range from them. Widen or narrow it to see what the earthquake pair leaves outside.',
    link: [`${REPORTS}research/historical-replay.md`, 'Historical replay of the rule'],
    mount: mountBands,
  },
  {
    id: 'rule',
    scene: 'Shared Türkiye replay',
    title: 'Compare each section with nearby track',
    text: 'For each event pair and evidence family, subtract the flagged share nearby from the flagged share in the 500 m section. Sections with too little usable evidence remain undecided. Move the cutoff to see how the shortlist changes.',
    link: ['./turkiye.html#field', 'Compare with the documented crossing'],
    mount: mountRule,
  },
];

export function initImplementation(report, { panels, lengthM }, screen) {
  const tablist = document.querySelector('#pipeline');
  const panel = document.querySelector('#step-panel');
  if (!tablist || !panel) return;
  const context = {
    report, panels, lengthM, screen,
    shared: { segments: [], lengthM },
  };
  const tabs = [...tablist.querySelectorAll('[role="tab"]')];
  let cleanup = () => {};

  function show(step, focus = false) {
    cleanup();
    const scene = el('p', 'eyebrow', step.scene);
    const controls = el('div', 'impl-controls');
    const stats = el('dl', 'impl-stats');
    const graphic = el('div', 'impl-graphic');
    const link = el('a', '', step.link[1]);
    link.href = step.link[0];
    if (step.link[0].startsWith('http')) link.rel = 'noopener';
    const more = el('p', 'impl-link');
    more.append(link);
    const copy = el('div', 'impl-copy');
    copy.append(scene, el('h3', '', step.title), el('p', 'impl-text', step.text), more);
    const side = el('div', 'impl-side');
    side.append(graphic, controls, stats);
    panel.replaceChildren(copy, side);
    panel.setAttribute('aria-labelledby', `step-${step.id}`);
    tabs.forEach((tab) => {
      const active = tab.id === `step-${step.id}`;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      if (active && focus) tab.focus();
    });
    cleanup = step.mount({ scene, controls, stats, graphic }, context) ?? (() => {});
  }

  tabs.forEach((tab, index) => {
    const step = STEPS.find((s) => `step-${s.id}` === tab.id);
    tab.addEventListener('click', () => show(step));
    tab.addEventListener('keydown', (event) => {
      const move = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!move) return;
      event.preventDefault();
      const next = tabs[(index + move + tabs.length) % tabs.length];
      show(STEPS.find((s) => `step-${s.id}` === next.id), true);
    });
  });
  show(STEPS[0]);
}

const MMI = { 0: 'below VI', 6: 'VI', 7: 'VII', 8: 'VIII+' };

function inRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Mapped shaking class at a point, from the same layer the regional map draws. */
function shakingClass(shaking, point) {
  let best = 0;
  for (const { geometry, properties } of shaking.features) {
    if (properties.mmi_class <= best) continue;
    const [outer, ...holes] = geometry.coordinates;
    if (inRing(point, outer) && !holes.some((hole) => inRing(point, hole))) best = properties.mmi_class;
  }
  return best;
}

/**
 * What shaking alone says about the corridor, beside what the screen proposes.
 * Both rows share the chart x-axis.
 */
export function initBaseline(report, { drivers, lengthM }) {
  const host = document.querySelector('#baseline-strip');
  if (!host) return;
  const rows = screenPositions(drivers, PUBLISHED_RULE);
  const classes = report.samples.features.map((f) => shakingClass(report.shaking, f.geometry.coordinates));
  const counts = new Map();
  classes.forEach((value) => counts.set(value, (counts.get(value) ?? 0) + 1));
  const [usual, usualCount] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  const selected = rows.filter((row) => row.selected).length;
  const fill = (name, text) => document.querySelectorAll(`[data-baseline="${name}"]`).forEach((node) => { node.textContent = text; });
  fill('same', `${usualCount} of ${classes.length}`);
  fill('class', `MMI ${MMI[usual]}`);
  fill('selected', `${selected} of ${rows.length}`);

  const cell = 16;
  const height = 78;
  const root = svgEl('svg', {
    class: 'strip-svg', height, role: 'img',
    'aria-label': `Mapped shaking is ${MMI[usual]} at ${usualCount} of ${classes.length} positions. The screen selects ${selected}.`,
  });
  host.replaceChildren(root);
  const draw = (width) => {
    const scale = xScale(width, lengthM);
    const cellW = Math.max(3, scale.step - 2);
    root.setAttribute('width', width);
    root.setAttribute('viewBox', `0 0 ${width} ${height}`);
    root.replaceChildren();
    const row = (label, y, classOf) => {
      root.append(svgEl('text', { class: 'strip-label', x: 52, y: y + cell - 4, 'text-anchor': 'end' }, label));
      rows.forEach((position, i) => {
        root.append(svgEl('rect', {
          class: `strip-cell ${classOf(i)}`, x: scale(position.chainage_m) - cellW / 2, y, width: cellW, height: cell, rx: 2,
        }));
      });
    };
    row('Shaking', 4, (i) => `is-mmi${classes[i]}`);
    row('Screen', 30, (i) => (rows[i].selected ? 'is-outside' : 'is-plain'));
    for (let km = 0; km * 1000 <= lengthM; km += 1) {
      root.append(svgEl('text', { class: 'chart-tick', x: scale(km * 1000), y: height - 8, 'text-anchor': 'middle' }, km ? `${km}` : 'km 0'));
    }
  };
  new ResizeObserver(([entry]) => draw(Math.round(entry.contentRect.width))).observe(host);
}
