const express = require('express');
const router = express.Router();
const multer = require('multer');
const uploadController = require('../controllers/upload.controller');
const { protect, staffOrAbove } = require('../middleware/auth.middleware');

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5MB cap per file

const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 6
  },
  fileFilter: (req, file, cb) => {
    const mime = String(file.mimetype || '').toLowerCase();
    const allowedImageMimes = ['image/jpeg', 'image/jpg', 'image/pjpeg', 'image/png', 'image/webp', 'image/gif'];
    if (allowedImageMimes.includes(mime)) {
      cb(null, true);
    } else {
      cb(new Error('Only raster image files (JPG, PNG, WEBP, GIF) up to 5MB are allowed.'), false);
    }
  }
});

const documentUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1
  },
  fileFilter: (req, file, cb) => {
    const mime = String(file.mimetype || '').toLowerCase();
    const allowedDocMimes = ['image/jpeg', 'image/jpg', 'image/pjpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'];
    if (allowedDocMimes.includes(mime)) {
      cb(null, true);
    } else {
      cb(new Error('Only image files (JPG, PNG, WEBP, GIF) and PDF documents up to 5MB are allowed.'), false);
    }
  }
});

function handleMulter(middleware) {
  return (req, res, next) => {
    middleware(req, res, (err) => {
      if (err) {
        return res.status(400).json({
          success: false,
          message: err.message || 'Invalid file upload request.'
        });
      }
      next();
    });
  };
}

// 1. Upload local vehicle/package photos (staff/admin/owner only, up to 6 images at 5MB each)
router.post(
  '/photos',
  protect,
  staffOrAbove,
  handleMulter(imageUpload.array('photos', 6)),
  uploadController.uploadLocalPhotos
);

// 2. Upload/Rehost remote photo URLs (staff/admin/owner only)
router.post('/urls', protect, staffOrAbove, uploadController.uploadLinkPhotos);

// 3. Upload private KYC (customer+) or fleet compliance document (staff/admin/owner)
router.post(
  '/document',
  protect,
  handleMulter(documentUpload.single('document')),
  uploadController.uploadComplianceDocument
);

module.exports = router;
