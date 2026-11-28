import L from 'leaflet';
import { createStore, el } from './charts.js';
import { baseTiles, calmMap, labelTiles, quietScrollZoom, satelliteTiles } from './map-kit.js';
import { createSelection, drawView, loadCaseView, mainCharts, ruleControl, scoreChart, scoreKey } from './viewer.js';

const MONITOR = 'https://tey-33.github.io/railwatch/';
/** Photos from each event, all from Wikimedia Commons under free licences. */
const PHOTOS = {
  tr: {
    alt: "İslahiye seen from the air after the 6 February 2023 earthquake, with collapsed buildings along the streets.",
    credit: "İslahiye after the earthquake, February 2023. Photo: Orhan Erkılıç (VOA), public domain",
    page: "https://commons.wikimedia.org/wiki/File:Aerial_View_of_Islahiye_after_the_7.8_magnitude_earthquake_in_Turkey.jpg"
  },
  hr: {
    alt: "A damaged building in Petrinja after the 29 December 2020 earthquake, with its roof collapsed.",
    credit: "Petrinja after the earthquake, December 2020. Photo: Slavica Gostić, CC BY-SA 4.0",
    page: "https://commons.wikimedia.org/wiki/File:2020_Petrinja_earthquake_03.jpg"
  },
  gr: {
    alt: "Larissa railway station, on the line RailWatch checked.",
    credit: "Larissa railway station, on the checked line (2010). Photo: KARDO.FAMILY, CC BY 3.0",
    page: "https://commons.wikimedia.org/wiki/File:%CE%A3%CE%99%CE%94%CE%97%CE%A1._%CE%A3%CE%A4%CE%91%CE%98%CE%9C%CE%9F%CE%A3_%CE%9B%CE%91%CE%A1%CE%99%CE%A3%CE%91%CE%A3_16-12-2010_-_panoramio.jpg"
  },
  daniel: {
    alt: "Drone view of the Thessaly plain under flood water after Storm Daniel, near Palamas.",
    credit: "Flooded plain near Palamas, Thessaly, September 2023. Photo: Makis Theodorou, CC BY-SA 3.0",
    page: "https://commons.wikimedia.org/wiki/File:Greece_Storm_Daniel_DJI_0188.jpg"
  },
  de: {
    alt: "The destroyed railway along the Ahr at Dernau, a month after the flood, with debris over the track.",
    credit: "The railway at Dernau, 14 August 2021. Photo: GerritR, CC BY-SA 4.0",
    page: "https://commons.wikimedia.org/wiki/File:Dernau_nach_der_Hochwasserkatastrophe,_Blick_flussaufw%C3%A4rts_am_14._August_2021.jpg"
  }
};
const KIND = { quake: 'Earthquake', flood: 'Flood' };

/**
 * The real events RailWatch has been run on. Each has a page on this site.
 * `load` returns the example's view for the shared viewer.
 */
