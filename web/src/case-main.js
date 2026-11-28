import './base.js';
import { initCase } from './case.js';
import { initCaseEvidence } from './case-evidence.js';

document.documentElement.classList.add('has-js');

// The page stays readable as a static report if its tables fail to load.
initCaseEvidence().catch((error) => console.warn(error.message));
initCase().catch((error) => {
  document.documentElement.classList.add('data-failed');
  console.warn(error.message);
});
