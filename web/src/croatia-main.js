import { initSteppers } from './tabs.js';
import './base.js';
import { initCase } from './case.js';
import { loadCroatiaReport } from './croatia-data.js';
import { initCroatia } from './croatia.js';

async function start() {
  document.documentElement.classList.add('has-js');
  // The shared-rule list and the first version's briefing load independently.
  initCase().catch((error) => console.warn(error.message));
  initCroatia(await loadCroatiaReport());
}

// The page stays readable as a static report if its datasets fail to load.
start().catch((error) => {
  document.documentElement.classList.add('data-failed');
  console.warn(error.message);
});

initSteppers();
