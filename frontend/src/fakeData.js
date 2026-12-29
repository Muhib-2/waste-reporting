// Sample data around Kedah, used until the real backend is ready.
export const categories = [
  { id: 1, name: 'Illegal dumping' },
  { id: 2, name: 'Overflowing bin' },
  { id: 3, name: 'Missed collection' },
  { id: 4, name: 'Hazardous waste' },
  { id: 5, name: 'River or drain litter' },
  { id: 6, name: 'Other' },
];

export const users = [
  { id: 1, name: 'Admin AIU', email: 'admin@test.com', password: 'admin123', role: 'admin' },
  { id: 2, name: 'Aisyah Resident', email: 'resident@test.com', password: 'resident123', role: 'resident' },
  { id: 3, name: 'Hafiz Rahman', email: 'hafiz@test.com', password: 'resident123', role: 'resident' },
  { id: 4, name: 'Mei Ling Tan', email: 'meiling@test.com', password: 'resident123', role: 'resident' },
  { id: 5, name: 'Kumar Selvam', email: 'kumar@test.com', password: 'resident123', role: 'resident' },
];

const day = (n) => new Date(Date.now() - n * 86400000).toISOString();

export const reports = [
  { id: 1, user_id: 2, category_id: 1, title: 'Construction debris by the roadside', description: 'Pile of bricks and plastic dumped near the junction.', latitude: 6.1248, longitude: 100.3678, address_text: 'Jalan Sultan Badlishah, Alor Setar', photo_url: null, status: 'submitted', created_at: day(1) },
  { id: 2, user_id: 2, category_id: 2, title: 'Bin overflowing at the market', description: 'Bins have been full for three days.', latitude: 6.1184, longitude: 100.3685, address_text: 'Pekan Rabu, Alor Setar', photo_url: null, status: 'verified', created_at: day(3) },
  { id: 3, user_id: 2, category_id: 5, title: 'Plastic blocking the drain', description: 'Drain is blocked and water is rising when it rains.', latitude: 5.6470, longitude: 100.4877, address_text: 'Sungai Petani town centre', photo_url: null, status: 'in_progress', created_at: day(5) },
  { id: 4, user_id: 2, category_id: 3, title: 'Rubbish not collected this week', description: 'Truck skipped our street on Tuesday.', latitude: 6.0329, longitude: 100.4051, address_text: 'Taman Uda, Kepala Batas', photo_url: null, status: 'resolved', created_at: day(8) },
  { id: 5, user_id: 2, category_id: 4, title: 'Old paint cans near school', description: 'Several leaking paint tins behind the school fence.', latitude: 5.3567, longitude: 100.5616, address_text: 'Kulim', photo_url: null, status: 'submitted', created_at: day(2) },
  { id: 6, user_id: 2, category_id: 6, title: 'Abandoned mattress', description: 'Mattress left on the pavement.', latitude: 6.3500, longitude: 99.8000, address_text: 'Kuah, Langkawi', photo_url: null, status: 'rejected', created_at: day(10) },
];

export const reportUpdates = [
  { id: 1, report_id: 2, admin_id: 1, old_status: 'submitted', new_status: 'verified', note: 'Checked by council officer.', created_at: day(2) },
  { id: 2, report_id: 3, admin_id: 1, old_status: 'submitted', new_status: 'verified', note: null, created_at: day(4) },
  { id: 3, report_id: 3, admin_id: 1, old_status: 'verified', new_status: 'in_progress', note: 'Cleaning crew assigned.', created_at: day(3) },
  { id: 4, report_id: 4, admin_id: 1, old_status: 'submitted', new_status: 'resolved', note: 'Collected on Thursday.', created_at: day(6) },
  { id: 5, report_id: 6, admin_id: 1, old_status: 'submitted', new_status: 'rejected', note: 'Duplicate of an earlier report.', created_at: day(9) },
];

// Extra history over the past 14 months, so the dashboard period filter has data.
const places = [
  ['Alor Setar', 6.1210, 100.3670], ['Sungai Petani', 5.6470, 100.4877], ['Kulim', 5.3650, 100.5616],
  ['Jitra', 6.2680, 100.4210], ['Pendang', 5.9940, 100.4770], ['Yan', 5.8030, 100.3770],
  ['Baling', 5.6760, 100.9170], ['Kuah, Langkawi', 6.3170, 99.8500], ['Gurun', 5.8160, 100.4740],
];
const titles = ['Rubbish pile near shops', 'Bin full for days', 'Collection missed', 'Chemical drums dumped', 'Litter in monsoon drain', 'Bulky furniture left out'];
let nextId = 100;
for (let m = 0; m <= 13; m++) {
  const perMonth = 2 + ((m * 7) % 5);
  for (let i = 0; i < perMonth; i++) {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - m);
    d.setDate(1 + ((i * 9 + m * 3) % 27));
    if (d > new Date()) continue;
    const [town, lat, lng] = places[(m + i) % places.length];
    const cat = ((m + i * 2) % 6) + 1;
    const status = m === 0 ? ['submitted', 'verified', 'in_progress'][i % 3]
      : m === 1 ? ['in_progress', 'resolved', 'resolved', 'rejected'][i % 4]
      : i % 6 === 5 ? 'rejected' : 'resolved';
    reports.push({
      id: nextId++, user_id: 3 + ((m + i) % 3), category_id: cat, title: titles[cat - 1],
      description: 'Sample report for the demo.', latitude: lat + (i % 3) * 0.004, longitude: lng + (i % 2) * 0.004,
      address_text: town, photo_url: null, status, created_at: d.toISOString(),
    });
  }
}
