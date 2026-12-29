// Two-column layout for login and register: form on the left, brand panel on the right.
export default function AuthLayout({ title, subtitle, children }) {
  return (
    <div className="card mx-auto grid max-w-4xl overflow-hidden md:grid-cols-2">
      <div className="p-7 md:p-10">
        <h1 className="text-[26px] font-semibold tracking-tight text-ink">{title}</h1>
        <p className="mt-1 text-sm text-ink-2">{subtitle}</p>
        <div className="mt-7">{children}</div>
      </div>
      <div className="relative m-2 hidden flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-[#32d5bf] via-[#48bcd0] to-[#8170de] p-10 text-white md:flex">
        <div className="pointer-events-none absolute -right-10 -top-10 h-48 w-48 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute -bottom-16 -left-10 h-56 w-56 rounded-full bg-white/10" />
        <div className="recycle-float relative flex h-28 w-28 items-center justify-center">
          <span className="recycle-ring absolute inset-0 rounded-full bg-white/20" />
          <span className="recycle-ring recycle-ring-delay absolute inset-0 rounded-full bg-white/20" />
          <span className="absolute inset-3 rounded-full bg-white/15 shadow-lg shadow-emerald-900/20 backdrop-blur-sm" />
          <span className="recycle-spin relative text-6xl drop-shadow-md" role="img" aria-label="Recycling">♻️</span>
        </div>
        <div className="relative">
          <p className="text-2xl font-bold leading-snug">“A cleaner Kedah starts with one report.”</p>
          <ul className="mt-6 space-y-2 text-sm text-brand-50/90">
            <li>✓ Report with a photo and a map pin</li>
            <li>✓ Follow every step until it is fixed</li>
            <li>✓ See what is happening in your area</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
