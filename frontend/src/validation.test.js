import { describe, it, expect } from 'vitest';
import { validateReport, validateRegister } from './validation.js';

const ok = { category_id: '1', title: 'Rubbish by drain', location: { lat: 6.1, lng: 100.3 }, photo: null };

describe('validateReport', () => {
  it('accepts a valid report', () => expect(validateReport(ok)).toBe(''));
  it('requires a category', () => expect(validateReport({ ...ok, category_id: '' })).toMatch(/category/));
  it('requires a location', () => expect(validateReport({ ...ok, location: null })).toMatch(/map/));
  it('rejects a PDF', () => expect(validateReport({ ...ok, photo: { type: 'application/pdf', size: 100 } })).toMatch(/JPG/));
  it('rejects a 10 MB photo', () => expect(validateReport({ ...ok, photo: { type: 'image/jpeg', size: 10e6 } })).toMatch(/5 MB/));
});

describe('validateRegister', () => {
  const f = { name: 'Ali', email: 'ali@test.com', password: 'secret12', confirm: 'secret12' };
  it('accepts valid details', () => expect(validateRegister(f)).toBe(''));
  it('rejects bad email', () => expect(validateRegister({ ...f, email: 'ali' })).toMatch(/email/));
  it('rejects a 7-character password (backend minimum is 8)', () => expect(validateRegister({ ...f, password: 'secret1', confirm: 'secret1' })).toMatch(/at least 8/));
  it('accepts exactly 8 characters', () => expect(validateRegister({ ...f, password: '12345678', confirm: '12345678' })).toBe(''));
  it('rejects mismatched passwords', () => expect(validateRegister({ ...f, confirm: 'x' })).toMatch(/match/));
});

describe('Kedah only', () => {
  it('rejects a pin in Kuala Lumpur', () =>
    expect(validateReport({ ...ok, location: { lat: 3.139, lng: 101.6869 } })).toMatch(/Kedah/));
});

import { periodRange, previousPeriod, trendSeries } from './period.js';
describe('period', () => {
  it('December range ends on 1 Jan next year', () =>
    expect(periodRange({ year: 2026, month: 12 })).toEqual({ from: '2026-12-01', to: '2027-01-01' }));
  it('month before January is December last year', () =>
    expect(previousPeriod({ year: 2026, month: 1 })).toEqual({ year: 2025, month: 12 }));
  it('month trend fills every day with zeros', () => {
    const t = trendSeries({ year: 2026, month: 2 }, { byDay: [{ day: '2026-02-03', count: 4 }] });
    expect(t.values.length).toBe(28);
    expect(t.values[2]).toBe(4);
  });
});

import { buildWorkbook } from './exportExcel.js';
describe('Excel export', () => {
  it('has a Summary and a Reports sheet with formatted rows', async () => {
    const wb = await buildWorkbook({
      periodLabel: 'December 2026',
      reports: [{ id: 7, created_at: '2026-12-01T03:00:00Z', title: 'Bin full', category_name: 'Overflowing bin', status: 'resolved', user_name: 'Ali', latitude: 6.1, longitude: 100.3 }],
    });
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Summary', 'Reports']);
    const ws = wb.getWorksheet('Reports');
    expect(ws.getRow(1).getCell(1).value).toBe('ID');
    expect(ws.getRow(2).getCell(5).value).toBe('Resolved');
    expect(ws.getRow(2).getCell(8).value.hyperlink).toContain('6.1,100.3');
  });
});
