import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapContainer, TileLayer, CircleMarker, Tooltip as MapTooltip } from 'react-leaflet';
import { useAuth } from '../auth.jsx';
import { isAdmin, isCleaner } from '../roles.js';
import { api } from '../api.js';
import { CATEGORY_ICON } from '../components/ui.jsx';
import { KEDAH_MAP_PROPS } from '../components/mapIcons.js';

const steps = [
  ['📸', 'Snap a photo', 'Take a picture of the rubbish, overflowing bin or blocked drain.'],
  ['📍', 'Pin the place', 'Tap the map or use your GPS. We send it to the right district admin.'],
  ['✅', 'Track the fix', 'Follow your report from submitted to resolved, step by step.'],
];

// The 12 districts of Kedah and their main towns.
const DISTRICTS = [
  ['Baling', 'Baling', 5.6766, 100.9175],
  ['Bandar Baharu', 'Serdang', 5.134, 100.495],
  ['Kota Setar', 'Alor Setar', 6.1184, 100.3685],
  ['Kuala Muda', 'Sungai Petani', 5.647, 100.4877],
  ['Kubang Pasu', 'Jitra', 6.2683, 100.4213],
  ['Kulim', 'Kulim', 5.3649, 100.5617],
  ['Langkawi', 'Kuah', 6.326, 99.843],
  ['Padang Terap', 'Kuala Nerang', 6.253, 100.611],
  ['Pendang', 'Pendang', 5.996, 100.478],
  ['Pokok Sena', 'Pokok Sena', 6.17, 100.523],
  ['Sik', 'Sik', 5.815, 100.738],
  ['Yan', 'Guar Chempedak', 5.798, 100.379],
];

// Hand-drawn style illustration: a clean town with a recycling bin.
function HeroArt() {
  return (
    <svg viewBox="0 0 320 240" className="h-full w-full" aria-hidden="true">
      <circle cx="250" cy="55" r="26" fill="#fde68a" />
      <path d="M0 175 Q80 140 160 170 T320 160 V240 H0Z" fill="#ffffff" opacity=".18" />
      <rect x="30" y="95" width="46" height="90" rx="4" fill="#ffffff" opacity=".85" />
      <rect x="84" y="70" width="56" height="115" rx="4" fill="#ffffff" opacity=".95" />
      <rect x="148" y="110" width="40" height="75" rx="4" fill="#ffffff" opacity=".8" />
      {[0, 1, 2, 3].map((r) => [0, 1].map((c) => (
        <rect key={`a${r}${c}`} x={38 + c * 18} y={105 + r * 18} width="10" height="10" rx="2" fill="#6ee7b7" />
      )))}
      {[0, 1, 2, 3, 4].map((r) => [0, 1, 2].map((c) => (
        <rect key={`b${r}${c}`} x={92 + c * 16} y={80 + r * 20} width="9" height="11" rx="2" fill="#34d399" />
      )))}
      <circle cx="225" cy="150" r="22" fill="#10b981" />
      <rect x="221" y="160" width="8" height="26" fill="#065f46" />
      <circle cx="285" cy="158" r="16" fill="#34d399" />
      <rect x="282" y="166" width="6" height="20" fill="#065f46" />
      <g transform="translate(240 168)">
        <rect x="0" y="8" width="36" height="44" rx="4" fill="#0ea5e9" />
        <rect x="-3" y="2" width="42" height="8" rx="3" fill="#0284c7" />
        <text x="18" y="38" textAnchor="middle" fontSize="20" fill="#fff">♻</text>
      </g>
      <rect x="0" y="186" width="320" height="54" fill="#065f46" opacity=".35" />
    </svg>
  );
}

// Famous places in Kedah. Put a real photo at public/places/<file> to use it;
// until then a coloured illustrated slide is shown.
const PLACES = [
  { name: 'Langkawi Sky Bridge', where: 'Langkawi', text: 'A curved bridge 660 m above sea level, hanging over the rainforest of Gunung Mat Cincang.', file: 'skybridge.jpg', icon: '🌉', bg: 'from-sky-500 via-cyan-500 to-emerald-500' },
  { name: 'Pantai Cenang', where: 'Langkawi', text: 'Soft white sand, turquoise sea and the best sunsets on the island.', file: 'cenang.jpg', icon: '🏖️', bg: 'from-amber-400 via-orange-400 to-pink-500' },
  { name: 'Masjid Zahir', where: 'Alor Setar', text: 'One of the oldest and most beautiful mosques in Malaysia, built in 1912.', file: 'zahir.jpg', icon: '🕌', bg: 'from-indigo-500 via-violet-500 to-fuchsia-500' },
  { name: 'Menara Alor Setar', where: 'Alor Setar', text: 'The 165 m telecommunication tower with views over the whole city.', file: 'menara.jpg', icon: '🗼', bg: 'from-slate-600 via-blue-600 to-sky-400' },
  { name: 'Gunung Jerai', where: 'Yan', text: 'The "Kedah Peak": cool air, forest trails and a view of the rice fields to the sea.', file: 'jerai.jpg', icon: '⛰️', bg: 'from-green-700 via-emerald-600 to-teal-400' },
  { name: 'Lembah Bujang', where: 'Merbok', text: 'The Bujang Valley, an ancient archaeological site over 1,500 years old.', file: 'bujang.jpg', icon: '🏛️', bg: 'from-yellow-600 via-amber-500 to-orange-400' },
  { name: 'Sawah padi', where: 'Across Kedah', text: 'The "rice bowl of Malaysia": endless green paddy fields.', file: 'paddy.jpg', icon: '🌾', bg: 'from-lime-500 via-green-500 to-emerald-600' },
];

