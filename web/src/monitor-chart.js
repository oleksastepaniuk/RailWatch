import { el, svgEl } from './charts.js';

const LIVE = 'https://tey-33.github.io/railwatch/data/sites/gr-thessaly-larissa/catalog.json';
const THRESHOLD_CM = 1;

const day = (text) => new Date(Date.UTC(Number(text.slice(0, 4)), Number(text.slice(4, 6)) - 1, Number(text.slice(6, 8))));
const short = (date) => date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Passes of one line from the monitor's catalog, in the snapshot's shape. */
function fromCatalog(catalog, line) {
  return (Array.isArray(catalog.pairs) ? catalog.pairs : [])
    .map(({ id }) => ({ id, ...(catalog.summaries?.[id]?.[line] ?? {}) }))
    .filter((pass) => /^\d{8}_\d{8}$/.test(pass.id ?? '') && Number.isFinite(pass.maxDiff) && Number.isFinite(pass.flagged))
    .map((pass) => ({ id: pass.id, maxDiff: pass.maxDiff, flagged: pass.flagged }));
}

function draw(host, passes) {
  const top = Math.max(2, Math.ceil(Math.max(...passes.map((pass) => pass.maxDiff))));
  const height = 176;
  const margin = { left: 34, right: 8, top: 10, bottom: 24 };
  const root = svgEl('svg', {
    class: 'pass-svg', height, role: 'img',
    'aria-label': `Largest 500 metre difference in each of ${passes.length} Sentinel-1 passes. `
      + `${passes.filter((pass) => pass.flagged > 0).length} passes had flagged positions.`,
  });
  host.replaceChildren(root);
  const render = (width) => {
    if (!width) return;
    root.setAttribute('width', width);
    root.setAttribute('viewBox', `0 0 ${width} ${height}`);
    root.replaceChildren();
    const inner = width - margin.left - margin.right;
    const y = (value) => margin.top + (1 - value / top) * (height - margin.top - margin.bottom);
    for (let tick = 0; tick <= top; tick += top > 4 ? 2 : 1) {
      root.append(svgEl('line', { class: 'chart-grid', x1: margin.left, x2: width - margin.right, y1: y(tick), y2: y(tick) }));
      root.append(svgEl('text', { class: 'chart-tick', x: margin.left - 6, y: y(tick) + 3, 'text-anchor': 'end' }, `${tick}`));
    }
    root.append(svgEl('text', { class: 'chart-unit', x: 0, y: margin.top + 3 }, 'cm'));
    const step = inner / passes.length;
    const bar = Math.max(4, Math.min(26, step - 4));
    let month = null;
    passes.forEach((pass, index) => {
      const end = day(pass.id.slice(9));
      const x = margin.left + step * index + (step - bar) / 2;
      const rect = svgEl('rect', {
        class: `pass-bar${pass.flagged > 0 ? ' is-flagged' : ''}`, x, y: y(pass.maxDiff), width: bar,
        height: Math.max(1, y(0) - y(pass.maxDiff)), rx: 2,
      });
      rect.append(svgEl('title', {}, `${short(day(pass.id))} to ${short(end)}: largest difference ${pass.maxDiff.toFixed(2)} cm, `
        + `${pass.flagged} position${pass.flagged === 1 ? '' : 's'} flagged`));
      root.append(rect);
      const name = end.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
      if (name !== month) {
        month = name;
        root.append(svgEl('text', { class: 'chart-tick', x, y: height - 7 }, name));
      }
    });
    root.append(svgEl('line', { class: 'chart-cutoff', x1: margin.left, x2: width - margin.right, y1: y(THRESHOLD_CM), y2: y(THRESHOLD_CM) }));
    root.append(svgEl('text', { class: 'chart-cutoff-label', x: width - margin.right, y: y(THRESHOLD_CM) - 5, 'text-anchor': 'end' }, '1 cm threshold'));
  };
  new ResizeObserver(([entry]) => render(Math.round(entry.contentRect.width))).observe(host);
}

/**
 * One railway between earthquakes: the largest 500 m difference in every pass.
 * Starts from the copy saved with the site, then refreshes from the monitor.
 */
export async function initMonitorChart(figure = document.querySelector('#pass-chart')) {
  if (!figure) return;
  const host = figure.querySelector('.pass-plot');
  const note = figure.querySelector('[data-pass-note]');
  const response = await fetch(new URL(`${import.meta.env.BASE_URL}data/monitor/larissa-passes.json`, document.baseURI));
  if (!response.ok) throw new Error(`Monitor snapshot could not load (HTTP ${response.status})`);
  const saved = await response.json();
  const show = (passes, label) => {
    draw(host, passes);
    const latest = passes.at(-1);
    const flagged = passes.filter((pass) => pass.flagged > 0).length;
    note.replaceChildren(
      el('strong', '', `${passes.length} passes, ${short(day(passes[0].id))} to ${short(day(latest.id.slice(9)))}.`),
      ` ${flagged} of them had positions flagged. ${label}`,
    );
  };
  show(saved.passes, `Saved copy of ${saved.snapshot}.`);
  try {
    const live = await fetch(LIVE, { signal: AbortSignal.timeout(6000) });
    if (!live.ok) throw new Error(`HTTP ${live.status}`);
    const passes = fromCatalog(await live.json(), saved.line);
    if (passes.length >= saved.passes.length) show(passes, 'Refreshed just now.');
  } catch (error) {
    console.warn(`RailWatch monitor passes not refreshed (${error.message})`);
  }
}
