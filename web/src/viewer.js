import L from 'leaflet';
import { createStore, el, svgEl } from './charts.js';

/**
 * One way of showing every example. An example is reduced to a `view`: the
 * line, a score for each piece of it, any documented damage, and a selection
 * rule with one adjustable threshold. The same chart, map layers, slider and
 * cards draw all of them, whichever rule produced the list.
 */

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const FAMILY = { surface_change: 'The surface changed', ground_motion: 'The ground moved' };
const UNDECIDED = 'insufficient_local_context';

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { cell += '"'; i += 1; } else if (char === '"') quoted = false; else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') { row.push(cell); cell = ''; } else if (char === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else if (char !== '\r') cell += char;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [header, ...body] = rows;
  return body.filter((cells) => cells.length === header.length)
    .map((cells) => Object.fromEntries(header.map((name, index) => [name, cells[index]])));
}

const km = (metres) => (metres / 1000).toFixed(2);
const kmRange = (startM, endM) => `km ${km(startM)}–${km(endM)}`;
const whole = (value) => Math.round(Number(value));
const between = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const beyond = (from, to) => [2 * to[0] - from[0], 2 * to[1] - from[1]];
const lineStrings = (geojson) => (geojson.features ?? [geojson]).flatMap(({ geometry }) => (
  geometry?.type === 'LineString' ? [geometry.coordinates] : geometry?.type === 'MultiLineString' ? geometry.coordinates : []
)).map((part) => part.map(([lon, lat]) => [lat, lon]));

/**
 * A view of an example screened with the shared rule. Every 500 m stretch is
 * scored by how much more of it changed than the track around it, and goes on
 * the list when the score is above the threshold.
 */
