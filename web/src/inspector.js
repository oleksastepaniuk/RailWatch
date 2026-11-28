import L from 'leaflet';
import {
  createStore, el, evidenceTitle, formatBand, formatKm, formatValue, panelChart, ruleStrip,
} from './charts.js';
import { baseTiles, calmMap, labelTiles, quietScrollZoom } from './map-kit.js';

const DRIVERS = ['Track 21 range', 'Track 21 azimuth', 'Track 21 VH'];
const DRIVER_LABELS = ['Range', 'Azimuth', 'VH'];

const TABS = [
  {
    id: 'offsets',
    label: 'Radar offsets',
    heading: 'Sentinel-1 radar offset tracking',
    dates: 'Track 14 · 28 January–9 February 2023 · Track 21 · 29 January–10 February 2023',
    text: 'Range measures shifts along the radar viewing direction. Azimuth measures shifts along the satellite’s flight direction. Each reading is a signed difference between two image matches 500 m apart. Range incorporates local ERA5 and solid Earth tide corrections. Track 14 has ten control pairs and Track 21 has nine.',
    panels: ['Track 21 range', 'Track 21 azimuth', 'Track 14 range', 'Track 14 azimuth'],
  },
  {
    id: 'brightness',
    label: 'Radar brightness',
    heading: 'Sentinel-1 radar brightness change',
    dates: 'Same Sentinel-1 event dates · ten controls',
    text: 'Median absolute change in radar return over a 500 m railway section. Track 21 VH exceeded its band at 20 of 45 positions, and Track 21 VV at four. Track 14 stayed within its upper bands. Brightness can respond to vegetation, moisture and surface disturbance.',
    panels: ['Track 21 VH', 'Track 21 VV', 'Track 14 VH', 'Track 14 VV'],
  },
  {
    id: 'coherence',
    label: 'Phase consistency',
    heading: 'Sentinel-1 phase consistency',
    dates: 'Same Sentinel-1 event dates · ten controls per track',
    text: 'Coherence fell below its historical band at 26 of 45 positions on Track 14 and 44 of 45 on Track 21. This broad decline shows where phase-based displacement is likely unreliable. Coherence was outside the original Track 21 rule. Track 14 coherence loss drove the crossing section in the shared replay.',
    panels: ['Track 21 coherence', 'Track 14 coherence'],
  },
  {
    id: 'optical',
    label: 'Optical tracking',
    heading: 'Sentinel-2 optical tracking',
    dates: '25 January–9 February 2023',
    text: 'Horizontal motion difference between points 500 m apart. The two matching window sizes both exceed their bands at km 0.2. The optical result did not drive the inspection rule. Each band uses 8–10 usable controls.',
    panels: ['Optical 320 m', 'Optical 480 m'],
  },
];

function lineLatLngs(feature) {
  return feature.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
}

