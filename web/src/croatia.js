import L from 'leaflet';
import {
  createStore, el, evidenceTitle, formatBand, formatKm, formatValue, ruleStrip, setChainageOffset,
} from './charts.js';
import { CHAINAGE_OFFSET_M, RULE } from './croatia-data.js';
import { dataTable, evidenceTabs } from './inspector.js';
import { calmMap, labelTiles, quietScrollZoom, satelliteTiles, whenNear } from './map-kit.js';

const LABELS = (tracks) => tracks.map((id) => `T${id}`);
const RAIL_CREDIT = 'Railway <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>';

const range = (values, digits = 2) => {
  const low = Math.min(...values).toFixed(digits);
  const high = Math.max(...values).toFixed(digits);
  return low === high ? low : `${low}–${high}`;
};

function tabs(tracks) {
  const [a, b] = tracks;
  return [
    {
      id: 'phase',
      label: 'Phase',
      heading: 'Sentinel-1 phase displacement',
      dates: `Track ${a} · 24–30 December 2020 · Track ${b} · 17 December 2020–4 January 2021`,
      text: 'Phase measures the difference in line-of-sight ground motion between two points 500 m apart, to a fraction of a centimetre. It needs coherence of 0.30 or higher at both points, so the line breaks where the radar signal was too inconsistent. Readings beyond the band and above 0.5 cm in both views drive the proposed check.',
      panels: [`Track ${a} phase`, `Track ${b} phase`],
      chart: () => ({ cutoff: RULE.minimumCm, cutoffLabel: 'rule minimum 0.5 cm' }),
    },
    {
      id: 'coherence',
      label: 'Coherence',
      heading: 'Sentinel-1 coherence',
      dates: 'Same Sentinel-1 pairs · ten controls per view',
      text: 'Coherence says how consistently the radar signal matches between two passes. It qualifies the phase measurement and does not enter the rule. Below 0.30 there is no phase reading, which is the case over the river and at the Kupa bridge.',
      panels: [`Track ${a} coherence`, `Track ${b} coherence`],
      chart: () => ({ cutoff: RULE.coherenceFloor, cutoffLabel: 'phase needs 0.30' }),
    },
    {
      id: 'tracking',
      label: 'Tracking',
      heading: 'Sentinel-1 radar image tracking',
      dates: `Track ${a} · 24–30 December 2020 · Track ${b} · 23 December 2020–4 January 2021 · correlation cutoff 0.60`,
      text: 'Projected VV images measure the difference between two map-plane image shifts, in metres. The 480 m matching window recovered 87 of 138 positions on Track 146 and 98 on Track 124. Tracking gave context and did not enter the rule. Native range and azimuth tracking is still pending for this corridor.',
      panels: [`Track ${a} tracking, 480 m window`, `Track ${b} tracking, 480 m window`, `Track ${a} tracking, 320 m window`, `Track ${b} tracking, 320 m window`],
    },
    {
      id: 'brightness',
      label: 'Brightness',
      heading: 'Sentinel-1 radar brightness change',
      dates: 'Same dates as image tracking · ten controls',
      text: 'VV and VH show how much the radar return changed around the railway. Brightness responds to surface disturbance, and also to moisture and vegetation. The original phase-only pilot used these readings as context. Track 124 VV brightness change later drove the highest-ranked section in the shared replay.',
      panels: [`Track ${a} VV`, `Track ${a} VH`, `Track ${b} VV`, `Track ${b} VH`],
    },
    {
      id: 'context',
      label: 'Shaking, terrain',
      heading: 'Modelled shaking and terrain',
      dates: 'USGS ShakeMap · terrain slope at each sampled position',
      text: 'The railway was screened where the modelled shaking reached MMI 7.5 or more. The proposed stretch is neither where the modelled shaking peaks nor on the steepest ground.',
      panels: ['Modelled shaking', 'Terrain slope'],
    },
  ];
}