export async function loadCaseView(dir, { route, anchors, marks = [] } = {}) {
  const base = new URL(`${import.meta.env.BASE_URL}${dir}/`, document.baseURI);
  async function read(file, as) {
    const response = await fetch(new URL(file, base));
    if (!response.ok) throw new Error(`RailWatch data could not load ${file} (HTTP ${response.status})`);
    return response[as]();
  }
  const [reachText, review, routeGeo, anchorText] = await Promise.all([
    read('unified-reaches.csv', 'text'), read('review-reaches.geojson', 'json'),
    route ? read(route, 'json') : null, anchors ? read(anchors, 'text') : null,
  ]);

  const exact = new Map();
  for (const { properties: p, geometry: g } of review.features ?? []) {
    if (g?.type === 'LineString') exact.set(`${p.route}:${Number(p.reach_start_m)}`, g.coordinates.map(([lon, lat]) => [lat, lon]));
  }

  let lines = [];
  if (routeGeo) lines = lineStrings(routeGeo);
  else if (anchorText) {
    const ways = new Map();
    for (const row of parseCsv(anchorText)) {
      if (!ways.has(row.way)) ways.set(row.way, []);
      ways.get(row.way).push({ km: Number(row.km), latLng: [Number(row.lat), Number(row.lon)] });
    }
    lines = [...ways.values()].map((points) => points.sort((a, b) => a.km - b.km).map((point) => point.latLng));
  }

  const rows = parseCsv(reachText);
  const published = Number(rows[0]?.fold_cutoff) || 0.35;
  const tracks = [...new Set(rows.map((row) => row.route))].sort((a, b) => Number(a) - Number(b));
  const several = tracks.length > 1;
  // The table is ranked, so file order breaks ties between equal scores.
  const pieces = rows.map((row, rank) => {
    const startM = Number(row.reach_start_m);
    const endM = Number(row.reach_end_m);
    const key = `${row.route}:${startM}`;
    const open = row.outcome === UNDECIDED;
    const here = `${whole(row.flagged_cells)} of ${whole(row.measured_cells)} spots changed`;
    const nearby = `nearby ${whole(row.neighbor_flagged_cells)} of ${whole(row.neighbor_measured_cells)}`;
    const where = `${several ? `Track ${row.route} · ` : ''}${kmRange(startM, endM)}`;
    return {
      key, rank, track: row.route, startM, endM, open, water: row.water_lead === 'True',
      value: open ? 0 : Math.max(0, Math.min(Number(row.contrast), 1)),
      centre: [Number(row.lat), Number(row.lon)], latLngs: exact.get(key) ?? null,
      tip: open ? `${where} · too few readings nearby to decide` : `${where} · ${here}, ${nearby}`,
      range: kmRange(startM, endM), sub: [several ? `Track ${row.route}` : null, FAMILY[row.family] ?? row.family].filter(Boolean).join(' · '),
      facts: [here, nearby],
    };
  });

  const charts = tracks.map((id) => {
    const own = pieces.filter((piece) => piece.track === id).sort((a, b) => a.startM - b.startM);
    // Only listed stretches are published with their geometry. The rest are drawn through the centres of their neighbours.
    own.forEach((piece, i) => {
      if (piece.latLngs) return;
      const before = own[i - 1] && piece.startM - own[i - 1].endM < 1 ? own[i - 1].centre : null;
      const after = own[i + 1] && own[i + 1].startM - piece.endM < 1 ? own[i + 1].centre : null;
      const start = before ? between(before, piece.centre) : after ? beyond(between(piece.centre, after), piece.centre) : piece.centre;
      const end = after ? between(piece.centre, after) : before ? beyond(between(before, piece.centre), piece.centre) : piece.centre;
      piece.latLngs = [start, piece.centre, end];
    });
    return {
      id, name: several ? `Track ${id}` : '', pieces: own, lengthM: Math.max(...own.map((piece) => piece.endM)),
      marks: marks.filter((mark) => String(mark.track ?? id) === id && Number.isFinite(mark.atM)),
    };
  });

  return {
    lines, charts,
    leads: pieces.filter((piece) => piece.water).map((piece) => ({ key: piece.key, latLngs: piece.latLngs, tip: `${piece.tip.split(' · ').slice(0, -1).join(' · ')} · next to mapped flood water` })),
    marks: marks.filter((mark) => mark.latLng),
    ticks: [[0, '0%'], [0.5, '50%'], [1, '100%']],
    scale: 'How much more of each 500 m stretch changed than the track around it',
    rule: {
      min: 0.05, max: 0.95, step: 0.05, value: published,
      say: (value) => ['On the list: sections with an unusual share more than ', `${Math.round(value * 100)} percentage points`, ' above nearby track.'],
    },
    select(value) {
      const picked = pieces.filter((piece) => !piece.open && piece.value > value + 1e-9).sort((a, b) => b.value - a.value || a.rank - b.rank);
      const letters = new Map(picked.map((piece, index) => [piece.key, LETTERS[index] ?? '']));
      return {
        value, letters,
        states: new Map(pieces.map((piece) => [piece.key, piece.open ? 'open' : letters.has(piece.key) ? 'listed' : 'below'])),
        stretches: picked.map((piece) => ({ ...piece, letter: letters.get(piece.key), tip: `${letters.get(piece.key)} · ${piece.tip}`, lengthM: piece.endM - piece.startM })),
      };
    },
  };
}

/** Load the unified Türkiye replay and its documented field location. */
export async function loadTurkiyeScreen(report) {
  const marks = await report.loadFieldComparison().then(({ features }) => features.map(({ geometry, properties }) => ({
    track: 'Şekeroba',
    atM: properties.chainage_m,
    latLng: [...geometry.coordinates].reverse(),
    label: properties.label,
  }))).catch(() => []);
  return loadCaseView('data/sekeroba', { route: 'unified-route.geojson', marks });
}

/** The current list for a view, starting from the published rule. */
export const createSelection = (view) => createStore(view.select(view.rule.value));

/** The stretch a hovered piece of line belongs to, so the chart and the map can light up together. */
const stretchOf = (selection, key) => selection.stretches.find((stretch) => stretch.key === key || stretch.pieces?.has(key));

