const express = require('express');
const router = express.Router();
const multer = require('multer');
const uploadController = require('../controllers/upload.controller');
const { protect } = require('../middleware/auth.middleware');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 20 * 1024 * 1024 // 20MB limit per file
  },
  fileFilter: (req, file, cb) => {
    const isImage = file.mimetype && file.mimetype.startsWith('image/');
    const isPdf = file.mimetype === 'application/pdf';
    if (isImage || isPdf) {
      cb(null, true);
    } else {
      cb(new Error('Only image files (JPG, PNG, WEBP) and PDF documents are allowed.'), false);
    }
  }
});

// 1. Upload local photo files (up to 15 at a time)
router.post('/photos', protect, upload.array('photos', 15), uploadController.uploadLocalPhotos);

// 2. Upload/Rehost remote photo URLs
router.post('/urls', protect, uploadController.uploadLinkPhotos);

// 3. Upload single compliance document (RC, Insurance, Permit, Fitness, PUC - PDF or Image)
router.post('/document', protect, upload.single('document'), uploadController.uploadComplianceDocument);

module.exports = router;
