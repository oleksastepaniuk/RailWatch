/**
 * Along-track charts for the inspector. Every chart shares one x-axis
 * (metres from the south end) and one cursor, so a position read in one
 * panel is read in all of them and on the map.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';
const STEP_M = 100;
const MARGIN = { left: 62, right: 14 };

export function svgEl(tag, attrs = {}, text) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value !== null && value !== undefined) node.setAttribute(key, value);
  }
  if (text !== undefined) node.textContent = text;
  return node;
}

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** A tiny observable value. */
export function createStore(initial = null) {
  let value = initial;
  const listeners = new Set();
  return {
    get: () => value,
    set(next) {
      if (next === value) return;
      value = next;
      listeners.forEach((listener) => listener(value));
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

// Some corridors publish chainage a few metres off the 100 m grid the charts
// use. The offset is added only when a distance is written out.
let chainageOffsetM = 0;
export function setChainageOffset(metres) { chainageOffsetM = metres; }
export const formatKm = (metres) => (Math.round((metres + chainageOffsetM) / 10) / 100).toFixed(2);

function centimetres(metres) {
  const cm = Math.abs(metres * 100);
  return cm < 10 ? cm.toFixed(1) : cm.toFixed(0);
}

export function formatValue(panel, value) {
  if (value === null || value === undefined) return 'no measurement';
  switch (panel.metric) {
    case 'offset': {
      const sign = value > 0 ? '+' : value < 0 ? '−' : '';
      return `${sign}${centimetres(value)} cm`;
    }
    case 'brightness': return `${value.toFixed(2)} dB`;
    case 'coherence': return value.toFixed(2);
    case 'phase': return `${value.toFixed(2)} cm`;
    case 'plain': return `${value.toFixed(panel.digits ?? 2)}${panel.unit ? ` ${panel.unit}` : ''}`;
    default: return `${value.toFixed(2)} m`;
  }
}

export function formatBand(panel, point) {
  if (point.lower === null || point.upper === null) return 'no band';
  switch (panel.metric) {
    case 'offset': return `±${centimetres(point.upper)} cm`;
    case 'brightness': return `${point.lower.toFixed(2)}–${point.upper.toFixed(2)} dB`;
    case 'coherence': return `${point.lower.toFixed(2)}–${point.upper.toFixed(2)}`;
    case 'phase': return `up to ${point.upper.toFixed(2)} cm`;
    case 'plain': return `${point.lower.toFixed(panel.digits ?? 2)}–${point.upper.toFixed(panel.digits ?? 2)}${panel.unit ? ` ${panel.unit}` : ''}`;
    default: return `${point.lower.toFixed(2)}–${point.upper.toFixed(2)} m`;
  }
}

/** Shared x-scale. Half a step of air at both ends keeps end cells whole. */
export function xScale(width, lengthM) {
  const inner = Math.max(40, width - MARGIN.left - MARGIN.right);
  const span = lengthM + STEP_M;
  const scale = (metres) => MARGIN.left + ((metres + STEP_M / 2) / span) * inner;
  scale.invert = (px) => ((px - MARGIN.left) / inner) * span - STEP_M / 2;
  scale.step = (STEP_M / span) * inner;
  return scale;
}

function snap(metres, lengthM) {
  return Math.min(lengthM, Math.max(0, Math.round(metres / STEP_M) * STEP_M));
}

function niceTicks(min, max, count = 3) {
  const span = max - min || 1;
  const raw = span / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= raw);
  const ticks = [];
  for (let tick = Math.ceil(min / step) * step; tick <= max + step * 1e-6; tick += step) {
    ticks.push(Math.abs(tick) < step * 1e-6 ? 0 : tick);
  }
  return ticks;
}

export function domainFor(panel) {
  const values = panel.points.flatMap((p) => [p.event, p.lower, p.upper]).filter((v) => v !== null);
  const scale = panel.metric === 'offset' ? 100 : 1;
  const low = Math.min(...values) * scale;
  const high = Math.max(...values) * scale;
  if (panel.metric === 'offset') {
    const reach = Math.max(Math.abs(low), Math.abs(high)) * 1.1;
    return { min: -reach, max: reach, scale, unit: 'cm' };
  }
  if (panel.metric === 'coherence') return { min: 0, max: 1, scale, unit: '' };
  if (panel.metric === 'optical' || panel.metric === 'tracking') return { min: 0, max: high * 1.08, scale, unit: 'm' };
  if (panel.metric === 'phase') return { min: 0, max: high * 1.08, scale, unit: 'cm' };
  if (panel.metric === 'plain') {
    const room = (high - low || 1) * 0.12;
    return { min: panel.floor ?? low - room, max: high + room, scale, unit: panel.unit ?? '' };
  }
  const pad = (high - low) * 0.08;
  return { min: low - pad, max: high + pad, scale, unit: 'dB' };
}

/** Kilometre labels along the shared axis, thinned on long corridors. */
function kmTicks(lengthM) {
  const step = lengthM > 8000 ? 2 : 1;
  const ticks = [];
  for (let km = 0; km * 1000 <= lengthM; km += step) ticks.push(km);
  return ticks;
}

/** Split a series into runs of consecutive non-null values. */
function runs(points, accept) {
  const out = [];
  let current = [];
  for (const point of points) {
    if (accept(point)) current.push(point);
    else if (current.length) { out.push(current); current = []; }
  }
  if (current.length) out.push(current);
  return out;
}

function trackInteraction(target, { scale, lengthM, cursor, pin }) {
  const locate = (event) => {
    const box = target.getBoundingClientRect();
    return snap(scale().invert(event.clientX - box.left), lengthM);
  };
  target.addEventListener('pointermove', (event) => cursor.set(locate(event)));
  target.addEventListener('pointerleave', () => cursor.set(pin.get()));
  target.addEventListener('click', (event) => {
    const at = locate(event);
    pin.set(pin.get() === at ? null : at);
    cursor.set(pin.get() ?? at);
  });
  target.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { pin.set(null); cursor.set(null); return; }
    const delta = { ArrowLeft: -STEP_M, ArrowRight: STEP_M }[event.key];
    if (!delta) return;
    event.preventDefault();
    const next = snap((cursor.get() ?? pin.get() ?? -STEP_M * Math.sign(delta)) + delta, lengthM);
    pin.set(next);
    cursor.set(next);
  });
}

