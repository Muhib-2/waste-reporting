import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useNotifications } from '../hooks/useNotifications.js';
import { formatDate } from '../status.js';

export default function NotificationBell({ user, onNavigate, drop = 'up' }) {
  const { enabled, items, unread, seenAt, markSeen } = useNotifications(user);
  const [open, setOpen] = useState(false);
  const box = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  if (!enabled) return null;

  function toggle() {
    if (open) markSeen();
    setOpen(!open);
  }

  return (
    <div className="relative" ref={box}>
      <button onClick={toggle} aria-label={`Notifications${unread ? `, ${unread} new` : ''}`}
        className="relative flex h-10 w-10 flex-none items-center justify-center rounded-[11px] border border-line-input bg-white text-ink transition duration-200 hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700">
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0" />
        </svg>
        {unread > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#e8596e] px-1 text-[11px] font-semibold text-white ring-2 ring-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div className={`absolute z-50 w-80 ${drop === 'down' ? 'right-0 top-full mt-2' : 'bottom-full left-0 mb-2'} max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-line bg-white shadow-[var(--shadow-pop)]`}>
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="font-semibold text-ink">Notifications</p>
            <button onClick={() => { markSeen(); setOpen(false); }} className="text-xs font-semibold text-brand-700 hover:underline">Mark all read</button>
          </div>
          {items.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-slate-500">Nothing needs your attention.</p>
          ) : (
            <ul className="max-h-96 overflow-y-auto">
              {items.slice(0, 20).map((n) => {
                const isNew = new Date(n.time).getTime() > seenAt;
                return (
                  <li key={n.key}>
                    <Link to={n.to} onClick={() => { setOpen(false); markSeen(); onNavigate?.(); }}
                      className={`flex gap-3 border-b border-line px-4 py-3 text-sm transition-colors hover:bg-hover ${isNew ? 'bg-brand-50' : ''}`}>
                      <span className="text-lg leading-none">{n.icon}</span>
                      <span className="flex-1">
                        <span className={`block ${isNew ? 'font-semibold text-slate-900' : 'text-slate-700'}`}>{n.text}</span>
                        <span className="text-xs text-slate-500">{formatDate(n.time)}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
