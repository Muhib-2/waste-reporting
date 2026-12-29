import { MapContainer, TileLayer, Marker, useMapEvents, useMap } from 'react-leaflet';
import { useEffect } from 'react';
import { pinIcon, KEDAH_MAP_PROPS, isInKedah } from './mapIcons.js';

export const KEDAH_CENTER = [6.1184, 100.3685]; // Alor Setar

function ClickHandler({ onPick }) {
  useMapEvents({ click: (e) => { const p = { lat: e.latlng.lat, lng: e.latlng.lng }; if (isInKedah(p)) onPick(p); } });
  return null;
}

function FlyTo({ position }) {
  const map = useMap();
  useEffect(() => { if (position) map.flyTo([position.lat, position.lng], 16); }, [position, map]);
  return null;
}

// Tap the map to drop a pin. `value` is {lat, lng} or null.
export default function MapPicker({ value, onChange, flyKey }) {
  return (
    <div className="h-72 overflow-hidden rounded-xl border border-slate-300">
      <MapContainer center={KEDAH_CENTER} zoom={10} {...KEDAH_MAP_PROPS}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <ClickHandler onPick={onChange} />
        {flyKey && <FlyTo position={flyKey} />}
        {value && <Marker position={[value.lat, value.lng]} icon={pinIcon('#16a34a')} />}
      </MapContainer>
    </div>
  );
}
