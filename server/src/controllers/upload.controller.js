const path = require('path');
const imagekit = require('../config/imagekit');
const {
  validateUploadedFile,
  validateRemoteImageUrl,
  resolveDocumentUploadTarget
} = require('../services/upload-security.service');

// 1. Upload multiple local vehicle/package photos (staff/admin/owner only)
exports.uploadLocalPhotos = async (req, res) => {
  try {
    if (!['owner', 'admin', 'staff'].includes(req.user?.role)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Only authorized staff, admins, or owners may upload fleet showcase photos.'
      });
    }

    if (!req.files || !req.files.length) {
      return res.status(400).json({
        success: false,
        message: 'No files provided for upload.'
      });
    }

    const validatedFiles = [];
    for (const file of req.files) {
      const check = validateUploadedFile(file, { allowPdf: false });
      if (!check.valid) {
        return res.status(400).json({ success: false, message: check.message });
      }
      validatedFiles.push({ file, detected: check.detected });
    }

    const uploadPromises = validatedFiles.map(({ file, detected }) => {
      const rawExt = path.extname(file.originalname || '');
      const baseName = path.basename(file.originalname || 'photo', rawExt).replace(/[^a-zA-Z0-9_-]/g, '_');
      const fileName = `${baseName}_${Date.now()}${detected.ext}`;

      return imagekit.upload({
        file: file.buffer,
        fileName,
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

// 2. Upload/Rehost verified public photo URLs to ImageKit (no raw URL fallback)
exports.uploadLinkPhotos = async (req, res) => {
  try {
    if (!['owner', 'admin', 'staff'].includes(req.user?.role)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Only authorized staff, admins, or owners may rehost remote fleet photos.'
      });
    }

    const { urls, url } = req.body || {};
    let candidateUrls = [];
    if (Array.isArray(urls)) {
      candidateUrls = urls.filter(u => typeof u === 'string').map(u => u.trim()).filter(Boolean);
    } else if (typeof url === 'string' && url.trim()) {
      candidateUrls = [url.trim()];
    }

    if (!candidateUrls.length) {
      return res.status(400).json({
        success: false,
        message: 'Please provide valid public HTTP/HTTPS image URL(s).'
      });
    }
    if (candidateUrls.length > 6) {
      return res.status(400).json({
        success: false,
        message: 'A maximum of 6 remote image URLs may be uploaded per request.'
      });
    }

    const verifiedUrls = [];
    for (const rawUrl of candidateUrls) {
      const check = await validateRemoteImageUrl(rawUrl);
      if (!check.valid) {
        return res.status(400).json({ success: false, message: check.message });
      }
      verifiedUrls.push(check.normalizedUrl);
    }

    const uploadPromises = verifiedUrls.map((imgUrl, idx) => {
      const fileName = `remote_vehicle_${Date.now()}_${idx + 1}.jpg`;
      return imagekit.upload({
        file: imgUrl,
        fileName,
        folder: '/drivemate/vehicles',
        useUniqueFileName: true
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
      message: `Successfully uploaded ${uploadedFiles.length} remote photo URL(s) to ImageKit.`
    });
  } catch (error) {
    console.error('[UploadController] uploadLinkPhotos error:', error);
    return res.status(502).json({
      success: false,
      message: error.message || 'Failed to fetch and upload remote image URL(s) to ImageKit.'
    });
  }
};

// 3. Upload Private Customer KYC or Vehicle Compliance Document (Image or PDF via magic bytes)
exports.uploadComplianceDocument = async (req, res) => {
  try {
    const file = req.file || (req.files && req.files[0]);
    if (!file) {
      return res.status(400).json({
        success: false,
        message: 'No document file provided for upload.'
      });
    }

    const target = resolveDocumentUploadTarget({
      rawDocType: req.body?.document_type || req.body?.doc_type,
      userRole: req.user?.role,
      userId: req.user?.id || 'unknown'
    });
    if (!target.allowed) {
      return res.status(target.statusCode || 403).json({
        success: false,
        message: target.message
      });
    }

    const fileCheck = validateUploadedFile(file, { allowPdf: true });
    if (!fileCheck.valid) {
      return res.status(400).json({
        success: false,
        message: fileCheck.message
      });
    }

    const rawExt = path.extname(file.originalname || '');
    const baseName = path.basename(file.originalname || 'document', rawExt).replace(/[^a-zA-Z0-9_-]/g, '_');
    const fileName = `${target.docType}_${baseName}_${Date.now()}${fileCheck.detected.ext}`;

    const uploadRes = await imagekit.upload({
      file: file.buffer,
      fileName,
      folder: target.folder,
      useUniqueFileName: true,
      isPrivateFile: true
    });

    const signedUrl = imagekit.signPrivateImageKitUrl(uploadRes.url);

    return res.status(200).json({
      success: true,
      url: signedUrl,
      stored_url: uploadRes.url,
      is_private: true,
      fileId: uploadRes.fileId,
      name: uploadRes.name,
      size: uploadRes.size,
      docType: target.docType,
      category: target.category,
      message: `Document (${target.docType}) uploaded securely.`
    });
  } catch (error) {
    console.error('[UploadController] uploadComplianceDocument error:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to upload document to ImageKit.'
    });
  }
};
