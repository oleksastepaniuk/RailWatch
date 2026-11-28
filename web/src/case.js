import L from 'leaflet';
import { createStore, el } from './charts.js';
import { calmMap, quietScrollZoom, satelliteTiles } from './map-kit.js';
import { createSelection, drawView, loadCaseView, mainCharts, ruleControl, scoreChart, scoreKey, stretchCards, stretchTable } from './viewer.js';

/** Documented damage for a page, written as `track:metres:lat:lon:label` in `data-mark`. */
function marksFrom(text) {
  return (text ?? '').split('|').filter(Boolean).map((part) => {
    const [track, atM, lat, lon, label] = part.split(':');
    return { track, atM: Number(atM), latLng: [Number(lat), Number(lon)], label };
  });
}

/**
 * The screening section of an example page: the selection rule with its
 * slider, the list on a satellite map, the score along the line and the top
 * of the list as cards, all linked.
 */
export async function initCase(root = document.querySelector('[data-case]')) {
  if (!root) return;
  const view = await loadCaseView(root.dataset.case, { route: root.dataset.route, anchors: root.dataset.anchors, marks: marksFrom(root.dataset.mark) });
  const selection = createSelection(view);
  const hover = createStore(null);
  const selected = createStore(null);

  const host = root.querySelector('#case-map');
  const map = L.map(host, { ...calmMap, zoomSnap: 0.25, maxZoom: 17 });
  satelliteTiles().addTo(map);
  quietScrollZoom(map);
  const drawn = drawView(map, view, { selection, hover });
  const fit = () => map.fitBounds(drawn.bounds.pad(0.08));
  fit();
  new ResizeObserver(() => map.invalidateSize()).observe(host);

  const onSelect = (stretch) => {
    selected.set(stretch?.key ?? null);
    const bounds = stretch ? drawn.boundsOf(stretch.key) : null;
    if (bounds) map.flyToBounds(bounds.pad(2.2), { maxZoom: 15.5, duration: 0.6 }); else fit();
  };

  root.querySelector('#case-rule').replaceChildren(ruleControl(view, selection));

  const chartHost = root.querySelector('#case-score');
  const charts = mainCharts(view);
  const maxLengthM = Math.max(...charts.map((chart) => chart.lengthM));
  chartHost.replaceChildren(scoreKey(view));
  charts.forEach((chart) => scoreChart(chartHost, chart, { view, selection, hover, maxLengthM }));
  const skipped = view.charts.length - charts.length;
  if (skipped > 0) chartHost.append(el('p', 'small', `${skipped} short side ${skipped === 1 ? 'track is' : 'tracks are'} not drawn. Nothing on ${skipped === 1 ? 'it' : 'them'} stood out.`));

  const readout = root.querySelector('#case-readout');
  const idle = readout.textContent;
  hover.subscribe((item) => { readout.textContent = item?.tip ?? idle; });

  stretchCards(root.querySelector('#case-stretches'), { selection, selected, onSelect, top: Number(root.dataset.top) || 3 });
  const all = root.querySelector('#case-all');
  if (all) {
    const fill = () => {
      const { stretches } = selection.get();
      all.hidden = stretches.length <= (Number(root.dataset.top) || 3);
      all.querySelector('summary').textContent = `All ${stretches.length} stretches on the list`;
      all.querySelector('.table-scroll').replaceChildren(stretchTable(stretches));
    };
    selection.subscribe(fill);
    fill();
  }
  root.querySelectorAll('[data-water-key]').forEach((node) => { node.hidden = view.leads.length === 0; });
}
