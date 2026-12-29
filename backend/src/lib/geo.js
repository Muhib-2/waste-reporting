// Point-in-polygon and distance-to-boundary on the Kedah district polygons.
// Data: src/data/kedah-districts.geojson (geoBoundaries gbOpen MYS ADM2, CC BY 3.0; see docs/district-boundaries.md).
const fs = require('fs');
const path = require('path');

const norm = (t) => String(t || '').toLowerCase().replace(/[^a-z]/g, '');

let cache = null;
function load(file = path.join(__dirname, '..', 'data', 'kedah-districts.geojson')) {
  const gj = JSON.parse(fs.readFileSync(file, 'utf8'));
  const map = new Map();
  for (const f of gj.features) {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
    for (const p of polys) for (const [x, y] of p[0]) { minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y); }
    map.set(norm(f.properties.name), { name: f.properties.name, polys, bbox: [minx, miny, maxx, maxy] });
  }
  return { districts: map, metadata: gj.metadata };
}

// Returns the loaded data, or null if the file is missing or broken (callers then use their fallback).
function data() {
  if (cache === null) {
    try { cache = load(); } catch (e) { console.error('District boundary data not available:', e.message); cache = false; }
  }
  return cache || null;
}

function inRing(x, y, r) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const inPolygon = (x, y, p) => inRing(x, y, p[0]) && !p.slice(1).some((h) => inRing(x, y, h));

function contains(district, lat, lng) {
  const [minx, miny, maxx, maxy] = district.bbox;
  if (lng < minx || lng > maxx || lat < miny || lat > maxy) return false;
  return district.polys.some((p) => inPolygon(lng, lat, p));
}

// Metres from a point to the nearest edge of a district (0 inside). Local flat-earth projection:
// fine for the few kilometres involved here.
function distanceMeters(district, lat, lng) {
  if (contains(district, lat, lng)) return 0;
  const kx = 111320 * Math.cos((lat * Math.PI) / 180), ky = 110540;
  let best = Infinity;
  for (const p of district.polys) {
    for (const ring of p) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const ax = (ring[j][0] - lng) * kx, ay = (ring[j][1] - lat) * ky;
        const bx = (ring[i][0] - lng) * kx, by = (ring[i][1] - lat) * ky;
        const dx = bx - ax, dy = by - ay;
        const len2 = dx * dx + dy * dy;
        const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
        const d = Math.hypot(ax + t * dx, ay + t * dy);
        if (d < best) best = d;
      }
    }
  }
  return best;
}

module.exports = { norm, load, data, contains, distanceMeters };
