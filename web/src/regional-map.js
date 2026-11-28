import L from 'leaflet';
import { el } from './charts.js';
import { baseTiles, calmMap, labelTiles, quietScrollZoom } from './map-kit.js';
import { CATALOG_EN } from './catalog-en.js';

/** Field record groups. Colours pass the all-pairs colour-vision check on the dark map. */
const GROUPS = [
  { id: 'damage', label: 'Damage', color: '#e24d8b', labels: ['damage', 'minor_damage', 'damage_unverified'] },
  { id: 'ground', label: 'Ground failure', color: '#d28e05', labels: ['ground_failure', 'ground_failure_near_rail'] },
  { id: 'clear', label: 'No damage', color: '#338ced', labels: ['no_damage'] },
  { id: 'unreported', label: 'Visited, condition not reported', color: '#8fa5a8', labels: ['visited_no_info'] },
  { id: 'candidate', label: 'Fault crossing, no damage documented', color: '#ffffff', labels: ['candidate'] },
];
const GROUP_OF = new Map(GROUPS.flatMap((group) => group.labels.map((label) => [label, group])));

const LABEL_TEXT = {
  damage: 'Damage',
  minor_damage: 'Minor damage',
  damage_unverified: 'Damage reported, unverified',
  ground_failure: 'Ground failure',
  ground_failure_near_rail: 'Ground failure near the railway',
  no_damage: 'No damage',
  visited_no_info: 'Visited, condition not reported',
  candidate: 'Fault crossing, no damage documented',
};

const SHAKING = { 6: '#17474d', 7: '#22777a', 8: '#3db3a6' };
const EPICENTRES = [
  { name: 'Pazarcık M7.8', time: '01:17 UTC', at: [37.226, 37.014] },
  { name: 'Elbistan M7.5', time: '10:24 UTC', at: [38.011, 37.196] },
];
const HOME = [[36.0, 35.75], [38.95, 39.0]];

const words = (text) => text.replace(/_/g, ' ');
const sentence = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const isRailway = (properties) => properties.asset_type.startsWith('railway');

function linked(text) {
  const fragment = document.createDocumentFragment();
  for (const part of text.split(/(https?:\/\/\S+)/)) {
    if (/^https?:\/\//.test(part)) {
      const link = el('a', '', new URL(part).hostname.replace(/^www\./, ''));
      link.href = part;
      link.rel = 'noopener';
      fragment.append(link);
    } else if (part) {
      fragment.append(part);
    }
  }
  return fragment;
}

function recordCard(properties) {
  const english = CATALOG_EN[properties.id] ?? {};
  const group = GROUP_OF.get(properties.label);
  const card = el('article', 'record');

  const top = el('p', 'record-kicker');
  const key = el('span', `record-key is-${group.id}`);
  top.append(key, `${LABEL_TEXT[properties.label] ?? words(properties.label)} · ${sentence(words(properties.asset_type))}`);
  card.append(top, el('h3', '', english.site ?? properties.site_name), el('p', 'record-text', english.description ?? properties.description));

  const facts = el('dl', 'record-facts');
  const fact = (term, value) => {
    if (!value) return;
    const row = el('div');
    const dd = el('dd');
    dd.append(value);
    row.append(el('dt', '', term), dd);
    facts.append(row);
  };
  fact('Cause', properties.cause && properties.cause !== 'none' ? sentence(properties.cause.split(';').map(words).join(', ')) : '');
  fact('Event', properties.event_name);
  fact('Observed', properties.observed_date);
  const located = properties.lat === null || properties.lat === ''
    ? ''
    : `${Number(properties.lat).toFixed(4)}° N, ${Number(properties.lon).toFixed(4)}° E`
      + (properties.coord_uncertainty_m ? ` · ±${Number(properties.coord_uncertainty_m).toLocaleString('en')} m` : '');
  fact('Position', [located, sentence(words(properties.coord_quality))].filter(Boolean).join(' · '));
  const note = english.note ?? (properties.lang === 'en' ? properties.coord_note : '');
  fact('Note', note);
  const photos = english.photos ?? (properties.lang === 'en' ? properties.photo_refs : '');
  if (photos) fact('Figures', linked(photos));
  if (properties.sources) {
    const list = document.createDocumentFragment();
    properties.sources.split(' | ').forEach((source, index) => {
      if (index) list.append(' · ');
      list.append(linked(source));
    });
    fact('Sources', list);
  }
  fact('Record', properties.id);
  card.append(facts);
  return card;
}