function PlacesSlider() {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [noPhoto, setNoPhoto] = useState({});
  useEffect(() => {
    if (paused) return;
    const t = setInterval(() => setI((n) => (n + 1) % PLACES.length), 4500);
    return () => clearInterval(t);
  }, [paused]);
  const go = (d) => setI((n) => (n + d + PLACES.length) % PLACES.length);

  return (
    <div className="relative h-80 overflow-hidden rounded-3xl shadow-lg md:h-[26rem]"
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      {PLACES.map((p, k) => (
        <div key={p.name} className={`absolute inset-0 transition-opacity duration-1000 ${k === i ? 'opacity-100' : 'opacity-0'}`}>
          <div className={`absolute inset-0 bg-gradient-to-br ${p.bg} ${k === i ? 'kenburns' : ''}`}>
            {!noPhoto[p.file] && (
              <img src={`/places/${p.file}`} alt={p.name} className="h-full w-full object-cover"
                onError={() => setNoPhoto((s) => ({ ...s, [p.file]: true }))} />
            )}
            {noPhoto[p.file] && (
              <>
                <span className="floaty absolute right-8 top-6 text-[9rem] opacity-90 md:right-20 md:text-[12rem]">{p.icon}</span>
                <span className="absolute -left-10 bottom-10 h-40 w-40 rounded-full bg-white/10" />
                <span className="absolute right-1/3 top-10 h-24 w-24 rounded-full bg-white/10" />
              </>
            )}
          </div>
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
          <div className={`absolute bottom-0 left-0 max-w-xl p-6 text-white transition-all duration-700 md:p-10 ${k === i ? 'translate-y-0 opacity-100' : 'translate-y-6 opacity-0'}`}>
            <span className="rounded-full bg-white/20 px-3 py-1 text-xs font-medium backdrop-blur">📍 {p.where}</span>
            <h3 className="mt-3 text-3xl font-extrabold md:text-4xl">{p.name}</h3>
            <p className="mt-2 text-white/90">{p.text}</p>
          </div>
        </div>
      ))}
      <button onClick={() => go(-1)} aria-label="Previous" className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-white/25 px-3 py-2 text-xl text-white backdrop-blur hover:bg-white/40">‹</button>
      <button onClick={() => go(1)} aria-label="Next" className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-white/25 px-3 py-2 text-xl text-white backdrop-blur hover:bg-white/40">›</button>
      <div className="absolute bottom-4 right-6 flex gap-2">
        {PLACES.map((p, k) => (
          <button key={p.name} onClick={() => setI(k)} aria-label={p.name}
            className={`h-2 rounded-full transition-all ${k === i ? 'w-6 bg-white' : 'w-2 bg-white/50'}`} />
        ))}
      </div>
    </div>
  );
}

const GALLERY = [
  { title: 'Cleaner streets', text: 'Rubbish reported and picked up faster.', from: 'from-emerald-400', to: 'to-teal-600', icon: '🧹' },
  { title: 'Clear drains', text: 'Blocked drains fixed before the rain floods roads.', from: 'from-sky-400', to: 'to-blue-600', icon: '🌧️' },
  { title: 'Greener parks', text: 'Parks and beaches that families enjoy.', from: 'from-lime-400', to: 'to-green-600', icon: '🌳' },
  { title: 'Beautiful Langkawi', text: 'Protecting our islands and tourism.', from: 'from-amber-300', to: 'to-orange-500', icon: '🏝️' },
];

// Small badge in the banner's top-right corner: reports submitted this month.
function MonthBadge() {
  const [s, setS] = useState(null);
  useEffect(() => { api.publicStats().then(setS).catch(() => {}); }, []);
  const monthName = new Date().toLocaleString('en', { month: 'long' });
  return (
    <div className="absolute right-4 top-4 z-10 flex items-center gap-2 rounded-full bg-white/90 py-1.5 pl-1.5 pr-4 text-slate-800 shadow-lg backdrop-blur">
      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-600 text-sm font-bold text-white">
        {s ? s.this_month : '–'}
      </span>
      <span className="text-xs font-semibold leading-tight">
        reports<br /><span className="font-normal text-slate-500">in {monthName}</span>
      </span>
    </div>
  );
}

