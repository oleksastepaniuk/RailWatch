import L from 'leaflet';

// Esri's Dark Gray Canvas needs no API key. The style sheet tints it to the page palette.
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas';
const ESRI_CREDIT = 'Basemap <a href="https://www.esri.com/">Esri</a>, HERE, Garmin, <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>';

/** Dark basemap without labels. */
export function baseTiles() {
  return L.tileLayer(`${ESRI}/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`, {
    maxNativeZoom: 16, maxZoom: 18, className: 'base-tiles', attribution: ESRI_CREDIT,
  });
}

/** Place names and boundaries, drawn in `pane` above the data they label. */
export function labelTiles(map, zIndex) {
  const pane = map.createPane('labels');
  pane.style.zIndex = zIndex;
  pane.style.pointerEvents = 'none';
  return L.tileLayer(`${ESRI}/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}`, {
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
