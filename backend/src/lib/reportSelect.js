// The columns every report response carries, shared by the report and job routes.
const REPORT_SELECT = `
  SELECT r.id, r.user_id, r.category_id, c.name AS category_name, u.name AS reporter_name,
         r.area_id, ar.name AS area_name, r.assigned_to, au.name AS assigned_name,
         r.title, r.description, r.latitude, r.longitude, r.address_text, r.photo_url,
         r.status, r.created_at, r.updated_at,
         r.cleaner_id, cl.name AS cleaner_name, r.cleaner_assigned_at,
         r.cleaner_done_at, r.after_photo_url, r.cleaner_note
  FROM reports r
  JOIN categories c ON c.id = r.category_id
  JOIN users u ON u.id = r.user_id
  LEFT JOIN areas ar ON ar.id = r.area_id
  LEFT JOIN users au ON au.id = r.assigned_to
  LEFT JOIN users cl ON cl.id = r.cleaner_id`;

module.exports = { REPORT_SELECT };
