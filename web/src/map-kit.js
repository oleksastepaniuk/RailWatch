import L from 'leaflet';

// Esri's Gray Canvas maps need no API key. The style sheet tints them to the page palette.
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas';
const ESRI_CREDIT = 'Basemap <a href="https://www.esri.com/">Esri</a>, HERE, Garmin, <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>';

/** A map asked for `paper` is light, unless the whole page is on its dark surface. */
const shade = (paper) => (paper && document.documentElement.dataset.theme !== 'dark' ? 'Light' : 'Dark');

/** Basemap without labels: dark under white map lines, or light with `paper` for a map that only carries pins. */
export function baseTiles({ paper = false } = {}) {
  const tone = shade(paper);
  return L.tileLayer(`${ESRI}/World_${tone}_Gray_Base/MapServer/tile/{z}/{y}/{x}`, {
    maxNativeZoom: 16, maxZoom: 18, className: tone === 'Light' ? 'paper-tiles' : 'base-tiles', attribution: ESRI_CREDIT,
  });
}

/** Copernicus Sentinel-2 cloudless mosaic, served by EOX. Needs no key. */
export function satelliteTiles() {
  return L.tileLayer('https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2023_3857/default/g/{z}/{y}/{x}.jpg', {
    maxNativeZoom: 15, maxZoom: 17, className: 'satellite-tiles',
    attribution: '<a href="https://s2maps.eu">Sentinel-2 cloudless 2023</a> by EOX, contains modified Copernicus Sentinel data 2023',
  });
}

/** Place names and boundaries, drawn in `pane` above the data they label. */
export function labelTiles(map, zIndex, { paper = false } = {}) {
  const pane = map.createPane('labels');
  pane.style.zIndex = zIndex;
  pane.style.pointerEvents = 'none';
  return L.tileLayer(`${ESRI}/World_${shade(paper)}_Gray_Reference/MapServer/tile/{z}/{y}/{x}`, {
    maxNativeZoom: 16, maxZoom: 18, pane: 'labels', className: 'label-tiles',
  });
}

/**
 * Map options that keep page scrolling free: the wheel zooms only after a
 * click, and on phones one finger scrolls the page while two fingers move the map.
 */
export const calmMap = { scrollWheelZoom: false, dragging: !L.Browser.mobile };

/** Leave page scrolling alone until the reader clicks into the map. */
export function quietScrollZoom(map) {
  map.on('click', () => map.scrollWheelZoom.enable());
  map.on('mouseout', () => map.scrollWheelZoom.disable());
}

/** Run `start` once, shortly before `target` scrolls into view. */
export function whenNear(target, start, rootMargin = '600px') {
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    start();
  }, { rootMargin });
  observer.observe(target);
}