function routeMap(host, report, { cursor, pin, selected }) {
  const { manifest, localRoute, segments, samples, imageUrl } = report;
  const map = L.map(host, { ...calmMap, zoomSnap: 0.25, minZoom: 11, maxZoom: 16 });
  quietScrollZoom(map);
  baseTiles().addTo(map);
  L.imageOverlay(imageUrl, manifest.imagery.leaflet_bounds, {
    alt: 'Sentinel-2 true colour image of the Şekeroba corridor, 25 January 2023',
  }).addTo(map);
  labelTiles(map, 420).addTo(map);
  map.attributionControl.setPrefix(false);
  map.attributionControl.addAttribution(
    `${manifest.imagery.credit} · Railway <a href="${manifest.credits.rail_license}">ODbL</a>`,
  );

  const byRole = Object.fromEntries(localRoute.features.map((f) => [f.properties.role, f]));
  L.polyline(lineLatLngs(byRole.railway_context), { className: 'route-context', interactive: false }).addTo(map);
  L.polyline(lineLatLngs(byRole.assessed_railway), { className: 'route-casing', interactive: false }).addTo(map);
  const assessed = L.polyline(lineLatLngs(byRole.assessed_railway), { className: 'route-assessed', interactive: false }).addTo(map);

  const segmentLayers = new Map();
  segments.features.forEach((feature, index) => {
    const { id } = feature.properties;
    const line = L.polyline(lineLatLngs(feature), { className: 'route-segment', bubblingMouseEvents: false }).addTo(map);
    const middle = line.getBounds().getCenter();
    // Badges alternate sides so neighbouring segments stay readable.
    const badge = L.marker(middle, {
      icon: L.divIcon({
        className: 'segment-badge', html: el('span', '', id), iconSize: [26, 26], iconAnchor: [index % 2 ? -12 : 38, 13],
      }),
      keyboard: false,
    }).addTo(map);
    const choose = () => selected.set(selected.get() === id ? null : id);
    line.on('click', choose);
    badge.on('click', choose);
    segmentLayers.set(id, line);
  });

  for (const feature of samples.features) {
    const [lng, lat] = feature.geometry.coordinates;
    const at = feature.properties.chainage_m;
    L.circleMarker([lat, lng], { radius: 7, className: 'route-sample-hit', bubblingMouseEvents: false })
      .on('mouseover', () => cursor.set(at))
      .on('mouseout', () => cursor.set(pin.get()))
      .on('click', () => { pin.set(pin.get() === at ? null : at); cursor.set(pin.get() ?? at); })
      .addTo(map);
  }

  const here = L.circleMarker([0, 0], { radius: 9, className: 'route-cursor', interactive: false });
  const positions = new Map(samples.features.map((f) => [f.properties.chainage_m, [f.geometry.coordinates[1], f.geometry.coordinates[0]]]));
  cursor.subscribe((at) => {
    const latLng = at === null ? null : positions.get(at);
    if (!latLng) { here.remove(); return; }
    here.setLatLng(latLng).addTo(map);
  });

  const home = assessed.getBounds().pad(0.12);
  map.fitBounds(home);
  selected.subscribe((id) => {
    segmentLayers.forEach((line, key) => line.getElement()?.classList.toggle('is-selected', key === id));
    map.flyToBounds(id ? segmentLayers.get(id).getBounds().pad(1.1) : home, { duration: 0.6 });
  });
  return map;
}

function segmentCards(host, segments, selected) {
  const cards = segments.features.map(({ properties }) => {
    const { id, start_m: start, end_m: end, length_m: length, positions, exceedances } = properties;
    const card = el('button', 'segment-card');
    card.type = 'button';
    card.setAttribute('aria-pressed', 'false');
    card.append(
      el('span', 'segment-id', id),
      el('span', 'segment-range', `km ${formatKm(start)}–${formatKm(end)}`),
      el('span', 'segment-extent', `${length} m · ${positions} consecutive positions`),
    );
    const evidence = el('span', 'segment-evidence');
    evidence.append(...Object.entries(exceedances).map(([key, n]) => el('span', '', `${key} ${n}/${positions}`)));
    card.append(evidence);
    card.addEventListener('click', () => selected.set(selected.get() === id ? null : id));
    selected.subscribe((current) => card.setAttribute('aria-pressed', String(current === id)));
    return card;
  });
  host.replaceChildren(...cards);
}

function positionReadout(host, { drivers, rows, segments, cursor }) {
  const idle = host.innerHTML;
  cursor.subscribe((at) => {
    if (at === null) { host.innerHTML = idle; return; }
    const index = rows.findIndex((row) => row.chainage_m === at);
    const row = rows[index];
    const segment = segments.features.find(({ properties: s }) => at >= s.start_m && at <= s.end_m);
    const head = el('div', 'readout-head');
    head.append(el('span', 'readout-km', `km ${formatKm(at)}`));
    head.append(el('span', `readout-tag${segment ? ' is-segment' : ''}`, segment ? `Segment ${segment.properties.id}` : 'Outside proposed segments'));
    const list = el('dl', 'readout-list');
    drivers.forEach((panel, i) => {
      const point = panel.points[index];
      const line = el('div', point.flagged ? 'is-outside' : '');
      line.append(el('dt', '', evidenceTitle(panel)));
      const value = el('dd');
      value.append(el('strong', '', formatValue(panel, point.event)), ` band ${formatBand(panel, point)}`);
      line.append(value);
      list.append(line);
    });
    const verdict = el('p', 'readout-verdict',
      `${row.hits} of 3 measurements outside their band.`
      + (row.selected ? ' Part of a run of three or more.' : row.hits >= 2 ? ' The run is shorter than three positions.' : ''));
    host.replaceChildren(head, list, verdict);
  });
}

