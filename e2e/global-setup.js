// Seeds one district admin and two cleaners in the TEST database; removes everything afterwards.
const fs = require('fs');
const path = require('path');
const h = require('../backend/test/integration/helpers');

module.exports = async () => {
  const area = await h.areaId('Kota Setar');
  const admin = await h.mkUser('admin', { area, label: 'e2e-admin' });
  const cleaner = await h.mkUser('cleaner', { area, label: 'e2e-cleaner', consent: false });
  const cleaner2 = await h.mkUser('cleaner', { area, label: 'e2e-second', consent: false });
  const state = { tag: h.TAG, password: h.PASSWORD, area, admin, cleaner, cleaner2 };
  fs.writeFileSync(path.join(__dirname, '.state.json'), JSON.stringify(state));

  return async () => {
    // Accounts created through the sign-up form are not tracked by the helpers, so remove them by tag first.
    const { rows } = await h.pool.query('SELECT id FROM users WHERE email LIKE $1', [`${h.TAG}-ui-%`]);
    const ids = rows.map((r) => r.id).concat(admin.id, cleaner.id, cleaner2.id);
    await h.pool.query('DELETE FROM report_updates WHERE report_id IN (SELECT id FROM reports WHERE user_id = ANY($1))', [ids]);
    await h.pool.query('DELETE FROM audit_log WHERE actor_id = ANY($1)', [ids]);
    await h.pool.query('DELETE FROM reports WHERE user_id = ANY($1)', [ids]);
    await h.pool.query('DELETE FROM users WHERE id = ANY($1) AND email LIKE $2', [rows.map((r) => r.id), `${h.TAG}-ui-%`]);
    await h.cleanup();
  };
};