const EXAMPLES = [
  {
    id: 'tr', kind: 'quake', chip: 'Türkiye', title: 'Türkiye', when: '6 February 2023', where: 'near Türkoğlu',
    story: 'Two earthquakes in one day, magnitude 7.8 and 7.5.',
    facts: [['4.4 km', 'of line checked'], ['4 sections', 'for imagery review, 1.95 km'], ['Documented overlap', 'photographed track damage falls in section C', 'is-hit']],
    latLng: [37.2705, 36.7833], side: 'left', href: './turkiye.html', thumb: 'thumb-tr',
    alt: 'Satellite view of the line in Türkiye with shortlisted sections marked',
    load: ({ screen }) => screen,
  },
  {
    id: 'hr', kind: 'quake', chip: 'Croatia', title: 'Croatia', when: '29 December 2020', where: 'Sisak',
    story: 'A magnitude 6.4 earthquake damaged the railway bridge over the Kupa.',
    facts: [['13.7 km', 'of line checked'], ['4 stretches', 'to look at first, 2.0 km'], ['Found', 'the damaged bridge is inside stretch A', 'is-hit']],
    latLng: [45.4835, 16.379], side: 'right', href: './croatia.html', thumb: 'thumb-hr',
    alt: 'Satellite view of the railway crossing the river Kupa at Sisak, with stretch A in orange',
    load: () => loadCaseView('petrinja', { route: 'screened-track.geojson', marks: [{ track: '1', atM: 6690, latLng: [45.473697, 16.380594], label: 'Damaged bridge' }] }),
  },
  {
    id: 'gr', kind: 'quake', chip: 'Greece · earthquake', title: 'Greece', when: '3 March 2021', where: 'Larissa, Thessaly',
    story: 'The ground moved most to the west of the railway. The line itself stayed quiet.',
    facts: [['5.6 km', 'of line checked'], ['1 stretch', 'to look at, 500 m'], ['No record', 'nothing was documented on the ground to compare with', 'is-open']],
    latLng: [39.6216, 22.4108], side: 'right', shift: -15, href: './greece.html', thumb: 'thumb-gr',
    alt: 'Satellite view of the railway through Larissa with stretch A in orange',
    load: () => loadCaseView('thessaly', { route: 'screened-rail.geojson' }),
  },
  {
    id: 'daniel', kind: 'flood', chip: 'Greece · flood', title: 'Greece', when: 'September 2023', where: 'Thessaly plain, Storm Daniel',
    story: 'Storm Daniel put the Thessaly plain under water.',
    facts: [['66.5 km', 'of track checked'], ['15 stretches', 'to look at first, 7.5 km'], ['Not confirmed', 'washed-out track is reported near Domokos, without exact places', 'is-open']],
    latLng: [39.2815, 22.2539], side: 'left', shift: 15, href: './storm-daniel.html', thumb: 'thumb-daniel',
    alt: 'Satellite view of the railway across the fields of the Thessaly plain, with stretch A in orange',
    load: () => loadCaseView('daniel', { anchors: 'evidence/anchors.csv' }),
  },
  {
    id: 'de', kind: 'flood', chip: 'Germany', title: 'Germany', when: '14–15 July 2021', where: 'Ahr valley',
    story: 'A flash flood destroyed long parts of the railway along the river Ahr.',
    facts: [['18.6 km', 'of line checked'], ['15 stretches', 'to look at first, 7.5 km'], ['Partly confirmed', 'one stretch lies in the area mapped as flooded from the air', 'is-part']],
    latLng: [50.534, 7.08], side: 'right', href: './ahr-valley.html', thumb: 'thumb-de',
    alt: 'Satellite view of the railway in the Ahr valley with stretch A in orange',
    load: () => loadCaseView('ahr', { route: 'corridor.geojson' }),
  },
];

/** Railways on the team's live monitor, used when its list cannot be read. */
const MONITORED_FALLBACK = [
  { id: 'gr-thessaly-larissa', name: 'Larissa railways, Thessaly', place: 'Thessaly, Greece', center: [22.42, 39.64], lengthKm: 269.3 },
  { id: 'de-eisenach-4478a', name: 'Thüringer Bahn', place: 'Eisenach, Germany', center: [10.24063, 50.99388], lengthKm: 59.9 },
  { id: 'ua-kyiv-oblast-75384', name: 'Kyiv–Fastiv line near Boiarka', place: 'Kyiv Oblast, Ukraine', center: [30.305, 50.322], lengthKm: 59.9 },
];

const english = (value) => (typeof value === 'string' ? value : value?.en ?? '');