export function dataTable(host, panels) {
  const table = el('table', 'data-table');
  const head = el('tr');
  head.append(el('th', '', 'km'));
  panels.forEach((panel) => { const th = el('th', '', evidenceTitle(panel)); th.scope = 'col'; head.append(th); });
  const thead = el('thead');
  thead.append(head);
  const body = el('tbody');
  panels[0].points.forEach((_, i) => {
    const tr = el('tr');
    const th = el('th', '', formatKm(panels[0].points[i].chainage_m));
    th.scope = 'row';
    tr.append(th);
    for (const panel of panels) {
      const point = panel.points[i];
      const td = el('td', point.flagged ? 'is-outside' : '');
      td.append(el('strong', '', point.event === null ? '—' : formatValue(panel, point.event)));
      td.append(el('span', '', point.event === null || point.lower === null ? '' : ` ${formatBand(panel, point)}`));
      tr.append(td);
    }
    body.append(tr);
  });
  table.append(thead, body);
  host.replaceChildren(table);
}

export function evidenceTabs(host, panelsByTitle, shared, tabs = TABS) {
  const tablist = host.querySelector('[role="tablist"]');
  const body = host.querySelector('.evidence-body');
  const tableHost = host.querySelector('.evidence-table');
  let dispose = [];

  function show(tab) {
    dispose.forEach((off) => off());
    const panels = tab.panels.map((title) => panelsByTitle.get(title));
    const intro = el('div', 'evidence-intro');
    intro.append(el('h4', '', tab.heading), el('p', 'evidence-dates', tab.dates), el('p', '', tab.text));
    const stack = el('div', 'chart-stack');
    dispose = panels.map((panel) => {
      const chart = el('div');
      stack.append(chart);
      return panelChart(chart, panel, { ...shared, ...(tab.chart?.(panel) ?? {}) });
    });
    body.replaceChildren(intro, stack);
    body.setAttribute('aria-labelledby', `tab-${tab.id}`);
    dataTable(tableHost, panels);
    tablist.querySelectorAll('[role="tab"]').forEach((button) => {
      const active = button.id === `tab-${tab.id}`;
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
    });
  }

  tabs.forEach((tab, index) => {
    const button = el('button', '', tab.label);
    button.type = 'button';
    button.id = `tab-${tab.id}`;
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-controls', 'evidence-body');
    button.addEventListener('click', () => show(tab));
    button.addEventListener('keydown', (event) => {
      const move = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!move) return;
      const next = tabs[(index + move + tabs.length) % tabs.length];
      show(next);
      tablist.querySelector(`#tab-${next.id}`).focus();
    });
    tablist.append(button);
  });
  show(tabs[0]);
}

