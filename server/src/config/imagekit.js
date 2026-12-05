const ImageKit = require('imagekit');
const { loadEnv } = require('./env');

let imageKitInstance = null;

const PRIVATE_DOC_FOLDERS = ['/drivemate/kyc_docs', '/drivemate/compliance_docs'];
const COMPLIANCE_DOC_FIELDS = [
  'insurance_doc_url',
  'permit_doc_url',
  'fitness_doc_url',
  'puc_doc_url',
  'rc_doc_url'
];

function getImageKitInstance() {
  if (imageKitInstance) return imageKitInstance;
  loadEnv();

  const publicKey = process.env.IMAGEKIT_PUBLIC_KEY && process.env.IMAGEKIT_PUBLIC_KEY.trim();
  const privateKey = process.env.IMAGEKIT_PRIVATE_KEY && process.env.IMAGEKIT_PRIVATE_KEY.trim();
  const urlEndpoint = process.env.IMAGEKIT_URL_ENDPOINT && process.env.IMAGEKIT_URL_ENDPOINT.trim();

  if (!publicKey || !privateKey || !urlEndpoint) {
    throw new Error('ImageKit credentials (IMAGEKIT_PUBLIC_KEY, IMAGEKIT_PRIVATE_KEY, IMAGEKIT_URL_ENDPOINT) are not configured.');
  }

  imageKitInstance = new ImageKit({
    publicKey,
    privateKey,
    urlEndpoint
  });
  return imageKitInstance;
}

function stripImageKitSignature(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return rawUrl;
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.searchParams.has('ik-s') || parsed.searchParams.has('ik-t')) {
      parsed.searchParams.delete('ik-s');
      parsed.searchParams.delete('ik-t');
      return parsed.toString();
    }
    return trimmed;
  } catch {
    return trimmed;
  }
}

function isPrivateDocumentUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return PRIVATE_DOC_FOLDERS.some(prefix => parsed.pathname.includes(prefix));
  } catch {
    return PRIVATE_DOC_FOLDERS.some(prefix => rawUrl.includes(prefix));
  }
}

function signPrivateImageKitUrl(rawUrl, expireSeconds = 900) {
  if (!rawUrl || typeof rawUrl !== 'string' || !isPrivateDocumentUrl(rawUrl)) {
    return rawUrl;
  }
  const cleanUrl = stripImageKitSignature(rawUrl);
  try {
    const ik = getImageKitInstance();
    return ik.url({
      src: cleanUrl,
      signed: true,
      expireSeconds
    });
  } catch {
    return cleanUrl;
  }
}

function signLicenseOrDocumentRecord(doc, expireSeconds = 900) {
  if (!doc) return doc;
  const plain = doc.toObject ? doc.toObject() : { ...doc };
  if (plain.front_image_url) {
    plain.front_image_url = signPrivateImageKitUrl(plain.front_image_url, expireSeconds);
  }
  if (plain.back_image_url) {
    plain.back_image_url = signPrivateImageKitUrl(plain.back_image_url, expireSeconds);
  }
  return plain;
}

function signVehicleComplianceDocs(vehicle, expireSeconds = 900) {
  if (!vehicle) return vehicle;
  const plain = vehicle.toObject ? vehicle.toObject() : { ...vehicle };
  for (const field of COMPLIANCE_DOC_FIELDS) {
    if (plain[field]) {
      plain[field] = signPrivateImageKitUrl(plain[field], expireSeconds);
    }
  }
  return plain;
}

function redactVehicleComplianceDocs(vehicle) {
  if (!vehicle) return vehicle;
  const plain = vehicle.toObject ? vehicle.toObject() : { ...vehicle };
  for (const field of COMPLIANCE_DOC_FIELDS) {
    delete plain[field];
  }
  delete plain.insurance_policy_number;
  delete plain.permit_number;
  delete plain.vin_number;
  delete plain.gps_device_imei;
  delete plain.fastag_tag_id;
  return plain;
}

module.exports = {
  PRIVATE_DOC_FOLDERS,
  COMPLIANCE_DOC_FIELDS,
  upload(options) {
    return getImageKitInstance().upload(options);
  },
  url(options) {
    return getImageKitInstance().url(options);
  },
  getImageKitInstance,
  stripImageKitSignature,
  isPrivateDocumentUrl,
  signPrivateImageKitUrl,
  signLicenseOrDocumentRecord,
  signVehicleComplianceDocs,
  redactVehicleComplianceDocs
};
