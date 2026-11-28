import './base.js';
import { loadInspectorReport } from './inspector-data.js';
import { initBaseline, initImplementation } from './implementation.js';
import { corridorContext, initCrossingFacts } from './inspector.js';
import { initMonitorChart } from './monitor-chart.js';
import { initExamples, initMonitorList } from './places.js';
import { initSectionTabs, initSteppers } from './tabs.js';
import { initTour } from './tour.js';
import { loadTurkiyeScreen } from './viewer.js';

// Sections that have moved keep their old links.
const MOVED = { '#footprint': './turkiye.html#footprint', '#inspection': './turkiye.html#inspection', '#field': './turkiye.html#field', '#places': '#examples' };
const moved = MOVED[window.location.hash];
if (moved) window.location.replace(moved);

async function start() {
  document.documentElement.classList.add('has-js');
  initSteppers();
  initSectionTabs();
  // The Türkiye example feeds the viewer, the walkthrough and the step demonstrations.
  const corridor = loadInspectorReport().then((report) => ({ report, context: corridorContext(report) }));
  const screen = corridor.then(({ report }) => loadTurkiyeScreen(report));
  initExamples({ screen });
  initMonitorList().catch((error) => console.warn(error.message));
  initMonitorChart().catch((error) => console.warn(error.message));
  const { report, context } = await corridor;
  initImplementation(report, context, screen);
  initTour(context, await screen);
  initBaseline(report, context);
  await initCrossingFacts(report, context);
}

// The page stays readable as a static report if its datasets fail to load.
start().catch((error) => {
  document.documentElement.classList.add('data-failed');
  console.warn(error.message);
});
