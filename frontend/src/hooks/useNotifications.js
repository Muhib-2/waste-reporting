import { useCallback, useEffect, useState } from 'react';
import { api, USING_FAKE } from '../api.js';
import { isAdmin, isSuperadmin, isCleaner } from '../roles.js';

const POLL_MS = 45000;
const seenKey = (user) => `notif_seen_${user.id}`;

// Builds the notification list for an admin or the administrator from the existing endpoints.
// Area admin: new reports waiting in their area, and replies from the administrator.
// Administrator: open escalations, and new reports that have no area yet.
async function fetchItems(user) {
  if (isCleaner(user)) {
    const [jobs, open] = await Promise.all([api.jobs(), api.availableJobs()]);
    return [
      ...open.map((r) => ({
        key: `open-${r.id}`, time: r.updated_at, icon: '📢', to: '/jobs',
        text: `Approved job near you: ${r.title}. Take it!`,
      })),
      ...jobs.filter((r) => r.status === 'in_progress' && !r.cleaner_done_at).map((r) => ({
        key: `job-${r.id}-${r.cleaner_assigned_at}`, time: r.cleaner_assigned_at, icon: '🧹', to: '/jobs',
        text: `Your job: ${r.title}`,
      })),
      ...jobs.filter((r) => r.status === 'resolved').slice(0, 5).map((r) => ({
        key: `ok-${r.id}-${r.updated_at}`, time: r.updated_at, icon: '✅', to: '/jobs',
        text: `The admin approved your work: ${r.title}`,
      })),
    ];
  }
  if (isSuperadmin(user)) {
    const [open, submitted] = await Promise.all([
      api.escalations({ status: 'open' }),
      api.managedReports({ status: 'submitted' }),
    ]);
    return [
      ...open.map((e) => ({
        key: `esc-${e.id}`, time: e.created_at, icon: '📨', to: '/admin/escalations',
        text: `${e.admin_name}${e.area_name ? ` (${e.area_name})` : ''}: ${e.subject}`,
      })),
      ...submitted.filter((r) => !r.area_id).map((r) => ({
        key: `rep-${r.id}`, time: r.created_at, icon: '📍', to: `/reports/${r.id}`,
        text: `New report with no area: ${r.title}`,
      })),
    ];
  }
  const [submitted, mine, working, cleaners] = await Promise.all([
    api.managedReports({ status: 'submitted' }),
    api.escalations(),
    api.managedReports({ status: 'in_progress' }),
    api.cleaners(),
  ]);
  return [
    ...cleaners.filter((c) => c.approval_status === 'pending').map((c) => ({
      key: `cl-${c.id}`, time: c.created_at, icon: '🙋', to: '/admin/cleaners',
      text: `${c.name} signed up as a cleaner. Approve?`,
    })),
    ...working.filter((r) => r.cleaner_done_at).map((r) => ({
      key: `done-${r.id}-${r.cleaner_done_at}`, time: r.cleaner_done_at, icon: '🧹', to: '/admin/board',
      text: `${r.cleaner_name} finished: ${r.title}. Please check.`,
    })),
    ...submitted.map((r) => ({
      key: `rep-${r.id}`, time: r.created_at, icon: '🆕', to: `/reports/${r.id}`,
      text: `New report: ${r.title}`,
    })),
    ...mine.filter((e) => e.response).map((e) => ({
      key: `esc-${e.id}-${e.updated_at}`, time: e.updated_at, icon: '💬', to: '/admin/escalations',
      text: `Administrator replied: ${e.subject}`,
    })),
  ];
}

export function useNotifications(user) {
  const enabled = (isAdmin(user) || isCleaner(user)) && !USING_FAKE;
  const [items, setItems] = useState([]);
  const [seenAt, setSeenAt] = useState(() => (user ? Number(localStorage.getItem(seenKey(user))) || 0 : 0));

  const load = useCallback(async () => {
    if (!enabled) return;
    try {
      const list = await fetchItems(user);
      list.sort((a, b) => new Date(b.time) - new Date(a.time));
      setItems(list);
    } catch {
      // keep the last list; auth problems are handled globally
    }
  }, [enabled, user]);

  useEffect(() => {
    if (!enabled) { setItems([]); return undefined; }
    setSeenAt(Number(localStorage.getItem(seenKey(user))) || 0);
    load();
    const t = setInterval(load, POLL_MS);
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    window.addEventListener('notifications:refresh', onFocus);
    return () => {
      clearInterval(t);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('notifications:refresh', onFocus);
    };
  }, [enabled, load, user]);

  const unread = items.filter((i) => new Date(i.time).getTime() > seenAt).length;

  function markSeen() {
    const now = Date.now();
    localStorage.setItem(seenKey(user), String(now));
    setSeenAt(now);
  }

  return { enabled, items, unread, seenAt, markSeen, reload: load };
}

// Pages call this after an action so the bell updates at once.
export const refreshNotifications = () => window.dispatchEvent(new Event('notifications:refresh'));