function drawRoute(map, report, { interactive = false } = {}) {
  L.polyline(report.route, { className: 'route-casing', interactive: false }).addTo(map);
  const line = L.polyline(report.route, { className: 'route-assessed', interactive: false }).addTo(map);
  const segmentLayers = new Map();
  for (const segment of report.segments) {
    const latLngs = segment.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
    segmentLayers.set(segment.properties.id, L.polyline(latLngs, {
      className: 'route-segment', interactive, bubblingMouseEvents: false,
    }).addTo(map));
  }
  return { line, segmentLayers };
}

function bridgeMarker(map, bridge, { direction = 'right', detail = true } = {}) {
  const marker = L.marker(bridge.latLng, {
    icon: L.divIcon({ className: 'crossing-marker', html: '<span></span>', iconSize: [22, 22], iconAnchor: [11, 11] }),
    title: bridge.label, keyboard: false,
  }).addTo(map);
  const note = el('div', 'crossing-note');
  note.append(el('strong', '', bridge.label));
  if (detail) note.append(el('span', '', `km ${formatKm(bridge.chainage_m)} · documented damage, not flagged`));
  marker.bindTooltip(note, {
    permanent: true, direction, offset: [direction === 'left' ? -14 : 14, 0], className: 'crossing-tooltip',
  });
  return marker;
}

function segmentChip(map, segment, side = 'left') {
  const { id, start_m: start, end_m: end } = segment.properties;
  const [lng, lat] = segment.geometry.coordinates[Math.floor(segment.geometry.coordinates.length / 2)];
  const chip = el('div', 'place-chip');
  chip.append(el('b', '', id), el('span', '', `km ${formatKm(start)}–${formatKm(end)}`));
  return L.marker([lat, lng], {
    icon: L.divIcon({ className: `place-chip-host is-${side}`, html: chip, iconSize: [0, 0] }),
    interactive: false, keyboard: false,
  }).addTo(map);
}

function heroMap(host, report) {
  const map = L.map(host, {
    zoomControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false,
    keyboard: false, touchZoom: false, zoomSnap: 0.1, attributionControl: true,
  });
  satelliteTiles().addTo(map);
  map.attributionControl.setPrefix(false);
  map.attributionControl.addAttribution(RAIL_CREDIT);
  const { line } = drawRoute(map, report);
  report.segments.forEach((segment) => segmentChip(map, segment, 'left'));
  if (report.bridge) bridgeMarker(map, report.bridge, { detail: false });
  const fit = () => map.fitBounds(line.getBounds().pad(0.08));
  fit();
  new ResizeObserver(() => { map.invalidateSize(); fit(); }).observe(host);
}

function routeMap(host, report, { cursor, pin, selected }) {
  const map = L.map(host, { ...calmMap, zoomSnap: 0.25, minZoom: 10, maxZoom: 17 });
  quietScrollZoom(map);
  satelliteTiles().addTo(map);
  labelTiles(map, 420).addTo(map);
  map.attributionControl.setPrefix(false);
  map.attributionControl.addAttribution(RAIL_CREDIT);
  const { line, segmentLayers } = drawRoute(map, report, { interactive: true });

  report.segments.forEach((segment) => {
    const { id } = segment.properties;
    const layer = segmentLayers.get(id);
    const badge = L.marker(layer.getBounds().getCenter(), {
      icon: L.divIcon({ className: 'segment-badge', html: el('span', '', id), iconSize: [26, 26], iconAnchor: [-12, 13] }),
      keyboard: false,
    }).addTo(map);
    const choose = () => selected.set(selected.get() === id ? null : id);
    layer.on('click', choose);
    badge.on('click', choose);
  });
  if (report.bridge) bridgeMarker(map, report.bridge, { direction: 'left' });

  for (const anchor of report.anchors) {
    const at = anchor.chainage_m;
    L.circleMarker(anchor.latLng, { radius: 6, className: 'route-sample-hit', bubblingMouseEvents: false })
      .on('mouseover', () => cursor.set(at))
      .on('mouseout', () => cursor.set(pin.get()))
      .on('click', () => { pin.set(pin.get() === at ? null : at); cursor.set(pin.get() ?? at); })
      .addTo(map);
  }
  const here = L.circleMarker([0, 0], { radius: 9, className: 'route-cursor', interactive: false });
  cursor.subscribe((at) => {
    const anchor = at === null ? null : report.anchors[at / 100];
    if (!anchor) { here.remove(); return; }
    here.setLatLng(anchor.latLng).addTo(map);
  });

  const home = line.getBounds().pad(0.08);
  map.fitBounds(home);
  selected.subscribe((id) => {
    segmentLayers.forEach((layer, key) => layer.getElement()?.classList.toggle('is-selected', key === id));
    map.flyToBounds(id ? segmentLayers.get(id).getBounds().pad(4) : home, { duration: 0.6 });
  });
}

