import { initSteppers } from './tabs.js';
import './base.js';
import { loadInspectorReport } from './inspector-data.js';
import { initCase } from './case.js';
import { initInspector } from './inspector.js';
import { initRegionalMap } from './regional-map.js';

const catalogUrl = new URL(
  `${import.meta.env.BASE_URL}data/catalog/railwatch_damage_catalog.geojson`, document.baseURI,
);

async function start() {
  document.documentElement.classList.add('has-js');
  const report = await loadInspectorReport();
  initInspector(report);
  await Promise.all([initCase(), initRegionalMap(report, catalogUrl)]);
}

// The page stays readable as a static report if its datasets fail to load.
start().catch((error) => {
  document.documentElement.classList.add('data-failed');
  console.warn(error.message);
});

initSteppers();
