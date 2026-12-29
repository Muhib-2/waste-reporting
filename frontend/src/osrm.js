// Road distance, travel time and routes from the free public OSRM server (OpenStreetMap data).
const OSRM = 'https://router.project-osrm.org';
const pt = (p) => `${Number(p.lng).toFixed(6)},${Number(p.lat).toFixed(6)}`;

// Road distance (m) and time (s) from each origin to one destination, in the same order.
// Returns null for an origin with no road route.
export async function roadTimes(origins, dest) {
  if (!origins.length) return [];
  const coords = [dest, ...origins].map(pt).join(';');
  const sources = origins.map((_, i) => i + 1).join(';');
  const res = await fetch(`${OSRM}/table/v1/driving/${coords}?sources=${sources}&destinations=0&annotations=duration,distance`);
  const data = await res.json();
  if (data.code !== 'Ok') throw new Error('Route service is not available right now');
  return origins.map((_, i) => {
    const duration = data.durations?.[i]?.[0];
    const distance = data.distances?.[i]?.[0];
    return duration == null ? null : { duration, distance };
  });
}

// The road route as [lat, lng] points for drawing on the map, with distance and time.
export async function route(from, to) {
  const res = await fetch(`${OSRM}/route/v1/driving/${pt(from)};${pt(to)}?overview=full&geometries=geojson`);
  const data = await res.json();
  if (data.code !== 'Ok' || !data.routes?.length) throw new Error('No route found');
  const r = data.routes[0];
  return { points: r.geometry.coordinates.map(([lng, lat]) => [lat, lng]), distance: r.distance, duration: r.duration };
}

// Road distance (m) and time (s) from one origin to each destination, in the same order.
export async function roadTimesFrom(origin, dests) {
  if (!dests.length) return [];
  const coords = [origin, ...dests].map(pt).join(';');
  const destinations = dests.map((_, i) => i + 1).join(';');
  const res = await fetch(`${OSRM}/table/v1/driving/${coords}?sources=0&destinations=${destinations}&annotations=duration,distance`);
  const data = await res.json();
  if (data.code !== 'Ok') throw new Error('Route service is not available right now');
  return dests.map((_, i) => {
    const duration = data.durations?.[0]?.[i];
    const distance = data.distances?.[0]?.[i];
    return duration == null ? null : { duration, distance };
  });
}

export const km = (m) => `${(m / 1000).toFixed(1)} km`;
export const mins = (s) => `${Math.max(1, Math.round(s / 60))} min`;
