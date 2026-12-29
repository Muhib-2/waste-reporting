import { NavLink, Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { USING_FAKE } from '../api.js';
import { isAdmin, isSuperadmin, roleLabel } from '../roles.js';

// Desktop: links stack in a left sidebar; the current page gets a soft lavender fill. Phone: dropdown below the top bar.
const linkClass = ({ isActive }) =>
  `group flex h-11 items-center gap-3 rounded-[11px] px-3 text-[14.5px] font-medium transition-colors duration-200 ${
    isActive
      ? 'bg-brand-100/80 text-brand-700'
      : 'text-ink hover:bg-hover'
  }`;

const Logo = () => (
  <span className="bg-gradient-accent flex h-9 w-9 flex-none items-center justify-center rounded-xl text-white shadow-[0_4px_12px_rgba(72,188,208,0.3)]">
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M7 19H4.8a1.8 1.8 0 0 1-1.6-2.7L5 13.5M11 19h8.2a1.8 1.8 0 0 0 1.6-2.7l-1.2-2M14 16l-3 3 3 3M8.3 13.6 7 8.5 2 9.8M9.3 5.7 10.4 3.8a1.8 1.8 0 0 1 3.1 0l4.1 7.1M13.4 10l5 1.3 1.3-5" />
    </svg>
  </span>
);

const Brand = () => (
  <span className="min-w-0 leading-tight">
    <span className="block truncate text-[14.5px] font-semibold text-ink">Kedah Waste Report</span>
    <span className="block truncate text-[11.5px] text-ink-3">Smart community reporting</span>
  </span>
);

// Lucide PanelLeftClose / PanelLeftOpen, inlined so no icon package is needed.
export function SidebarToggle({ open, onClick }) {
  const label = open ? 'Hide sidebar' : 'Show sidebar';
  return (
    <button type="button" onClick={onClick} aria-label={label} aria-controls="app-sidebar" aria-expanded={open}
      className="group relative flex h-9 w-9 flex-none items-center justify-center rounded-[10px] text-ink-2 transition-colors duration-200 hover:bg-brand-100/70 hover:text-brand-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/20">
      <svg viewBox="0 0 24 24" className="h-[19px] w-[19px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect width="18" height="18" x="3" y="3" rx="2" />
        <path d="M9 3v18" />
        <path d={open ? 'm16 15-3-3 3-3' : 'm14 9 3 3-3 3'} />
      </svg>
      <span role="tooltip"
        className="pointer-events-none absolute left-full top-1/2 z-[60] ml-2 -translate-y-1/2 whitespace-nowrap rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-medium text-ink opacity-0 shadow-[var(--shadow-pop)] transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100">
        {label}
      </span>
    </button>
  );
}

const Icon = ({ d }) => (
  <svg viewBox="0 0 24 24" className="h-[19px] w-[19px] flex-none" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);
const ICONS = {
  '/': 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  '/map': 'M9 4 3 6.5v13L9 17l6 2.5 6-2.5v-13L15 6.5 9 4zm0 0v13m6-10.5v13',
  '/reports': 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01',
  '/my-reports': 'M20 21a8 8 0 0 0-16 0M12 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  '/admin': 'M4 20V10m6 10V4m6 16v-7m4 7H2',
  '/jobs': 'M9 11l3 3 8-8M4 12v7a1 1 0 0 0 1 1h14',
  '/admin/cleaners': 'M16 11a4 4 0 1 0-8 0M3 21a9 9 0 0 1 18 0',
  '/admin/board': 'M4 4h4v16H4zM10 4h4v10h-4zM16 4h4v6h-4z',
  '/admin/escalations': 'M4 4h16v12H7l-3 3zM8 9h8M8 12h5',
  '/admin/manage': 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 15H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 4V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 21 10h.1a2 2 0 1 1 0 4z',
};

export default function Navbar({ open, isDesktop, onClose, onToggle }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  // On phones the sidebar is an overlay, so following a link should close it.
  const close = () => { if (!isDesktop) onClose(); };

  const cleaner = user?.role === 'cleaner';
  const links = cleaner ? [['/jobs', 'My jobs']] : [
    ...(user?.role === 'admin' ? [] : [['/', 'Home']]),
    ['/map', 'Map'],
    ...(isAdmin(user) ? [['/reports', 'Reports']] : []),
    ...(user && !isAdmin(user) ? [['/my-reports', 'My Reports']] : []),
    ...(isAdmin(user) ? [['/admin/board', 'My work'], ['/admin/cleaners', 'Cleaners'], ['/admin', 'Dashboard'], ['/admin/escalations', isSuperadmin(user) ? 'Inbox' : 'Escalations']] : []),
    ...(isSuperadmin(user) ? [['/admin/manage', 'Manage']] : []),
  ];

  const logoHref = user?.role === 'admin' ? '/admin/board' : cleaner ? '/jobs' : '/';

  const profile = user && (
    <div className="flex items-center gap-3 rounded-2xl border border-line bg-white p-2.5">
      <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-700">
        {user.name[0].toUpperCase()}
      </span>
      <span className="min-w-0 leading-tight">
        <span className="block truncate text-sm font-semibold text-ink">{user.name}</span>
        <span className="block truncate text-xs text-ink-3" title="Your role">{roleLabel(user)}</span>
      </span>
    </div>
  );

  const userBlock = (
    <>
      {user && !cleaner && !isAdmin(user) && (
        <Link to="/submit" className="btn-primary h-10 py-0" onClick={close}>
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
          Report
        </Link>
      )}
      {user ? (
        <div className="flex items-center gap-2">
          <button className="btn-secondary h-10 flex-1 py-0" onClick={() => { logout(); close(); navigate('/login'); }}>
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" /></svg>
            Logout
          </button>
        </div>
      ) : (
        <>
          <Link to="/login" className="btn-primary h-10 py-0" onClick={close}>Log in</Link>
          <Link to="/register" className="btn-secondary h-10 py-0" onClick={close}>Sign up</Link>
        </>
      )}
    </>
  );

  return (
    <>
      {/* Phones: dim the page behind the open sidebar; a click on it closes the sidebar. */}
      {!isDesktop && (
        <div aria-hidden="true" onClick={onClose}
          className={`print:hidden fixed inset-0 z-40 bg-[#121212]/25 backdrop-blur-[1px] transition-opacity duration-[250ms] ${open ? 'opacity-100' : 'pointer-events-none opacity-0'}`} />
      )}

      {/* One sidebar for every screen size: pushes the page on desktop, overlays it on phones. */}
      <aside id="app-sidebar" inert={!open} aria-label="Main navigation"
        className={`print:hidden fixed inset-y-0 left-0 z-50 flex w-[252px] max-w-[85vw] flex-col border-r border-line bg-white transition-transform duration-[250ms] ease-[cubic-bezier(0.4,0,0.2,1)] will-change-transform ${
          open ? 'translate-x-0' : '-translate-x-full'
        } ${!isDesktop && open ? 'shadow-[var(--shadow-pop)]' : ''}`}>
        <div className="flex h-14 flex-none items-center gap-1 border-b border-line pl-4 pr-2.5">
          <Link to={logoHref} className="flex min-w-0 flex-1 items-center gap-2.5" onClick={close}>
            <Logo />
            <Brand />
          </Link>
          <SidebarToggle open onClick={onToggle} />
        </div>
        <div className="h-4 flex-none" />
        {profile && <div className="px-4 pb-4">{profile}</div>}
        {USING_FAKE && (
          <div className="mx-4 mb-3 rounded-lg bg-amber-50 px-2 py-1 text-center text-[11px] font-medium text-amber-800">
            Demo mode · sample data
          </div>
        )}
        <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-4">
          {links.map(([to, label]) => (
            <NavLink key={to} to={to} end className={linkClass} onClick={close}>
              <Icon d={ICONS[to]} />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="flex flex-col gap-2 border-t border-line p-4">{userBlock}</div>
      </aside>
    </>
  );
}