/** The score along one track: a bar per piece of line, orange where it is on the list. */
export function scoreChart(host, chart, { view, selection, hover, maxLengthM = chart.lengthM, height = 136 }) {
  const figure = el('figure', 'score');
  if (chart.name) figure.append(el('figcaption', 'score-name', `${chart.name} · ${(chart.lengthM / 1000).toFixed(1)} km`));
  const plot = el('div', 'chart-plot');
  figure.append(plot);
  host.append(figure);

  const margin = { left: 38, right: 12, top: 22, bottom: 24 };
  let lastWidth = 0;
  const light = (item) => {
    const stretch = item ? stretchOf(selection.get(), item.key) : null;
    plot.querySelectorAll('.score-bar').forEach((bar) => {
      bar.classList.toggle('is-active', Boolean(item) && (bar.dataset.key === item.key || bar.dataset.key === stretch?.key || Boolean(stretch?.pieces?.has(bar.dataset.key))));
    });
  };
  const draw = (width = lastWidth) => {
    if (width < 140) return;
    lastWidth = width;
    const { states, letters, value: threshold } = selection.get();
    const inner = width - margin.left - margin.right;
    const x = (metres) => margin.left + (metres / maxLengthM) * inner;
    const y = (value) => margin.top + (1 - value) * (height - margin.top - margin.bottom);
    const end = x(chart.lengthM);
    const listed = chart.pieces.filter((piece) => letters.has(piece.key)).length;
    const svg = svgEl('svg', {
      class: 'chart-svg score-svg', width, height, viewBox: `0 0 ${width} ${height}`, role: 'img',
      'aria-label': `${view.scale}, along ${(chart.lengthM / 1000).toFixed(1)} km of line. ${listed} lettered ${listed === 1 ? 'stretch is' : 'stretches are'} on the list.`,
    });
    for (const [value, label] of view.ticks) {
      svg.append(svgEl('line', { class: value ? 'chart-grid' : 'chart-zero', x1: margin.left, x2: end, y1: y(value), y2: y(value) }));
      svg.append(svgEl('text', { class: 'chart-tick', x: margin.left - 6, y: y(value) + 3, 'text-anchor': 'end' }, label));
    }
    const lengthKm = chart.lengthM / 1000;
    const step = [0.5, 1, 2, 5, 10].find((size) => (lengthKm / size) * 46 <= end - margin.left) ?? 10;
    for (let at = 0; at <= lengthKm + 1e-6; at += step) {
      svg.append(svgEl('text', { class: 'chart-tick', x: x(at * 1000), y: height - 6, 'text-anchor': 'middle' }, `${at % 1 ? at.toFixed(1) : at}${at === 0 ? ' km' : ''}`));
    }
    for (const piece of chart.pieces) {
      const span = x(piece.endM) - x(piece.startM);
      const gap = span > 5 ? 0.75 : 0.25;
      const barWidth = Math.max(span - gap * 2, 1);
      const state = states.get(piece.key);
      const top = state === 'open' ? y(0.07) : y(Math.max(piece.value, 0.012));
      const rect = svgEl('rect', { class: `score-bar is-${state}`, x: x(piece.startM) + gap, y: top, width: barWidth, height: y(0) - top, rx: Math.min(2, barWidth / 2), 'data-key': piece.key });
      rect.append(svgEl('title', {}, piece.tip));
      svg.append(rect);
      const letter = letters.get(piece.key);
      if (letter && (barWidth >= 7 || state === 'listed')) svg.append(svgEl('text', { class: 'score-letter', x: x(piece.startM) + span / 2, y: Math.min(top, y(threshold)) - 5, 'text-anchor': 'middle' }, letter));
      if (piece.water) svg.append(svgEl('rect', { class: 'score-water', x: x(piece.startM) + span / 2 - 3, y: y(0) + 2, width: 6, height: 5, rx: 1 }));
    }
    svg.append(svgEl('line', { class: 'chart-cutoff', x1: margin.left, x2: end, y1: y(threshold), y2: y(threshold) }));
    for (const point of chart.marks) {
      const at = x(point.atM);
      svg.append(svgEl('line', { class: 'score-mark', x1: at, x2: at, y1: margin.top - 8, y2: y(0) }));
      svg.append(svgEl('path', { class: 'score-mark-head', d: `M${at - 5} ${margin.top - 15}h10l-5 7z` }));
      const left = at > width * 0.7;
      svg.append(svgEl('text', { class: 'score-mark-label', x: at + (left ? -9 : 9), y: margin.top - 8, 'text-anchor': left ? 'end' : 'start' }, point.label));
    }
    // One wide, invisible target per bar, so narrow bars are easy to point at.
    for (const piece of chart.pieces) {
      const target = svgEl('rect', { class: 'score-target', x: x(piece.startM), y: margin.top, width: Math.max(x(piece.endM) - x(piece.startM), 1), height: y(0) - margin.top });
      target.addEventListener('pointerenter', () => hover.set({ key: piece.key, tip: piece.tip }));
      target.addEventListener('pointerleave', () => hover.set(null));
      svg.append(target);
    }
    plot.replaceChildren(svg);
    light(hover.get());
  };
  const stop = [hover.subscribe(light), selection.subscribe(() => draw())];
  const observer = new ResizeObserver(([entry]) => draw(Math.round(entry.contentRect.width)));
  observer.observe(plot);
  return () => { stop.forEach((off) => off()); observer.disconnect(); };
}

