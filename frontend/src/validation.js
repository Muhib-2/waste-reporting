// Form validation, kept separate so it can be unit-tested.
const MAX_BYTES = 5 * 1024 * 1024;
// Must match the backend rule (backend/src/routes/auth.js, cleaners.js, admins.js).
export const MIN_PASSWORD = 8;

export function validateReport({ category_id, title, location, photo }) {
  if (!category_id) return 'Please choose a category.';
  if (title.trim().length < 3 || title.length > 120) return 'Title must be 3 to 120 characters.';
  if (!location) return 'Please tap the map or use your current location to set the place.';
  if (location.lat < 5.05 || location.lat > 6.75 || location.lng < 99.55 || location.lng > 101.15)
    return 'The location must be inside Kedah.';
  if (photo) {
    if (!['image/jpeg', 'image/png'].includes(photo.type)) return 'Photo must be a JPG or PNG.';
    if (photo.size > MAX_BYTES) return 'Photo must be 5 MB or smaller.';
  }
  return '';
}

export function validateRegister({ name, email, password, confirm }) {
  if (!name.trim()) return 'Please enter your name.';
  if (!/^\S+@\S+\.\S+$/.test(email)) return 'Please enter a valid email.';
  if (password.length < MIN_PASSWORD) return `Password must be at least ${MIN_PASSWORD} characters.`;
  if (password !== confirm) return 'Passwords do not match.';
  return '';
}