function segmentCards(host, report, selected) {
  const cards = report.segments.map(({ properties }) => {
    const { id, start_m: start, end_m: end, length_m: length, positions, first, last } = properties;
    const card = el('button', 'segment-card');
    card.type = 'button';
    card.setAttribute('aria-pressed', 'false');
    card.append(
      el('span', 'segment-id', id),
      el('span', 'segment-range', `km ${formatKm(start)}–${formatKm(end)}`),
      el('span', 'segment-extent', `${length} m between the first and last of ${positions} consecutive positions`),
    );
    const evidence = el('span', 'segment-evidence');
    report.drivers.forEach((panel) => {
      const values = panel.points.slice(first, last + 1).map((p) => p.event);
      evidence.append(el('span', '', `Track ${panel.track} ${range(values)} cm`));
    });
    const controls = report.drivers.flatMap((panel) => panel.points.slice(first, last + 1).map((p) => p.controls));
    evidence.append(el('span', '', `${range(controls, 0)} controls`));
    card.append(evidence);
    card.addEventListener('click', () => selected.set(selected.get() === id ? null : id));
    selected.subscribe((current) => card.setAttribute('aria-pressed', String(current === id)));
    return card;
  });
  host.replaceChildren(...cards);
}

function phaseState(point, coherence) {
  if (point.event === null) {
    return coherence.event !== null && coherence.event < RULE.coherenceFloor
      ? `no reading, coherence ${coherence.event.toFixed(2)}`
      : 'no reading';
  }
  if (point.upper === null) return `${formatValue({ metric: 'phase' }, point.event)}, too few controls for a band`;
  return null;
}

function positionReadout(host, report, { rows, cursor }) {
  const idle = host.innerHTML;
  cursor.subscribe((at) => {
    if (at === null) { host.innerHTML = idle; return; }
    const index = at / 100;
    const row = rows[index];
    const segment = report.segments.find(({ properties: s }) => at >= s.start_m && at <= s.end_m);
    const atBridge = report.bridge && report.bridge.chainage_m === at;
    const head = el('div', 'readout-head');
    head.append(el('span', 'readout-km', `km ${formatKm(at)}`));
    head.append(el('span', `readout-tag${segment ? ' is-segment' : ''}`,
      segment ? `Segment ${segment.properties.id}` : atBridge ? 'Kupa railway bridge' : 'Outside the proposed segment'));
    const list = el('dl', 'readout-list');
    report.drivers.forEach((panel) => {
      const point = panel.points[index];
      const coherence = report.panels.get(`Track ${panel.track} coherence`).points[index];
      const line = el('div', point.flagged ? 'is-outside' : '');
      line.append(el('dt', '', evidenceTitle(panel)));
      const value = el('dd');
      const missing = phaseState(point, coherence);
      if (missing) value.append(missing);
      else value.append(el('strong', '', formatValue(panel, point.event)), ` band ${formatBand(panel, point)}`);
      line.append(value);
      list.append(line);
    });
    const minor = report.drivers.filter((panel) => panel.points[index].minor).length;
    let verdict = `${row.hits} of ${report.drivers.length} views beyond the band and at least ${RULE.minimumCm} cm.`;
    if (row.selected) verdict += ' Part of a run of three or more.';
    else if (row.hits === report.drivers.length) verdict += ' The run is shorter than three positions.';
    else if (minor) verdict += ` ${minor === 1 ? 'One view is' : 'Both views are'} beyond the band but under ${RULE.minimumCm} cm.`;
    host.replaceChildren(head, list, el('p', 'readout-verdict', verdict));
  });
}