/** The key that goes with `scoreChart`, worded for this view. */
export function scoreKey(view) {
  const list = el('ul', 'key');
  const item = (className, text) => { const li = el('li'); li.append(el('span', `swatch ${className}`), text); return li; };
  list.append(item('is-outside', 'On the list'), item('is-within', 'Not on the list'), item('is-cutoff', 'Threshold'));
  const pieces = view.charts.flatMap((chart) => chart.pieces);
  if (pieces.some((piece) => piece.open)) list.append(item('is-gap', 'Too few readings to decide'));
  if (pieces.some((piece) => piece.water)) list.append(item('is-water', 'Next to mapped flood water'));
  if (view.charts.some((chart) => chart.marks.length)) list.append(item('is-mark', 'Documented damage'));
  return list;
}

/**
 * The selection rule as a sentence with a slider. Moving it changes the
 * threshold, and the chart, the map and the cards follow.
 */
export function ruleControl(view, selection) {
  const box = el('div', 'rule-control');
  const id = `rule-${Math.random().toString(36).slice(2, 8)}`;
  const label = el('label', 'rule-label', 'Selection rule');
  label.htmlFor = id;
  const sentence = el('p', 'rule-say');
  const slider = el('input', 'rule-slider');
  Object.assign(slider, { id, type: 'range', min: view.rule.min, max: view.rule.max, step: view.rule.step, value: view.rule.value });
  const result = el('p', 'rule-result');
  const reset = el('button', 'rule-reset', 'Back to the rule we used');
  reset.type = 'button';
  const tell = () => {
    const now = selection.get();
    const [before, strong, after] = view.rule.say(now.value);
    sentence.replaceChildren(before, el('strong', '', strong), after);
    const total = now.stretches.reduce((sum, stretch) => sum + stretch.lengthM, 0);
    const count = now.stretches.length;
    result.replaceChildren(el('strong', '', `${count} ${count === 1 ? 'stretch' : 'stretches'}`), count ? ` · ${(total / 1000).toFixed(1)} km to check first` : ' · nothing stands out this much');
    slider.setAttribute('aria-valuetext', strong);
    reset.hidden = Math.abs(now.value - view.rule.value) < 1e-6;
  };
  slider.addEventListener('input', () => selection.set(view.select(Math.round(Number(slider.value) * 1000) / 1000)));
  reset.addEventListener('click', () => { slider.value = view.rule.value; selection.set(view.select(view.rule.value)); });
  const stop = selection.subscribe(tell);
  tell();
  const row = el('div', 'rule-row');
  row.append(el('span', 'rule-end', 'longer list'), slider, el('span', 'rule-end', 'shorter list'));
  box.append(label, sentence, row, result, reset);
  box.stop = stop;
  return box;
}