function passDate(latest) {
  const match = /_(\d{4})(\d{2})(\d{2})$/.exec(latest ?? '');
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** Read the monitor's public site list, keeping only well-formed entries. */
async function loadMonitored() {
  try {
    const response = await fetch(`${MONITOR}data/sites/index.json`, { signal: AbortSignal.timeout(6000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const { sites } = await response.json();
    const clean = (Array.isArray(sites) ? sites : [])
      .filter((site) => /^[a-z0-9-]{3,60}$/.test(site.id ?? '') && site.status === 'ready'
        && Array.isArray(site.center) && site.center.every(Number.isFinite) && english(site.name))
      .map((site) => ({
        id: site.id, name: english(site.name), place: english(site.place), center: site.center,
        lengthKm: Number.isFinite(site.lengthKm) ? site.lengthKm : null, latest: passDate(site.latest),
      }));
    if (!clean.length) throw new Error('empty list');
    return { sites: clean.sort((a, b) => (b.lengthKm ?? 0) - (a.lengthKm ?? 0)), live: true };
  } catch (error) {
    console.warn(`RailWatch monitor list unavailable (${error.message})`);
    return { sites: MONITORED_FALLBACK, live: false };
  }
}

function monitorRow(site) {
  const row = el('div', 'place-card is-monitor');
  row.dataset.place = site.id;
  const detail = [site.place, site.lengthKm ? `${Math.round(site.lengthKm)} km` : null, site.latest ? `latest pass ${site.latest}` : null]
    .filter(Boolean).join(' · ');
  row.append(el('strong', 'place-title', site.name), el('span', 'place-event', detail));
  return row;
}

/** The list of railways watched between disasters, refreshed from the monitor when it answers. */
export async function initMonitorList(host = document.querySelector('#place-monitor')) {
  if (!host) return;
  const { sites, live } = await loadMonitored();
  host.replaceChildren(...sites.map(monitorRow));
  const note = document.querySelector('#place-monitor-note');
  if (note) {
    note.textContent = live
      ? 'The list is refreshed from the RailWatch monitor on each visit.'
      : 'The list could not be refreshed just now. These are the railways watched on 28 November 2026.';
  }
}

/**
 * The examples as one viewer. A pin or a chip picks an example. The map flies
 * to its railway, and the panel shows the same facts, chart and selection
 * rule for every one of them.
 */
export function initExamples({ screen }, section = document.querySelector('#examples')) {
  if (!section) return;
  const chips = section.querySelector('#example-tabs');
  const panel = section.querySelector('#example-panel');
  const host = section.querySelector('#places-map');
  const chosen = createStore(EXAMPLES[0].id);
  const loaded = new Map();
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** One loaded example: its view and the stores its chart, map and slider share. */
  const open = (example) => {
    if (!loaded.has(example.id)) {
      loaded.set(example.id, example.load({ screen }).then((view) => ({ view, selection: createSelection(view), hover: createStore(null) })));
    }
    return loaded.get(example.id);
  };

  // ---- map
  const map = L.map(host, { ...calmMap, zoomSnap: 0.25, minZoom: 3, maxZoom: 17 });
  quietScrollZoom(map);
  map.attributionControl.setPrefix(false);
  // The overview only carries pins, so it sits on the light basemap. A chosen example switches to the satellite picture.
  const base = baseTiles({ paper: true }).addTo(map);
  const labels = labelTiles(map, 420, { paper: true }).addTo(map);
  const satellite = satelliteTiles();
  const pins = new Map();
  const overview = L.latLngBounds(EXAMPLES.map((example) => example.latLng));
  const fitOverview = (animate = false) => map.flyToBounds(overview, { paddingTopLeft: [70, 46], paddingBottomRight: [70, 46], animate: animate && !calm, duration: 1.1 });
  for (const example of EXAMPLES) {
    const label = el('span', 'pin-label');
    if (example.shift) label.style.setProperty('--dy', `${example.shift}px`);
    label.append(el('strong', '', example.chip), el('small', '', `${KIND[example.kind]} · ${example.when.split(' ').at(-1)}`));
    const html = el('span', 'pin-body');
    html.append(el('span', 'pin-dot'), label);
    const marker = L.marker(example.latLng, {
      icon: L.divIcon({ className: `place-pin is-${example.kind} label-${example.side}`, html, iconSize: [26, 26], iconAnchor: [13, 13] }),
      title: `${example.chip}: show this example`, alt: example.chip, riseOnHover: true,
    }).addTo(map);
    marker.on('click', () => choose(example.id, true));
    marker.on('keypress', (event) => { if (event.originalEvent.key === 'Enter') choose(example.id, true); });
    pins.set(example.id, marker);
  }
  fitOverview();
  // The panel beside the map sets its height, so the overview is fitted again whenever that changes.
  new ResizeObserver(() => { map.invalidateSize(); if (!section.classList.contains('is-detail')) fitOverview(); }).observe(host);

  const back = el('button', 'map-back', '← All four countries');
  back.type = 'button';
  back.hidden = true;
  host.parentElement.append(back);

  let drawn = null;
  let drawing = 0;
  // The example whose line the map shows, or null on the overview.
  let shown = null;
  const showOverview = () => {
    drawing += 1;
    drawn?.remove();
    drawn = null;
    shown = null;
    section.classList.remove('is-detail');
    if (map.hasLayer(satellite)) map.removeLayer(satellite);
    base.addTo(map);
    labels.addTo(map);
    back.hidden = true;
    fitOverview(true);
  };
  const showDetail = async (example, { instant = false } = {}) => {
    const turn = (drawing += 1);
    const { view, selection, hover } = await open(example);
    if (turn !== drawing) return;
    drawn?.remove();
    section.classList.add('is-detail');
    if (map.hasLayer(base)) map.removeLayer(base);
    if (map.hasLayer(labels)) map.removeLayer(labels);
    satellite.addTo(map);
    drawn = drawView(map, view, { selection, hover });
    shown = example.id;
    back.hidden = false;
    if (instant) map.fitBounds(drawn.bounds.pad(0.12), { animate: false });
    else map.flyToBounds(drawn.bounds.pad(0.12), { animate: !calm, duration: 1.3 });
  };
  back.addEventListener('click', showOverview);

  // ---- chips
  const buttons = new Map(EXAMPLES.map((example) => {
    const button = el('button', `chip is-${example.kind}`, example.chip);
    button.type = 'button';
    button.addEventListener('click', () => choose(example.id, true));
    return [example.id, button];
  }));
  chips.replaceChildren(...buttons.values());
  chips.setAttribute('role', 'group');
  chips.setAttribute('aria-label', 'Examples');

  // ---- panel
  let cleanup = [];
  const render = (example) => {
    cleanup.forEach((stop) => stop());
    cleanup = [];
    const photo = PHOTOS[example.id];
    const shot = el('figure', 'example-photo');
    const image = el('img', 'example-shot');
    Object.assign(image, { src: new URL(`${import.meta.env.BASE_URL}gallery/photos/${example.id}.jpg`, document.baseURI).href, alt: photo.alt, width: 640, height: 480, loading: 'lazy' });
    const credit = el('figcaption', '');
    const link = el('a', '', photo.credit);
    Object.assign(link, { href: photo.page, rel: 'noopener' });
    credit.append(link);
    shot.append(image, credit);
    const eyebrow = el('p', 'eyebrow');
    eyebrow.append(el('span', `kind is-${example.kind}`, KIND[example.kind]), ` ${example.when} · ${example.where}`);
    const facts = el('dl', 'example-facts');
    example.facts.forEach(([value, text, tone]) => {
      const item = el('div', tone ?? '');
      item.append(el('dd', '', value), el('dt', '', text));
      facts.append(item);
    });
    const evidence = el('section', 'example-evidence');
    const chartHost = el('div', 'example-chart');
    const readout = el('p', 'example-readout small', 'Point at a bar to read it.');
    const ruleHost = el('div');
    evidence.append(el('h4', '', 'Satellite evidence'), chartHost, readout, ruleHost);
    const actions = el('p', 'example-actions');
    const go = el('a', 'button', 'Open the full example →');
    go.href = example.href;
    actions.append(go);
    const text = el('div', 'example-text');
    text.append(eyebrow, el('h3', '', example.title), el('p', 'example-story', example.story));
    const head = el('div', 'example-head');
    head.append(text, shot);
    panel.replaceChildren(head, facts, evidence, actions);

    open(example).then(({ view, selection, hover }) => {
      if (chosen.get() !== example.id) return;
      const charts = mainCharts(view);
      const first = selection.get().stretches[0];
      const chart = charts.find((item) => item.pieces.some((piece) => piece.key === first?.key || first?.pieces?.has(piece.key))) ?? charts[0];
      chartHost.replaceChildren(el('p', 'small', `${view.scale}.`), scoreKey(view));
      cleanup.push(scoreChart(chartHost, chart, { view, selection, hover }));
      if (view.charts.length > 1) chartHost.append(el('p', 'small', `${chart.name} of ${view.charts.length} is drawn here. The full example shows them all.`));
      const idle = readout.textContent;
      cleanup.push(hover.subscribe((item) => { readout.textContent = item?.tip ?? idle; }));
      const control = ruleControl(view, selection);
      cleanup.push(control.stop);
      ruleHost.replaceChildren(control);
    }).catch((error) => {
      chartHost.replaceChildren(el('p', 'small', 'The measurements for this example could not be loaded just now.'));
      console.warn(error.message);
    });
  };

  function choose(id, zoom) {
    chosen.set(id);
    if (zoom) showDetail(EXAMPLES.find((example) => example.id === id));
  }
  const reflect = (id) => {
    buttons.forEach((button, key) => button.setAttribute('aria-pressed', String(key === id)));
    pins.forEach((marker, key) => marker.getElement()?.classList.toggle('is-selected', key === id));
    render(EXAMPLES.find((example) => example.id === id));
  };
  chosen.subscribe(reflect);
  reflect(chosen.get());
  // Every example opens on its own railway, the first one included. "All four countries" goes back to the overview.
  showDetail(EXAMPLES.find((example) => example.id === chosen.get()), { instant: true });
}
