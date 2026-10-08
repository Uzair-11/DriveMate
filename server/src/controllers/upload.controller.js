const imagekit = require('../config/imagekit');
const path = require('path');

// 1. Upload multiple local photos (via Multer memoryStorage)
exports.uploadLocalPhotos = async (req, res) => {
  try {
    if (!req.files || !req.files.length) {
      return res.status(400).json({
        success: false,
        message: 'No files provided for upload.'
      });
    }

    const uploadPromises = req.files.map(file => {
      const extension = path.extname(file.originalname) || '.jpg';
      const baseName = path.basename(file.originalname, extension).replace(/[^a-zA-Z0-9_-]/g, '_');
      const fileName = `${baseName}_${Date.now()}${extension}`;

      return imagekit.upload({
        file: file.buffer,
        fileName: fileName,
        folder: '/drivemate/vehicles',
        useUniqueFileName: true
      });
    });

    const results = await Promise.all(uploadPromises);

    const uploadedFiles = results.map(r => ({
      url: r.url,
      fileId: r.fileId,
      name: r.name,
      size: r.size,
      thumbnailUrl: r.thumbnailUrl || r.url
    }));

    return res.status(200).json({
      success: true,
      count: uploadedFiles.length,
      files: uploadedFiles,
      urls: uploadedFiles.map(f => f.url),
      message: `Successfully uploaded ${uploadedFiles.length} photo(s) to ImageKit.`
    });
  } catch (error) {
    console.error('[UploadController] uploadLocalPhotos error:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to upload photo(s) to ImageKit.'
    });
  }
};

// 2. Upload multiple photo URLs to ImageKit
exports.uploadLinkPhotos = async (req, res) => {
  try {
    let { urls, url } = req.body;

    let targetUrls = [];
    if (Array.isArray(urls)) {
      targetUrls = urls.filter(u => typeof u === 'string' && u.trim().startsWith('http'));
    } else if (typeof url === 'string' && url.trim().startsWith('http')) {
      targetUrls = [url.trim()];
    }

    if (!targetUrls.length) {
      return res.status(400).json({
        success: false,
        message: 'Please provide valid HTTP/HTTPS image URL(s).'
      });
    }

    const uploadPromises = targetUrls.map((imgUrl, idx) => {
      const fileName = `remote_vehicle_${Date.now()}_${idx + 1}.jpg`;
      return imagekit.upload({
        file: imgUrl,
        fileName: fileName,
        folder: '/drivemate/vehicles',
        useUniqueFileName: true
      }).catch(err => {
        console.warn(`[UploadController] Failed to rehost URL ${imgUrl}, falling back to original URL:`, err.message);
        return {
          url: imgUrl,
          fileId: null,
          name: fileName,
          fallback: true
        };
      });
    });

    const results = await Promise.all(uploadPromises);

    const uploadedFiles = results.map(r => ({
      url: r.url,
      fileId: r.fileId,
      name: r.name,
      thumbnailUrl: r.thumbnailUrl || r.url
    }));

    return res.status(200).json({
      success: true,
      count: uploadedFiles.length,
      files: uploadedFiles,
      urls: uploadedFiles.map(f => f.url),
      message: `Successfully processed ${uploadedFiles.length} photo URL(s).`
    });
  } catch (error) {
    console.error('[UploadController] uploadLinkPhotos error:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to upload image URL(s) to ImageKit.'
    });
  }
};

// 3. Upload Compliance & Regulatory Document (RC, Insurance, Permit, Fitness, PUC - PDF or Image)
exports.uploadComplianceDocument = async (req, res) => {
  try {
    const file = req.file || (req.files && req.files[0]);
    if (!file) {
      return res.status(400).json({
        success: false,
        message: 'No document file provided for upload.'
      });
    }

    const docType = req.body.doc_type || 'compliance_doc';
    const extension = path.extname(file.originalname) || (file.mimetype === 'application/pdf' ? '.pdf' : '.jpg');
    const baseName = path.basename(file.originalname, extension).replace(/[^a-zA-Z0-9_-]/g, '_');
    const fileName = `${docType}_${baseName}_${Date.now()}${extension}`;

    const uploadRes = await imagekit.upload({
      file: file.buffer,
      fileName: fileName,
      folder: '/drivemate/compliance_docs',
      useUniqueFileName: true
    });

    return res.status(200).json({
      success: true,
      url: uploadRes.url,
      fileId: uploadRes.fileId,
      name: uploadRes.name,
      size: uploadRes.size,
      docType: docType,
      message: `Document (${docType}) uploaded successfully.`
    });
  } catch (error) {
    console.error('[UploadController] uploadComplianceDocument error:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to upload document to ImageKit.'
    });
  }
};
