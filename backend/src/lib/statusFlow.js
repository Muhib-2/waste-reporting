// The report life cycle, enforced on the server (the interface only guides the admin).
//
//   submitted -> verified | rejected
//   verified  -> in_progress | rejected
//   in_progress -> resolved
//   resolved  -> in_progress   (reopen)
//   rejected  -> submitted     (reopen)
//
// Cleaner actions (take / finish / send back / give to cleaner) have their own routes with
// their own guards; see jobs.js and reports.js.
const TRANSITIONS = {
  submitted: ['verified', 'rejected'],
  verified: ['in_progress', 'rejected'],
  in_progress: ['resolved'],
  resolved: ['in_progress'],
  rejected: ['submitted'],
};

// Statuses from which an admin may hand the job to a cleaner.
const ASSIGNABLE = ['submitted', 'verified', 'in_progress'];

// Returns { ok: true } or { ok: false, error } (HTTP 409).
// `report` needs: cleaner_id, cleaner_done_at, after_photo_url.
function checkTransition(from, to, report = {}) {
  if (!TRANSITIONS[from]) return { ok: false, error: `Unknown current status: ${from}` };
  if (from === to) return { ok: false, error: `The report is already ${from}` };
  if (!TRANSITIONS[from].includes(to)) {
    return { ok: false, error: `A ${from} report cannot move to ${to}. Allowed: ${TRANSITIONS[from].join(', ')}` };
  }
  // Cleaning evidence: when a cleaner did the job, the finished job and its "after" photo must exist.
  if (to === 'resolved' && report.cleaner_id && !(report.cleaner_done_at && report.after_photo_url)) {
    return { ok: false, error: 'The cleaner has not finished this job with an "after" photo yet, so it cannot be resolved' };
  }
  return { ok: true };
}

module.exports = { TRANSITIONS, ASSIGNABLE, checkTransition };
