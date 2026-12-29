// Role helpers shared by pages and components.
export const isAdmin = (user) => user?.role === 'admin' || user?.role === 'superadmin';
// Only residents submit waste reports (the backend enforces this too).
export const isResident = (user) => user?.role === 'resident';
export const isCleaner = (user) => user?.role === 'cleaner';
export const isSuperadmin = (user) => user?.role === 'superadmin';
export const roleLabel = (user) =>
  user?.role === 'superadmin' ? 'Administrator' : user?.role === 'admin' ? `Area admin${user.area_name ? ` · ${user.area_name}` : ''}`
    : user?.role === 'cleaner' ? `Cleaner${user.area_name ? ` · ${user.area_name}` : ''}` : 'Resident';
// Where each role starts after logging in.
export const homeFor = (user) =>
  user?.role === 'admin' ? '/admin/board' : user?.role === 'cleaner' ? '/jobs' : user?.role === 'superadmin' ? '/admin' : '/my-reports';