export async function initRegionalMap(report, catalogUrl) {
  const section = document.querySelector('#footprint');
  const map = L.map(section.querySelector('#regional-map'), {
    ...calmMap, preferCanvas: true, zoomSnap: 0.25, minZoom: 5, maxZoom: 15,
  });
  quietScrollZoom(map);
  baseTiles().addTo(map);
  labelTiles(map, 330).addTo(map);
  map.attributionControl.setPrefix(false);
  map.attributionControl.addAttribution('Shaking <a href="https://earthquake.usgs.gov/earthquakes/eventpage/us6000jllz/shakemap">USGS ShakeMap</a>');
  map.fitBounds(HOME);

  // The shaking cells are drawn opaque and the whole pane is faded, so
  // neighbouring cells meet without seams.
  const pane = (name, zIndex, opacity) => {
    const node = map.createPane(name);
    node.style.zIndex = zIndex;
    if (opacity) node.style.opacity = opacity;
    return L.canvas({ pane: name, tolerance: 6 });
  };
  const shakingCanvas = pane('shaking', 310, 0.62);
  const railCanvas = pane('rail', 320);
  const recordCanvas = pane('records', 450);

  const shaking = L.geoJSON(report.shaking, {
    renderer: shakingCanvas, interactive: false,
    style: (feature) => {
      const color = SHAKING[Math.min(8, feature.properties.mmi_class)];
      return { color, weight: 1, fillColor: color, fillOpacity: 1 };
    },
  }).addTo(map);
  const rail = L.geoJSON(report.regionalRail, {
    renderer: railCanvas, interactive: false, style: { color: '#f1f6f5', weight: 1.1, opacity: 0.8 },
  }).addTo(map);
  // Thin lines read as a network when zoomed out and as a single track up close.
  map.on('zoomend', () => rail.setStyle({ weight: map.getZoom() >= 10 ? 2.2 : 1.1 }));

  const footprintFeature = report.localRoute.features.find((f) => f.properties.role === 'satellite_assessment_footprint');
  const footprint = L.geoJSON(footprintFeature, {
    interactive: false, style: { color: '#f0764c', weight: 2, fillColor: '#f0764c', fillOpacity: 0.18 },
  }).addTo(map);
  const flag = el('a', '', 'Şekeroba corridor');
  flag.href = '#inspection';
  L.marker(footprint.getBounds().getCenter(), {
    icon: L.divIcon({ className: 'footprint-flag', html: flag, iconSize: [0, 0] }), keyboard: false,
  }).addTo(map);

  for (const quake of EPICENTRES) {
    L.marker(quake.at, {
      icon: L.divIcon({ className: 'epicentre', html: el('span'), iconSize: [18, 18], iconAnchor: [9, 9] }), keyboard: false,
    }).bindTooltip(`${quake.name} · ${quake.time} · USGS epicentre`, { direction: 'top', offset: [0, -8] }).addTo(map);
  }

  const response = await fetch(catalogUrl);
  if (!response.ok) throw new Error(`RailWatch catalog could not load (HTTP ${response.status})`);
  const catalog = await response.json();
  const records = L.layerGroup().addTo(map);
  const halo = L.circleMarker([0, 0], { radius: 13, className: 'record-halo', interactive: false, renderer: L.svg() });
  const detail = section.querySelector('#record-detail');
  const idle = detail.innerHTML;

  const select = (feature, latLng) => {
    detail.replaceChildren(recordCard(feature.properties));
    if (latLng) halo.setLatLng(latLng).addTo(map); else halo.remove();
  };

  const entries = catalog.features.filter((feature) => feature.geometry).map((feature) => {
    const { properties, geometry } = feature;
    const group = GROUP_OF.get(properties.label) ?? GROUPS[0];
    const railway = isRailway(properties);
    const name = CATALOG_EN[properties.id]?.site ?? properties.site_name;
    let layer;
    if (geometry.type === 'Point') {
      const [lng, lat] = geometry.coordinates;
      const hollow = group.id === 'candidate';
      layer = L.circleMarker([lat, lng], {
        renderer: recordCanvas,
        radius: railway ? 6.5 : group.id === 'unreported' ? 3.5 : 4.5,
        color: railway || hollow ? '#ffffff' : '#051317',
        weight: railway || hollow ? 2 : 1.2,
        fillColor: group.color,
        fillOpacity: hollow ? 0 : group.id === 'unreported' ? 0.7 : 1,
      });
      layer.on('click', () => select(feature, layer.getLatLng()));
    } else {
      layer = L.polyline(geometry.coordinates.map(([lng, lat]) => [lat, lng]), {
        renderer: recordCanvas, color: group.color, weight: 4, opacity: 0.9,
      });
      layer.on('click', (event) => select(feature, event.latlng));
    }
    layer.bindTooltip(name, { direction: 'top', offset: [0, -6] });
    return { layer, group, railway };
  });

  const active = new Set(GROUPS.map((group) => group.id));
  let railwayOnly = false;
  const count = section.querySelector('#record-count');
  const refresh = () => {
    let shown = 0;
    for (const entry of entries) {
      const visible = active.has(entry.group.id) && (!railwayOnly || entry.railway);
      if (visible) { records.addLayer(entry.layer); shown += 1; } else records.removeLayer(entry.layer);
    }
    // Railway records sit above the denser lifeline points.
    entries.filter((entry) => entry.railway && records.hasLayer(entry.layer)).forEach((entry) => entry.layer.bringToFront());
    count.textContent = `${shown} of ${catalog.features.length} records on the map`;
  };

  const filters = section.querySelector('#record-filters');
  const chips = GROUPS.map((group) => {
    const total = catalog.features.filter((feature) => GROUP_OF.get(feature.properties.label) === group).length;
    const chip = el('button', 'chip');
    chip.type = 'button';
    chip.setAttribute('aria-pressed', 'true');
    chip.append(el('span', `record-key is-${group.id}`), `${group.label} `, el('span', 'chip-count', String(total)));
    chip.addEventListener('click', () => {
      const on = !active.has(group.id);
      if (on) active.add(group.id); else active.delete(group.id);
      chip.setAttribute('aria-pressed', String(on));
      refresh();
    });
    return chip;
  });
  filters.replaceChildren(...chips);

  const railwayToggle = section.querySelector('#railway-only');
  railwayToggle.addEventListener('change', () => { railwayOnly = railwayToggle.checked; refresh(); });
  const layerToggle = (id, layer) => {
    const input = section.querySelector(id);
    input.addEventListener('change', () => { if (input.checked) layer.addTo(map); else layer.remove(); });
  };
  layerToggle('#layer-shaking', shaking);
  layerToggle('#layer-rail', rail);
  layerToggle('#layer-records', records);

  section.querySelector('#zoom-corridor').addEventListener('click', () => {
    map.flyToBounds(footprint.getBounds().pad(3), { duration: 0.8 });
  });
  section.querySelector('#zoom-home').addEventListener('click', () => {
    map.flyToBounds(HOME, { duration: 0.8 });
    detail.innerHTML = idle;
    halo.remove();
  });
  refresh();
}
