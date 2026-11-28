import { createStore, el, panelChart } from './charts.js';
import { createSelection, scoreChart, scoreKey } from './viewer.js';

const MEASUREMENTS = [
  ['Track 14 coherence', 'Track 14 · radar coherence'],
  ['Track 21 range', 'Track 21 · 500 m range difference'],
  ['Track 21 VH', 'Radar brightness change (VH) · Track 21'],
];

export function initTour({ panels, lengthM }, view) {
  const plots = document.querySelector('#tour-plots');
  const strip = document.querySelector('#tour-strip');
  if (!plots || !strip) return;
  const shared = { segments: [], lengthM, cursor: createStore(null), pin: createStore(null), selected: createStore(null) };
  plots.replaceChildren(...MEASUREMENTS.map(([title, plain]) => {
    const host = el('div');
    panelChart(host, { ...panels.get(title), title: plain }, { ...shared, height: 100 });
    return host;
  }));
  const selection = createSelection(view);
  strip.replaceChildren(scoreKey(view));
  scoreChart(strip, view.charts[0], { view, selection, hover: createStore(null) });
}