function fieldComparison(report, { drivers, lengthM, segments }) {
  const section = document.querySelector('#field');
  let started = false;
  const start = async () => {
    if (started) return;
    started = true;
    const field = await report.loadFieldComparison();
    const [crossing] = field.features;
    const at = crossing.properties.chainage_m;
    const [lng, lat] = crossing.geometry.coordinates;
    const quiet = { cursor: createStore(at), pin: createStore(at), selected: createStore(crossing.properties.segment_id) };

    ruleStrip(section.querySelector('#field-strip'), {
      drivers, labels: DRIVER_LABELS, segments: segments.features, lengthM, crossing: at, interactive: false, ...quiet,
    });

    const index = drivers[0].points.findIndex((p) => p.chainage_m === at);
    const names = ['Range difference', 'Azimuth difference', 'VH brightness change'];
    const rows = drivers.map((panel, i) => {
      const point = panel.points[index];
      const tr = el('tr');
      const th = el('th', '', names[i]);
      th.scope = 'row';
      tr.append(th, el('td', 'is-outside', formatValue(panel, point.event)), el('td', '', formatBand(panel, point)));
      return tr;
    });
    section.querySelector('#field-table tbody').replaceChildren(...rows);

    const { manifest, localRoute } = report;
    const map = L.map(section.querySelector('#field-map'), { ...calmMap, zoomSnap: 0.25, minZoom: 12, maxZoom: 16 });
    quietScrollZoom(map);
    baseTiles().addTo(map);
    L.imageOverlay(report.imageUrl, manifest.imagery.leaflet_bounds).addTo(map);
    map.attributionControl.setPrefix(false);
    map.attributionControl.addAttribution(manifest.imagery.credit);
    const assessed = localRoute.features.find((f) => f.properties.role === 'assessed_railway');
    L.polyline(lineLatLngs(assessed), { className: 'route-casing', interactive: false }).addTo(map);
    L.polyline(lineLatLngs(assessed), { className: 'route-assessed', interactive: false }).addTo(map);
    const own = segments.features.find((f) => f.properties.id === crossing.properties.segment_id);
    L.polyline(lineLatLngs(own), { className: 'route-segment is-selected', interactive: false }).addTo(map);
    const marker = L.marker([lat, lng], {
      icon: L.divIcon({ className: 'crossing-marker', html: '<span></span>', iconSize: [22, 22], iconAnchor: [11, 11] }),
      title: crossing.properties.label,
    }).addTo(map);
    const note = el('div', 'crossing-note');
    note.append(el('strong', '', crossing.properties.label), el('span', '', `km ${formatKm(at)} · ${crossing.properties.figure}`));
    marker.bindTooltip(note, { permanent: true, direction: 'right', offset: [14, 0], className: 'crossing-tooltip' });
    map.setView([lat, lng], 14.5);
  };
  const observer = new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting)) { observer.disconnect(); start().catch((error) => console.warn(error.message)); }
  }, { rootMargin: '400px' });
  observer.observe(section);
}

/** The corridor's evidence shaped for the charts. Needs no page elements. */
export function corridorContext(report) {
  const panels = new Map(report.evidence.panels.map((panel) => [panel.title, panel]));
  const drivers = DRIVERS.map((title) => panels.get(title));
  const lengthM = Math.max(...drivers[0].points.map((p) => p.chainage_m));
  return { panels, drivers, labels: DRIVER_LABELS, lengthM };
}

/** Restate the documented crossing's readings wherever the overview quotes them. */
export async function initCrossingFacts(report, { panels, drivers }) {
  const nodes = document.querySelectorAll('[data-crossing-panel]');
  if (!nodes.length) return;
  const field = await report.loadFieldComparison();
  const at = field.features[0].properties.chainage_m;
  const index = drivers[0].points.findIndex((p) => p.chainage_m === at);
  nodes.forEach((node) => {
    const panel = panels.get(node.dataset.crossingPanel);
    const point = panel?.points[index];
    if (!point) return;
    node.replaceChildren(el('strong', '', formatValue(panel, point.event)), `band ${formatBand(panel, point)}`);
  });
}

export function initInspector(report) {
  const context = corridorContext(report);
  const { panels: panelsByTitle, drivers, lengthM } = context;
  const stores = { cursor: createStore(null), pin: createStore(null), selected: createStore(null) };
  const shared = { segments: report.segments.features, lengthM, ...stores };

  const hero = document.querySelector('#hero-strip');
  if (hero) {
    ruleStrip(hero, {
      drivers, labels: DRIVER_LABELS, segments: report.segments.features, lengthM, interactive: false,
      cursor: createStore(null), pin: createStore(null), selected: createStore(null),
    });
  }

  routeMap(document.querySelector('#route-map'), report, stores);
  segmentCards(document.querySelector('#segment-list'), report.segments, stores.selected);
  const strip = ruleStrip(document.querySelector('#rule-strip'), { drivers, labels: DRIVER_LABELS, ...shared });
  positionReadout(document.querySelector('#position-readout'), {
    drivers, rows: strip.rows, segments: report.segments, cursor: stores.cursor,
  });
  evidenceTabs(document.querySelector('#evidence'), panelsByTitle, shared);
  fieldComparison(report, { drivers, lengthM, segments: report.segments });
  return context;
}
