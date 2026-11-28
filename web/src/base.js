// Fonts and styles shared by every page of the site.
import '@fontsource-variable/archivo/wdth.css';
import '@fontsource/archivo-narrow/600.css';
import '@fontsource/archivo-narrow/700.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import 'leaflet/dist/leaflet.css';
import './style.css';

// The example switcher in the header is a <details> menu: close it on a click elsewhere or Escape.
document.addEventListener('click', (event) => {
  document.querySelectorAll('.nav-switch[open]').forEach((menu) => { if (!menu.contains(event.target)) menu.open = false; });
});
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  document.querySelectorAll('.nav-switch[open]').forEach((menu) => { menu.open = false; menu.querySelector('summary').focus(); });
});
