const multer = require('multer');
const { inspectImage } = require('../lib/imageCheck');

const MAX_SIZE = 5 * 1024 * 1024;
const ALLOWED = ['image/jpeg', 'image/png'];

const multerUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_SIZE, files: 1 },
  fileFilter: (req, file, cb) => {
    if (ALLOWED.includes(file.mimetype)) return cb(null, true);
    const err = new Error('Photo must be a JPG or PNG image');
    err.status = 400;
    cb(err);
  },
});

// Single optional file field "photo", with clear 400 errors.
function uploadPhoto(req, res, next) {
  multerUpload.single('photo')(req, res, (err) => {
    if (!err) {
      if (!req.file) return next();
      // Trust the bytes, not the declared type.
      const found = inspectImage(req.file.buffer);
      if (!found.ok) return res.status(400).json({ error: 'The photo is not a valid JPG or PNG image' });
      if (found.mime !== req.file.mimetype) return res.status(400).json({ error: 'The photo content does not match its file type' });
      req.file.mimetype = found.mime;
      return next();
    }
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: 'Photo must be 5 MB or smaller' });
    if (err instanceof multer.MulterError) return res.status(400).json({ error: `Upload error: ${err.message}` });
    if (err.status === 400) return res.status(400).json({ error: err.message });
    next(err);
  });
}

module.exports = uploadPhoto;