/** Keep dataset titles as keys and give brightness charts a descriptive heading. */
export function evidenceTitle(panel) {
  if (panel.metric !== 'brightness') return panel.title;
  const match = /^Track (\d+) (VV|VH)(?: brightness(?: change)?)?(, .+)?$/.exec(panel.title);
  if (!match) return panel.title;
  const [, track, polarization, suffix = ''] = match;
  return `Radar brightness change (${polarization}) · Track ${track}${suffix.replace(/^, /, ' · ')}`;
}

/**
 * One evidence panel: the earthquake pair as a line, the historical band as
 * an area, and positions outside the band as dots.
 */
export function panelChart(host, panel, {
  segments, lengthM, cursor, pin, selected, height = 128, domain: fixedDomain, cutoff = null, cutoffLabel = null,
  summary: fixedSummary,
}) {
  host.classList.add('chart');
  const head = el('div', 'chart-head');
  const heading = evidenceTitle(panel);
  const title = el('h4', 'chart-title', heading);
  const readout = el('p', 'chart-readout');
  head.append(title, readout);
  const plot = el('div', 'chart-plot');
  host.replaceChildren(head, plot);

  const points = panel.points;
  const measured = points.filter((p) => p.event !== null);
  const outside = points.filter((p) => p.flagged).length;
  const banded = points.some((p) => p.lower !== null && p.upper !== null);
  const summary = fixedSummary ?? ((banded
    ? `${outside} of ${measured.length} measured positions outside band`
    : `${measured.length} of ${points.length} positions`)
    + (measured.length < points.length ? ` · ${points.length - measured.length} gaps` : ''));
  const domain = fixedDomain ?? domainFor(panel);
  const top = 8;
  const bottom = 20;
  let width = 0;
  let scale = xScale(600, lengthM);
  let cursorLine = null;
  let cursorDot = null;
  let y = () => 0;

  const root = svgEl('svg', {
    class: 'chart-svg', height, role: 'img', tabindex: 0,
    'aria-label': `${heading}. ${banded ? 'Earthquake pair against the historical band along the railway' : 'Values along the railway'}. ${summary}. Arrow keys step through positions.`,
  });
  plot.append(root);

  function draw() {
    scale = xScale(width, lengthM);
    const innerBottom = height - bottom;
    y = (value) => top + (1 - (value * domain.scale - domain.min) / (domain.max - domain.min)) * (innerBottom - top);
    root.setAttribute('width', width);
    root.setAttribute('viewBox', `0 0 ${width} ${height}`);
    root.replaceChildren();

    for (const segment of segments) {
      const { id, start_m: start, end_m: end } = segment.properties;
      root.append(svgEl('rect', {
        class: 'chart-segment', 'data-segment': id,
        x: scale(start), y: top, width: scale(end) - scale(start), height: innerBottom - top,
      }));
      root.append(svgEl('text', {
        class: 'chart-segment-label', x: (scale(start) + scale(end)) / 2, y: top + 11, 'text-anchor': 'middle',
      }, id));
    }

    const yTicks = niceTicks(domain.min, domain.max, 4).filter((t) => t > domain.min && t < domain.max);
    for (const tick of yTicks) {
      const ty = y(tick / domain.scale);
      root.append(svgEl('line', {
        class: tick === 0 && panel.metric === 'offset' ? 'chart-zero' : 'chart-grid',
        x1: MARGIN.left, x2: width - MARGIN.right, y1: ty, y2: ty,
      }));
      root.append(svgEl('text', { class: 'chart-tick', x: MARGIN.left - 8, y: ty + 3.5, 'text-anchor': 'end' },
        `${Number(tick.toFixed(2))}`));
    }
    root.append(svgEl('text', { class: 'chart-unit', x: 0, y: top + 8 }, domain.unit));

    for (const run of runs(points, (p) => p.lower !== null && p.upper !== null)) {
      const upper = run.map((p) => `${scale(p.chainage_m).toFixed(1)},${y(p.upper).toFixed(1)}`);
      const lower = run.map((p) => `${scale(p.chainage_m).toFixed(1)},${y(p.lower).toFixed(1)}`).reverse();
      root.append(svgEl('polygon', { class: 'chart-band', points: [...upper, ...lower].join(' ') }));
    }

    for (const run of runs(points, (p) => p.event !== null)) {
      if (run.length === 1) {
        root.append(svgEl('circle', { class: 'chart-lone', cx: scale(run[0].chainage_m), cy: y(run[0].event), r: 2 }));
        continue;
      }
      const d = run.map((p, i) => `${i ? 'L' : 'M'}${scale(p.chainage_m).toFixed(1)} ${y(p.event).toFixed(1)}`).join(' ');
      root.append(svgEl('path', { class: 'chart-event', d }));
    }

    for (const point of points.filter((p) => p.flagged && p.event !== null)) {
      root.append(svgEl('circle', { class: 'chart-flag', cx: scale(point.chainage_m), cy: y(point.event), r: 3.5 }));
    }

    if (cutoff !== null) {
      const cy = y(cutoff);
      root.append(svgEl('line', { class: 'chart-cutoff', x1: MARGIN.left, x2: width - MARGIN.right, y1: cy, y2: cy }));
      root.append(svgEl('text', { class: 'chart-cutoff-label', x: width - MARGIN.right, y: cy - 5, 'text-anchor': 'end' },
        cutoffLabel ?? `cutoff ${cutoff.toFixed(2)}`));
    }

    for (const kmTick of kmTicks(lengthM)) {
      root.append(svgEl('text', {
        class: 'chart-tick', x: scale(kmTick * 1000), y: height - 5, 'text-anchor': 'middle',
      }, kmTick === 0 ? 'km 0' : `${kmTick}`));
    }

    cursorLine = svgEl('line', { class: 'chart-cursor', y1: top, y2: innerBottom, visibility: 'hidden' });
    cursorDot = svgEl('circle', { class: 'chart-cursor-dot', r: 4.5, visibility: 'hidden' });
    root.append(cursorLine, cursorDot);
    paintCursor(cursor.get());
    paintSelection(selected.get());
  }

  function paintCursor(at) {
    const point = at === null ? null : points.find((p) => p.chainage_m === at);
    readout.replaceChildren();
    if (!point) {
      readout.textContent = summary;
      cursorLine?.setAttribute('visibility', 'hidden');
      cursorDot?.setAttribute('visibility', 'hidden');
      return;
    }
    const value = el('strong', point.flagged ? 'is-outside' : '', formatValue(panel, point.event));
    const hasBand = point.lower !== null && point.upper !== null;
    const state = point.event === null || !hasBand ? '' : point.flagged ? ' · outside' : ' · within';
    readout.append(`km ${formatKm(at)} · `, value, banded ? ` · band ${formatBand(panel, point)}${state}` : '');
    if (!cursorLine) return;
    cursorLine.setAttribute('x1', scale(at));
    cursorLine.setAttribute('x2', scale(at));
    cursorLine.setAttribute('visibility', 'visible');
    if (point.event === null) { cursorDot.setAttribute('visibility', 'hidden'); return; }
    cursorDot.setAttribute('cx', scale(at));
    cursorDot.setAttribute('cy', y(point.event));
    cursorDot.setAttribute('class', `chart-cursor-dot${point.flagged ? ' is-outside' : ''}`);
    cursorDot.setAttribute('visibility', 'visible');
  }

  function paintSelection(id) {
    root.querySelectorAll('.chart-segment').forEach((rect) => {
      rect.classList.toggle('is-selected', rect.dataset.segment === id);
    });
  }

  const unsubscribe = [cursor.subscribe(paintCursor), selected.subscribe(paintSelection)];
  const observer = new ResizeObserver(([entry]) => {
    const next = Math.round(entry.contentRect.width);
    if (next && next !== width) { width = next; draw(); }
  });
  observer.observe(plot);
  trackInteraction(root, { scale: () => scale, lengthM, cursor, pin });

  return () => { observer.disconnect(); unsubscribe.forEach((off) => off()); };
}