function fieldCheck(section, report) {
  const { bridge } = report;
  if (!bridge) return;
  const [segment] = report.segments;
  const quiet = { cursor: createStore(bridge.chainage_m), pin: createStore(bridge.chainage_m), selected: createStore(null) };
  ruleStrip(section.querySelector('#field-strip'), {
    drivers: report.drivers, labels: LABELS(report.tracks), segments: report.segments, lengthM: report.lengthM,
    crossing: bridge.chainage_m, crossingLabel: 'Documented bridge damage', interactive: false,
    rule: { votes: report.drivers.length, run: RULE.run }, ruleLabel: 'Both', startLabel: 'SE end', ...quiet,
  });

  const rowsAt = report.drivers.map((panel) => {
    const coherence = report.panels.get(`Track ${panel.track} coherence`).points[bridge.index];
    const point = panel.points[bridge.index];
    const tr = el('tr');
    const th = el('th', '', `Track ${panel.track}`);
    th.scope = 'row';
    tr.append(th, el('td', '', coherence.event === null ? '—' : coherence.event.toFixed(2)),
      el('td', '', point.event === null ? 'No reading' : formatValue(panel, point.event)));
    return tr;
  });
  section.querySelector('#field-table tbody').replaceChildren(...rowsAt);
  section.querySelector('#field-table caption').textContent = `At the bridge, km ${formatKm(bridge.chainage_m)}`;

  const unread = report.anchors.filter((a) => report.drivers.every((panel) => panel.points[a.index].event === null)).length;
  section.querySelectorAll('[data-unread]').forEach((node) => {
    node.textContent = `${unread} of ${report.anchors.length} positions`;
  });

  whenNear(section, () => {
    const map = L.map(section.querySelector('#field-map'), { ...calmMap, zoomSnap: 0.25, minZoom: 11, maxZoom: 17 });
    quietScrollZoom(map);
    satelliteTiles().addTo(map);
    labelTiles(map, 420).addTo(map);
    map.attributionControl.setPrefix(false);
    map.attributionControl.addAttribution(RAIL_CREDIT);
    drawRoute(map, report);
    segmentChip(map, segment, 'left');
    bridgeMarker(map, bridge);
    const first = report.anchors[segment.properties.first].latLng;
    const last = report.anchors[segment.properties.last].latLng;
    map.fitBounds(L.latLngBounds([bridge.latLng, first, last]).pad(0.6));
  }, '400px');
}

export function initCroatia(report) {
  setChainageOffset(CHAINAGE_OFFSET_M);
  const stores = { cursor: createStore(null), pin: createStore(null), selected: createStore(null) };
  const shared = { segments: report.segments, lengthM: report.lengthM, ...stores };

  const hero = document.querySelector('#hero-map');
  if (hero) heroMap(hero, report);
  routeMap(document.querySelector('#route-map'), report, stores);
  segmentCards(document.querySelector('#segment-list'), report, stores.selected);
  const strip = ruleStrip(document.querySelector('#rule-strip'), {
    drivers: report.drivers, labels: LABELS(report.tracks), ...shared,
    rule: { votes: report.drivers.length, run: RULE.run }, ruleLabel: 'Both', startLabel: 'SE end',
  });
  positionReadout(document.querySelector('#position-readout'), report, { rows: strip.rows, cursor: stores.cursor });
  evidenceTabs(document.querySelector('#evidence'), report.panels, shared, tabs(report.tracks));
  fieldCheck(document.querySelector('#field'), report);
}
