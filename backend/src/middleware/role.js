const isAdminRole = (role) => role === 'admin' || role === 'superadmin';

// Area admins and the administrator (superadmin).
function requireAdmin(req, res, next) {
  if (!req.user || !isAdminRole(req.user.role)) {
    return res.status(403).json({ error: 'Admins only' });
  }
  next();
}

// The administrator only.
function requireSuperadmin(req, res, next) {
  if (!req.user || req.user.role !== 'superadmin') {
    return res.status(403).json({ error: 'Administrator only' });
  }
  next();
}

// Cleaners only.
function requireCleaner(req, res, next) {
  if (!req.user || req.user.role !== 'cleaner') {
    return res.status(403).json({ error: 'Cleaners only' });
  }
  next();
}

module.exports = { requireAdmin, requireSuperadmin, requireCleaner, isAdminRole };