export default function Home() {
  const { user } = useAuth();
  return (
    <div className="space-y-14">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#2fb8a8] via-[#4aa6c9] to-[#7560d4] px-6 py-12 text-white shadow-[var(--shadow-pop)] md:px-12 md:py-16">
        <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute -bottom-20 right-24 h-48 w-48 rounded-full bg-white/10" />
        <MonthBadge />
        <div className="relative grid items-center gap-8 md:grid-cols-5">
          <div className="md:col-span-3">
            <span className="inline-block rounded-full bg-white/15 px-3 py-1 text-xs font-medium backdrop-blur">Kedah, Malaysia</span>
            <h1 className="mt-4 text-4xl font-extrabold leading-tight tracking-tight md:text-5xl">
              See waste? <br />Report it in a minute.
            </h1>
            <p className="mt-4 max-w-lg text-brand-50/90 md:text-lg">
              Help keep Kedah clean. Send a photo and a pin, and your district team can find it, fix it, and keep you updated.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              {!isAdmin(user) && !isCleaner(user) && (
                <Link to={user ? '/submit' : '/login'} className="rounded-xl bg-white px-5 py-3 font-semibold text-brand-700 shadow hover:bg-brand-50">
                  Report a problem →
                </Link>
              )}
              <Link to="/map" className="rounded-xl border border-white/40 px-5 py-3 font-semibold text-white hover:bg-white/10">
                View the map
              </Link>
            </div>
          </div>
          <div className="hidden h-60 md:col-span-2 md:block">
            <HeroArt />
          </div>
        </div>
      </section>

      {/* Famous places */}
      <section>
        <h2 className="text-2xl font-semibold tracking-tight text-ink">Discover beautiful Kedah</h2>
        <p className="mt-1 text-ink-2">The places we keep clean together.</p>
        <div className="mt-4"><PlacesSlider /></div>
        <p className="mt-2 text-[11px] text-slate-400">
          Photos: Wikimedia Commons contributors (Langkawi sky bridge, Pantai Cenang Beach at sunset, MasjidZahir,
          Menara Alor Setar 03, Mount Jerei, Coastal Paddy field near Kuala Kedah), used under their CC BY / CC BY-SA licences.
        </p>
      </section>

      {/* District map */}
      <section>
        <h2 className="text-2xl font-semibold tracking-tight text-ink">Every district has its own team</h2>
        <p className="mt-1 text-ink-2">Drop a pin anywhere in Kedah and your report goes straight to that district's admin.</p>
        <div className="mt-4 h-96 overflow-hidden rounded-[18px] border border-line shadow-[var(--shadow-soft)]">
          <MapContainer center={[5.85, 100.45]} zoom={8} scrollWheelZoom={false} {...KEDAH_MAP_PROPS} className="h-full w-full">
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            {DISTRICTS.map(([name, town, lat, lng]) => (
              <CircleMarker key={name} center={[lat, lng]} radius={9}
                pathOptions={{ color: '#fff', weight: 2, fillColor: '#8066dc', fillOpacity: 0.9 }}>
                <MapTooltip direction="top">
                  <strong>{name}</strong><br />Main town: {town}
                </MapTooltip>
              </CircleMarker>
            ))}
          </MapContainer>
        </div>
      </section>

      {/* How it works */}
      <section>
        <h2 className="text-center text-2xl font-bold text-slate-900">How it works</h2>
        <p className="mt-1 text-center text-slate-500">Three steps from spotting a problem to getting it fixed.</p>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {steps.map(([icon, title, text], i) => (
            <div key={title} className="card p-6">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-xl">{icon}</span>
                <span className="text-sm font-semibold text-brand-700">Step {i + 1}</span>
              </div>
              <h3 className="mt-4 font-semibold text-slate-900">{title}</h3>
              <p className="mt-1 text-sm text-slate-500">{text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Gallery */}
      <section>
        <h2 className="text-2xl font-semibold tracking-tight text-ink">A cleaner Kedah, together</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 md:grid-cols-4">
          {GALLERY.map((g) => (
            <div key={g.title} className={`relative h-44 overflow-hidden rounded-2xl bg-gradient-to-br ${g.from} ${g.to} p-5 text-white shadow-md transition hover:-translate-y-1 hover:shadow-lg`}>
              <span className="absolute -bottom-4 -right-2 text-8xl opacity-30">{g.icon}</span>
              <span className="text-3xl">{g.icon}</span>
              <h3 className="mt-3 text-lg font-bold">{g.title}</h3>
              <p className="text-sm text-white/90">{g.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Categories */}
      <section>
        <h2 className="text-2xl font-semibold tracking-tight text-ink">What you can report</h2>
        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-6">
          {Object.entries(CATEGORY_ICON).map(([name, icon]) => (
            <div key={name} className="card flex flex-col items-center gap-2 p-4 text-center">
              <span className="text-3xl">{icon}</span>
              <span className="text-sm font-medium text-slate-700">{name}</span>
            </div>
          ))}
        </div>
      </section>

      {!user && (
        <section className="card flex flex-col items-center gap-4 p-8 text-center md:flex-row md:justify-between md:text-left">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Join your community</h2>
            <p className="text-slate-500">Create a free account to report problems and follow their progress.</p>
          </div>
          <Link to="/register" className="btn-primary px-6 py-3">Create account</Link>
        </section>
      )}
    </div>
  );
}
