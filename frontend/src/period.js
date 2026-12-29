// A period is { year: 2026 | '', month: 1-12 | '' }. '' year means all time.
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad = (n) => String(n).padStart(2, '0');

// Returns { from, to } as YYYY-MM-DD, with `to` exclusive.
export function periodRange({ year, month }) {
  if (!year) return {};
  if (!month) return { from: `${year}-01-01`, to: `${year + 1}-01-01` };
  const nextY = month === 12 ? year + 1 : year;
  const nextM = month === 12 ? 1 : month + 1;
  return { from: `${year}-${pad(month)}-01`, to: `${nextY}-${pad(nextM)}-01` };
}

export function periodLabel(period) {
  const { year, month } = period || {};
  if (!year) return 'All time';
  return month ? `${MONTHS[month - 1]} ${year}` : `Year ${year}`;
}

export function previousPeriod({ year, month }) {
  if (!year) return null;
  if (!month) return { year: year - 1, month: '' };
  return month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
}

export function thisMonth() {
  const d = new Date();
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}

export function lastMonth() {
  return previousPeriod(thisMonth());
}

// Chart labels and values with zero-filled gaps.
export function trendSeries(period, stats) {
  if (period.year && period.month) {
    const days = new Date(period.year, period.month, 0).getDate();
    const map = Object.fromEntries(stats.byDay.map((d) => [d.day, d.count]));
    const labels = [], values = [];
    for (let i = 1; i <= days; i++) {
      labels.push(String(i));
      values.push(map[`${period.year}-${pad(period.month)}-${pad(i)}`] || 0);
    }
    return { title: 'Reports per day', labels, values };
  }
  const map = Object.fromEntries((stats.byMonth || []).map((m) => [m.month, m.count]));
  if (period.year) {
    return {
      title: 'Reports per month',
      labels: MONTHS.map((m) => m.slice(0, 3)),
      values: MONTHS.map((_, i) => map[`${period.year}-${pad(i + 1)}`] || 0),
    };
  }
  const keys = Object.keys(map).sort();
  return {
    title: 'Reports per month',
    labels: keys.map((k) => `${MONTHS[Number(k.slice(5)) - 1].slice(0, 3)} ${k.slice(2, 4)}`),
    values: keys.map((k) => map[k]),
  };
}