/** Draw a view on a map: the line in white, listed stretches in orange with their letters. */
export function drawView(map, view, { selection, hover }) {
  const group = L.layerGroup().addTo(map);
  const casing = L.polyline(view.lines, { color: '#04161b', weight: 6, opacity: 0.7, interactive: false }).addTo(group);
  L.polyline(view.lines, { color: '#fff', weight: 2.5, opacity: 0.95, interactive: false }).addTo(group);
  view.leads.forEach((lead) => {
    L.polyline(lead.latLngs, { color: '#6db7e8', weight: 6, opacity: 0.95, lineCap: 'butt' }).bindTooltip(lead.tip, { sticky: true, direction: 'top' }).addTo(group);
  });
  view.marks.forEach((point) => {
    L.marker(point.latLng, {
      icon: L.divIcon({ className: 'damage-pin', html: el('span'), iconSize: [22, 22], iconAnchor: [11, 11] }), keyboard: false, interactive: false,
    }).bindTooltip(point.label, { direction: 'right', offset: [10, 0], permanent: true, className: 'damage-tooltip' }).addTo(group);
  });

  const listed = L.layerGroup().addTo(group);
  let layers = new Map();
  const light = (item) => {
    const stretch = item ? stretchOf(selection.get(), item.key) : null;
    layers.forEach((layer, key) => layer.setStyle(key === stretch?.key ? { weight: 13, color: '#ffb295' } : { weight: 8, color: '#f0764c' }));
  };
  const paint = () => {
    listed.clearLayers();
    layers = new Map();
    const { stretches } = selection.get();
    stretches.forEach((stretch) => {
      const layer = L.polyline(stretch.latLngs, { color: '#f0764c', weight: 8, opacity: 0.96, lineCap: 'butt' }).addTo(listed);
      layer.bindTooltip(stretch.tip, { sticky: true, direction: 'top' });
      layer.on('mouseover', () => hover.set({ key: stretch.key, tip: stretch.tip }));
      layer.on('mouseout', () => hover.set(null));
      layers.set(stretch.key, layer);
    });
    // Letters would pile up on a long list, so only the top of it is lettered on the map.
    stretches.slice(0, 6).forEach((stretch) => {
      L.marker(stretch.centre, {
        icon: L.divIcon({ className: 'segment-badge', html: el('span', '', stretch.letter), iconSize: [26, 26], iconAnchor: [13, 36] }),
        interactive: false, keyboard: false,
      }).addTo(listed);
    });
  };
  paint();
  const stop = [selection.subscribe(paint), hover.subscribe(light)];
  return {
    bounds: casing.getBounds(),
    boundsOf: (key) => layers.get(key)?.getBounds() ?? null,
    remove() { stop.forEach((off) => off()); group.remove(); },
  };
}

/** The top of the list as cards, kept in step with the selection rule. */
export function stretchCards(host, { selection, selected, onSelect, top = 3 }) {
  const paint = () => {
    const { stretches } = selection.get();
    if (!stretches.length) { host.replaceChildren(el('p', 'small', 'Nothing is on the list at this threshold.')); return; }
    host.replaceChildren(...stretches.slice(0, top).map((stretch) => {
      const card = el('button', 'segment-card is-stretch');
      card.type = 'button';
      card.setAttribute('aria-pressed', String(selected.get() === stretch.key));
      const facts = el('span', 'segment-evidence');
      stretch.facts.forEach((fact) => facts.append(el('span', '', fact)));
      card.append(el('span', 'segment-id', stretch.letter), el('span', 'segment-range', stretch.range), el('span', 'segment-extent', stretch.sub), facts);
      card.addEventListener('click', () => onSelect(selected.get() === stretch.key ? null : stretch));
      return card;
    }));
  };
  paint();
  const stop = [selection.subscribe(() => { selected.set(null); paint(); }), selected.subscribe(paint)];
  return () => stop.forEach((off) => off());
}

/** Every listed stretch as a table. */
export function stretchTable(stretches) {
  const table = el('table', 'stretch-table');
  const head = el('tr');
  ['', 'Where', 'What stood out', 'Here', 'Nearby'].forEach((label) => { const th = el('th', '', label); th.scope = 'col'; head.append(th); });
  const thead = el('thead'); thead.append(head);
  const body = el('tbody');
  for (const stretch of stretches) {
    const row = el('tr');
    const first = el('th', '', stretch.letter); first.scope = 'row';
    row.append(first, el('td', '', stretch.range), el('td', '', stretch.sub), el('td', '', stretch.facts[0]), el('td', '', stretch.facts[1] ?? ''));
    body.append(row);
  }
  table.append(thead, body);
  return table;
}

/** Tracks worth a chart: long ones, and any with something on the published list. */
export function mainCharts(view) {
  const { letters } = view.select(view.rule.value);
  return view.charts.filter((chart) => chart.pieces.length >= 4 || chart.pieces.some((piece) => letters.has(piece.key)));
}
