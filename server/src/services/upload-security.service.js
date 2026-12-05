const dns = require('dns').promises;
const net = require('net');

const STAFF_OR_ABOVE_ROLES = ['owner', 'admin', 'staff'];

const CUSTOMER_KYC_DOC_TYPES = new Set([
  'driving_license_front',
  'driving_license_back',
  'national_id',
  'passport',
  'address_proof',
  'kyc_other'
]);

const COMPLIANCE_DOC_TYPES = new Set([
  'rc_doc',
  'rc_doc_url',
  'insurance_doc',
  'insurance_doc_url',
  'permit_doc',
  'permit_doc_url',
  'fitness_doc',
  'fitness_doc_url',
  'puc_doc',
  'puc_doc_url',
  'compliance_doc'
]);

/**
 * Inspect actual binary magic bytes rather than trusting client-supplied MIME headers or extensions.
 */
function detectFileTypeFromBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 5) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: '.jpg', mime: 'image/jpeg', category: 'image' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: '.png', mime: 'image/png', category: 'image' };
  }

  // WEBP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return { ext: '.webp', mime: 'image/webp', category: 'image' };
  }

  // GIF87a / GIF89a
  if (buffer.length >= 6) {
    const hdr6 = buffer.toString('ascii', 0, 6);
    if (hdr6 === 'GIF87a' || hdr6 === 'GIF89a') {
      return { ext: '.gif', mime: 'image/gif', category: 'image' };
    }
  }

  // PDF: %PDF-
  if (buffer.toString('ascii', 0, 5) === '%PDF-') {
    return { ext: '.pdf', mime: 'application/pdf', category: 'document' };
  }

  return null;
}

function validateUploadedFile(file, { allowPdf = false } = {}) {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
    return { valid: false, message: 'Uploaded file buffer is empty or unreadable.' };
  }

  const detected = detectFileTypeFromBuffer(file.buffer);
  if (!detected) {
    return {
      valid: false,
      message: allowPdf
        ? 'Unsupported or spoofed file content. Only genuine JPG, PNG, WEBP, GIF, or PDF files are permitted.'
        : 'Unsupported or spoofed image content. Only genuine JPG, PNG, WEBP, or GIF files are permitted.'
    };
  }

  if (!allowPdf && detected.category !== 'image') {
    return { valid: false, message: 'Only image files (JPG, PNG, WEBP, GIF) are permitted on photo endpoints.' };
  }

  const declaredMime = String(file.mimetype || '').toLowerCase();
  if (declaredMime) {
    const normalizedDeclared = declaredMime === 'image/jpg' || declaredMime === 'image/pjpeg'
      ? 'image/jpeg'
      : declaredMime;
    const isCompatible = detected.category === 'image'
      ? normalizedDeclared.startsWith('image/') && normalizedDeclared !== 'image/svg+xml'
      : normalizedDeclared === 'application/pdf';
    if (!isCompatible) {
      return {
        valid: false,
        message: `File MIME mismatch: declared "${declaredMime}" does not match actual ${detected.mime} signature.`
      };
    }
  }

  return { valid: true, detected };
}

function ipv4ToInt(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some(p => isNaN(p) || p < 0 || p > 255)) return null;
  return (((parts[0] << 24) >>> 0) + ((parts[1] << 16) >>> 0) + ((parts[2] << 8) >>> 0) + (parts[3] >>> 0)) >>> 0;
}

function isPrivateOrReservedIp(ip) {
  if (!ip) return true;
  let candidate = String(ip).trim().toLowerCase();
  if (candidate.startsWith('::ffff:')) {
    candidate = candidate.slice(7);
  }

  const version = net.isIP(candidate);
  if (version === 4) {
    const n = ipv4ToInt(candidate);
    if (n == null) return true;
    // 0.0.0.0/8, 10.0.0.0/8, 100.64.0.0/10, 127.0.0.0/8, 169.254.0.0/16, 172.16.0.0/12, 192.168.0.0/16, >=224.0.0.0 (multicast/reserved)
    const first = (n >>> 24) & 0xff;
    const second = (n >>> 16) & 0xff;
    if (first === 0 || first === 10 || first === 127) return true;
    if (first === 100 && second >= 64 && second <= 127) return true;
    if (first === 169 && second === 254) return true;
    if (first === 172 && second >= 16 && second <= 31) return true;
    if (first === 192 && second === 168) return true;
    if (first === 192 && second === 0) return true;
    if (first === 198 && (second === 18 || second === 19)) return true;
    if (first >= 224) return true;
    return false;
  }

  if (version === 6) {
    if (candidate === '::' || candidate === '::1') return true;
    if (candidate.startsWith('fe80') || candidate.startsWith('fc') || candidate.startsWith('fd')) return true;
    if (candidate.startsWith('ff')) return true;
    return false;
  }

  return true;
}

async function validateRemoteImageUrl(rawUrl, dnsLookup = dns.lookup) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { valid: false, message: 'Image URL must be a non-empty string.' };
  }

  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { valid: false, message: 'Malformed image URL.' };
  }

  if (!['https:', 'http:'].includes(parsed.protocol)) {
    return { valid: false, message: 'Only HTTP/HTTPS image URLs are allowed.' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, message: 'Credentials embedded in image URLs are not permitted.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return { valid: false, message: 'Internal or loopback hosts are not permitted.' };
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      return { valid: false, message: 'Private or reserved IP addresses are not permitted.' };
    }
    return { valid: true, normalizedUrl: parsed.toString() };
  }

  try {
    const records = await dnsLookup(host, { all: true });
    if (!Array.isArray(records) || records.length === 0) {
      return { valid: false, message: 'Hostname did not resolve to any IP address.' };
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        return { valid: false, message: 'Resolved host IP falls within a private or restricted network.' };
      }
    }
    return { valid: true, normalizedUrl: parsed.toString() };
  } catch (err) {
    return { valid: false, message: `Unable to resolve remote host (${err.message}).` };
  }
}

function resolveDocumentUploadTarget({ rawDocType, userRole, userId }) {
  const docType = String(rawDocType || '').trim().toLowerCase();
  if (!docType) {
    return {
      allowed: false,
      statusCode: 400,
      message: 'Explicit document_type (or doc_type) is required for document uploads.'
    };
  }

  if (CUSTOMER_KYC_DOC_TYPES.has(docType)) {
    return {
      allowed: true,
      docType,
      folder: `/drivemate/kyc_docs/${userId}`,
      isPrivateFile: true,
      category: 'kyc'
    };
  }

  if (COMPLIANCE_DOC_TYPES.has(docType)) {
    if (!STAFF_OR_ABOVE_ROLES.includes(userRole)) {
      return {
        allowed: false,
        statusCode: 403,
        message: 'Access denied: Only fleet staff, operations admins, or owners may upload vehicle compliance documents.'
      };
    }
    return {
      allowed: true,
      docType,
      folder: '/drivemate/compliance_docs',
      isPrivateFile: true,
      category: 'compliance'
    };
  }

  return {
    allowed: false,
    statusCode: 400,
    message: `Unsupported document type "${docType}".`
  };
}

module.exports = {
  CUSTOMER_KYC_DOC_TYPES,
  COMPLIANCE_DOC_TYPES,
  detectFileTypeFromBuffer,
  validateUploadedFile,
  isPrivateOrReservedIp,
  validateRemoteImageUrl,
  resolveDocumentUploadTarget
};
