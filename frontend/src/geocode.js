// Turns a map pin into a readable address using OpenStreetMap Nominatim (free, no key).
// Usage policy: max 1 request per second, which a person tapping the map stays under.
// Returns the address text plus the district (daerah) and state, used to route the report.
export async function reverseGeocode(lat, lng, signal) {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`;
  const res = await fetch(url, { signal, headers: { 'Accept-Language': 'en' } });
  if (!res.ok) throw new Error('Address lookup failed');
  const data = await res.json();
  const a = data.address || {};
  const parts = [
    data.name,
    a.road,
    a.neighbourhood || a.suburb || a.village || a.quarter,
    a.city || a.town || a.municipality || a.county,
  ].filter(Boolean);
  const unique = [...new Set(parts)];
  return {
    address: (unique.length ? unique.join(', ') : data.display_name || '').slice(0, 200),
    district: a.district || a.state_district || a.county || '',
    state: a.state || '',
  };
}
