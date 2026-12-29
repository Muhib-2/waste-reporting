import L from 'leaflet';

// Coloured circle markers (avoids Leaflet's default icon path issues with Vite).
export function pinIcon(color) {
  return L.divIcon({
    className: '',
    html: `<div style="background:${color};width:18px;height:18px;border-radius:50%;border:3px solid white;box-shadow:0 0 3px rgba(0,0,0,.6)"></div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
    popupAnchor: [0, -10],
  });
}

// Kedah state, including Langkawi. Maps cannot pan or zoom outside this box.
export const KEDAH_BOUNDS = [[5.05, 99.55], [6.75, 101.15]];
export const KEDAH_MAP_PROPS = {
  maxBounds: KEDAH_BOUNDS,
  maxBoundsViscosity: 1.0,
  minZoom: 8,
};
export const isInKedah = ({ lat, lng }) =>
  lat >= KEDAH_BOUNDS[0][0] && lat <= KEDAH_BOUNDS[1][0] && lng >= KEDAH_BOUNDS[0][1] && lng <= KEDAH_BOUNDS[1][1];
