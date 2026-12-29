const pool = require('../db');
const geoLib = require('./geo');

// Kedah's bounding box (same as the frontend map). Points outside it get no district.
const KEDAH = { minLat: 5.05, maxLat: 6.75, minLng: 99.55, maxLng: 101.15 };

const inKedah = (lat, lng) => lat >= KEDAH.minLat && lat <= KEDAH.maxLat && lng >= KEDAH.minLng && lng <= KEDAH.maxLng;

// Normalises names so "Daerah Kota Setar" or "kota  setar" match "Kota Setar".
const norm = (t) => String(t || '').toLowerCase().replace(/\bdaerah\b|\bdistrict\b/g, '').replace(/[^a-z]/g, '');

// How far (metres) from the chosen district's border a pin may be when a resident corrects the
// automatic district. 500 m lets a pin on a border belong to the neighbour, but a district that
// does not touch the pin's surroundings can never be chosen.
const BORDER_TOLERANCE_M = 500;
// Pins on the coast can fall just outside the generalised polygons; accept them if a district is this close.
const COAST_TOLERANCE_M = 1000;

// Finds the district for a map point. Uses the real district boundaries (point in polygon).
// If the boundary file is unavailable, falls back to the nearest main town (less accurate).
// `hint` and `state` (from the browser's address lookup) are only used by that fallback.
async function detectArea(lat, lng, hint = '', state = '', geo = geoLib.data()) {
  if (!inKedah(lat, lng)) return null;
  const { rows } = await pool.query(
    'SELECT id, name, main_town, center_lat, center_lng FROM areas'
  );
  if (!rows.length) return null;

  if (geo) {
    const byKey = new Map(rows.map((a) => [norm(a.name), a]));
    let near = null;
    for (const [key, d] of geo.districts) {
      const a = byKey.get(key);
      if (!a) continue;
      if (geoLib.contains(d, lat, lng)) return { id: a.id, name: a.name, main_town: a.main_town, method: 'boundary' };
      const m = geoLib.distanceMeters(d, lat, lng);
      if (!near || m < near.m) near = { a, m };
    }
    if (near && near.m <= COAST_TOLERANCE_M) return { id: near.a.id, name: near.a.name, main_town: near.a.main_town, method: 'boundary_near' };
    return null; // inside the Kedah rectangle but not in Kedah (Perlis, Penang, Perak, Thailand, sea)
  }

  // Fallback without boundary data.
  if (state && norm(state) !== 'kedah') return null;
  const geoRows = rows.filter((a) => a.center_lat != null && a.center_lng != null);
  const h = norm(hint);
  if (h) {
    const byName = geoRows.find((a) => norm(a.name) === h || h.includes(norm(a.name)));
    if (byName) return { id: byName.id, name: byName.name, main_town: byName.main_town, method: 'address' };
  }
  const best = rankAreas(geoRows, lat, lng)[0];
  const a = rows.find((x) => x.id === best.id);
  return { id: a.id, name: a.name, main_town: a.main_town, method: 'nearest_town' };
}

// Districts ordered by distance from a point (nearest main town first). Pure function, easy to test.
function rankAreas(rows, lat, lng) {
  const k = Math.cos((lat * Math.PI) / 180);
  return rows
    .filter((a) => a.center_lat != null && a.center_lng != null)
    .map((a) => ({ id: a.id, d: (a.center_lat - lat) ** 2 + ((a.center_lng - lng) * k) ** 2 }))
    .sort((x, y) => x.d - y.d);
}

// How many of the nearest districts may be chosen when no boundary data is available (fallback only).
const ALLOWED_NEAREST = 4;

// Is `areaId` an acceptable district for this pin? True when the pin is inside that district, or no
// more than BORDER_TOLERANCE_M from its border. Without boundary data: one of the nearest few towns.
async function areaMatchesPoint(areaId, lat, lng, geo = geoLib.data()) {
  const { rows } = await pool.query('SELECT id, name, center_lat, center_lng FROM areas');
  const chosen = rows.find((a) => a.id === areaId);
  if (!chosen) return false;
  if (geo) {
    const d = geo.districts.get(norm(chosen.name));
    if (d) return geoLib.distanceMeters(d, lat, lng) <= BORDER_TOLERANCE_M;
  }
  return rankAreas(rows, lat, lng).slice(0, ALLOWED_NEAREST).some((a) => a.id === areaId);
}

module.exports = { detectArea, inKedah, rankAreas, areaMatchesPoint, ALLOWED_NEAREST, BORDER_TOLERANCE_M, COAST_TOLERANCE_M };