/**
 * Positions where the screening rule holds: at least `votes` of the driving
 * panels outside their band, at `run` consecutive positions or more.
 */
export function screenPositions(drivers, { votes = 2, run = 3 } = {}) {
  const count = drivers[0].points.length;
  const rows = Array.from({ length: count }, (_, i) => {
    const flags = drivers.map((panel) => Boolean(panel.points[i].flagged));
    return { chainage_m: drivers[0].points[i].chainage_m, flags, hits: flags.filter(Boolean).length, selected: false };
  });
  let start = 0;
  while (start < count) {
    if (rows[start].hits < votes) { start += 1; continue; }
    let end = start;
    while (end < count && rows[end].hits >= votes) end += 1;
    if (end - start >= run) for (let i = start; i < end; i += 1) rows[i].selected = true;
    start = end;
  }
  return rows;
}

/** Selected runs as lettered segments, extended half a step past each end. */
export function segmentsFromRows(rows, lengthM) {
  const segments = [];
  let first = null;
  rows.forEach((row, i) => {
    if (row.selected && first === null) first = i;
    const closes = first !== null && (!row.selected || i === rows.length - 1);
    if (!closes) return;
    const last = row.selected ? i : i - 1;
    const positions = last - first + 1;
    segments.push({
      properties: {
        id: String.fromCharCode(65 + segments.length),
        start_m: Math.max(0, rows[first].chainage_m - STEP_M / 2),
        end_m: Math.min(lengthM, rows[last].chainage_m + STEP_M / 2),
        length_m: positions * STEP_M,
        positions,
      },
    });
    first = null;
  });
  return segments;
}

