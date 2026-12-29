import { useState } from 'react';
import { NavLink, Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { USING_FAKE } from '../api.js';
import { isAdmin, isSuperadmin, roleLabel } from '../roles.js';
import NotificationBell from './NotificationBell.jsx';

// Top bar for visitors, residents and cleaners (admins get the sidebar instead).
const linkClass = ({ isActive }) =>
  `flex h-9 items-center gap-2 rounded-lg px-3.5 text-sm font-medium transition-all ${
    isActive
      ? 'bg-brand-600 text-white shadow-sm shadow-brand-600/30'
      : 'text-slate-600 hover:bg-brand-50 hover:text-brand-700'
  }`;

const Icon = ({ d }) => (
  <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] flex-none" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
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

export default function TopNavbar() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const close = () => setOpen(false);

  const cleaner = user?.role === 'cleaner';
  const links = cleaner ? [['/jobs', 'My jobs']] : [
    ...(user?.role === 'admin' ? [] : [['/', 'Home']]),
    ['/map', 'Map'],
    ...(isAdmin(user) ? [['/reports', 'Reports']] : []),
    ...(user ? [['/my-reports', 'My Reports']] : []),
    ...(isAdmin(user) ? [['/admin/board', 'My work'], ['/admin/cleaners', 'Cleaners'], ['/admin', 'Dashboard'], ['/admin/escalations', isSuperadmin(user) ? 'Inbox' : 'Escalations']] : []),
    ...(isSuperadmin(user) ? [['/admin/manage', 'Manage']] : []),
  ];

  return (
    <header className="print:hidden sticky top-0 z-50 border-b border-slate-200 bg-white/90 backdrop-blur">
      {USING_FAKE && (
        <div className="bg-amber-100 py-1 text-center text-xs font-medium text-amber-800">
          Demo mode · using sample data, no backend connected
        </div>
      )}
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        <Link to={user?.role === 'admin' ? '/admin/board' : cleaner ? '/jobs' : '/'} className="flex items-center gap-2" onClick={close}>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-lg text-white shadow-sm">♻</span>
          <span className="leading-tight">
            <span className="block font-bold text-slate-900">Kedah Waste Report</span>
            <span className="block text-[11px] text-slate-500">Smart community reporting</span>
          </span>
        </Link>
        <button className="rounded-lg p-2 text-slate-700 hover:bg-slate-100 md:hidden" onClick={() => setOpen(!open)} aria-label="Menu">
          {open ? '✕' : '☰'}
        </button>
        <nav className={`${open ? 'block' : 'hidden'} absolute inset-x-0 top-full border-b border-slate-200 bg-white p-3 shadow-lg md:static md:flex md:items-center md:gap-1 md:border-0 md:p-0 md:shadow-none`}>
          <div className="flex flex-col gap-1 md:flex-row md:items-center md:gap-1 md:rounded-xl md:border md:border-slate-200 md:bg-slate-50 md:p-1">
          {links.map(([to, label]) => (
            <NavLink key={to} to={to} end className={linkClass} onClick={close}>
              <Icon d={ICONS[to]} />
              {label}
            </NavLink>
          ))}
          </div>
          <div className="mt-2 flex flex-col gap-2 border-t border-slate-200 pt-3 md:ml-3 md:mt-0 md:flex-row md:items-center md:border-t-0 md:pt-0">
            {user && (isAdmin(user) || cleaner) && (
              <span className="hidden rounded-lg bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700 lg:inline" title="Your role">{roleLabel(user)}</span>
            )}
            {user && <NotificationBell user={user} onNavigate={close} drop="down" />}
            {user && !cleaner && <Link to="/submit" className="btn-primary h-10 py-0" onClick={close}>+ Report</Link>}
            {user ? (
              <button className="btn-primary h-10 py-0" onClick={() => { logout(); close(); navigate('/login'); }}>
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/20 text-xs font-bold text-white">
                  {user.name[0].toUpperCase()}
                </span>
                Logout
              </button>
            ) : (
              <>
                <Link to="/login" className="btn-primary h-10 py-0" onClick={close}>Log in</Link>
                <Link to="/register" className="btn-primary h-10 py-0" onClick={close}>Sign up</Link>
              </>
            )}
          </div>
        </nav>
      </div>
    </header>
  );
}