/**
 * The route drawn as a track diagram: one cell per 100 m for each driving
 * measurement, the rule row, and the rail with proposed segments on it.
 */
export function ruleStrip(host, {
  drivers, labels, segments: givenSegments, lengthM, cursor, pin, selected, crossing = null, interactive = true,
  rule = { votes: 2, run: 3 }, startLabel = 'South', crossingLabel = 'Documented damage', ruleLabel = null,
}) {
  host.classList.add('strip');
  const rows = screenPositions(drivers, rule);
  const segments = givenSegments ?? segmentsFromRows(rows, lengthM);
  const cell = 15;
  const gap = 5;
  const top = 6;
  const ruleTop = top + drivers.length * (cell + gap) + 6;
  const railY = ruleTop + cell + 30;
  const height = railY + (crossing === null ? 28 : 46);
  let width = 0;
  let scale = xScale(600, lengthM);
  let cursorBox = null;

  const root = svgEl('svg', {
    class: 'strip-svg', height, role: 'img', tabindex: interactive ? 0 : null,
    'aria-label': `Screening rule along ${(lengthM / 1000).toFixed(1)} km of railway. `
      + segments.map(({ properties: s }) => `Segment ${s.id} from km ${formatKm(s.start_m)} to km ${formatKm(s.end_m)}`).join('. ') + '.',
  });
  host.replaceChildren(root);

  function draw() {
    scale = xScale(width, lengthM);
    // Long corridors leave only a few pixels per position: keep the cells apart.
    const cellW = scale.step > 5 ? Math.max(3, scale.step - 2) : Math.max(1.2, scale.step - 0.6);
    root.setAttribute('width', width);
    root.setAttribute('viewBox', `0 0 ${width} ${height}`);
    root.classList.toggle('is-dense', scale.step <= 5);
    root.replaceChildren();

    drivers.forEach((panel, r) => {
      const rowY = top + r * (cell + gap);
      root.append(svgEl('text', { class: 'strip-label', x: MARGIN.left - 10, y: rowY + cell - 4, 'text-anchor': 'end' }, labels[r]));
      for (const point of panel.points) {
        const state = point.event === null ? 'is-gap' : point.flagged ? 'is-outside' : point.minor ? 'is-minor' : 'is-within';
        root.append(svgEl('rect', {
          class: `strip-cell ${state}`, x: scale(point.chainage_m) - cellW / 2, y: rowY, width: cellW, height: cell, rx: cellW > 4 ? 2 : 1,
        }));
      }
    });

    root.append(svgEl('text', { class: 'strip-label is-rule', x: MARGIN.left - 10, y: ruleTop + cell - 4, 'text-anchor': 'end' }, ruleLabel ?? `${rule.votes} of ${drivers.length}`));
    for (const row of rows) {
      if (row.hits < rule.votes) {
        root.append(svgEl('circle', { class: 'strip-idle', cx: scale(row.chainage_m), cy: ruleTop + cell / 2, r: 1.2 }));
        continue;
      }
      root.append(svgEl('rect', {
        class: `strip-cell ${row.selected ? 'is-selected' : 'is-short'}`,
        x: scale(row.chainage_m) - cellW / 2, y: ruleTop, width: cellW, height: cell, rx: cellW > 4 ? 2 : 1,
      }));
    }

    const first = scale(0);
    const last = scale(lengthM);
    root.append(svgEl('line', { class: 'strip-rail', x1: first, x2: last, y1: railY - 3, y2: railY - 3 }));
    root.append(svgEl('line', { class: 'strip-rail', x1: first, x2: last, y1: railY + 3, y2: railY + 3 }));
    const sleeperEvery = scale.step > 5 ? 1 : 2;
    rows.forEach((row, i) => {
      if (i % sleeperEvery) return;
      const sx = scale(row.chainage_m);
      root.append(svgEl('line', { class: 'strip-sleeper', x1: sx, x2: sx, y1: railY - 6, y2: railY + 6 }));
    });
    for (const segment of segments) {
      const { id, start_m: start, end_m: end } = segment.properties;
      const group = svgEl('g', { class: 'strip-segment', 'data-segment': id });
      group.append(svgEl('rect', { x: scale(start), y: railY - 6, width: scale(end) - scale(start), height: 12, rx: 3 }));
      group.append(svgEl('text', { x: (scale(start) + scale(end)) / 2, y: railY - 12, 'text-anchor': 'middle' }, id));
      root.append(group);
    }
    for (const kmTick of kmTicks(lengthM)) {
      root.append(svgEl('text', {
        class: 'chart-tick', x: scale(kmTick * 1000), y: railY + 22, 'text-anchor': 'middle',
      }, kmTick === 0 ? 'km 0' : `${kmTick}`));
    }
    root.append(svgEl('text', { class: 'strip-end', x: MARGIN.left - 10, y: railY + 4, 'text-anchor': 'end' }, startLabel));

    if (crossing !== null) {
      const cx = scale(crossing);
      root.append(svgEl('path', { class: 'strip-crossing', d: `M${cx} ${railY - 9} l7 9 -7 9 -7 -9z` }));
      root.append(svgEl('text', { class: 'strip-crossing-label', x: cx, y: railY + 40, 'text-anchor': 'middle' },
        `${crossingLabel} · km ${formatKm(crossing)}`));
    }

    cursorBox = svgEl('rect', {
      class: 'strip-cursor', y: top - 3, width: Math.max(7, cellW + 4), height: railY + 9 - top, rx: 3, visibility: 'hidden',
    });
    root.append(cursorBox);
    paintCursor(cursor.get());
    paintSelection(selected.get());
  }

  function paintCursor(at) {
    if (!cursorBox) return;
    if (at === null) { cursorBox.setAttribute('visibility', 'hidden'); return; }
    cursorBox.setAttribute('x', scale(at) - Number(cursorBox.getAttribute('width')) / 2);
    cursorBox.setAttribute('visibility', 'visible');
  }

  function paintSelection(id) {
    root.querySelectorAll('.strip-segment').forEach((group) => {
      group.classList.toggle('is-selected', group.dataset.segment === id);
    });
  }

  const unsubscribe = [cursor.subscribe(paintCursor), selected.subscribe(paintSelection)];
  const observer = new ResizeObserver(([entry]) => {
    const next = Math.round(entry.contentRect.width);
    if (next && next !== width) { width = next; draw(); }
  });
  observer.observe(host);
  if (interactive) trackInteraction(root, { scale: () => scale, lengthM, cursor, pin });

  return { rows, segments, destroy: () => { observer.disconnect(); unsubscribe.forEach((off) => off()); } };
}
