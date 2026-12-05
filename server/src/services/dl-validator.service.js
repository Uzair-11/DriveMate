// Official 2-Letter Indian State & Union Territory Codes (MoRTH / Parivahan)
const INDIAN_STATE_CODES = {
  AN: 'Andaman and Nicobar Islands',
  AP: 'Andhra Pradesh',
  AR: 'Arunachal Pradesh',
  AS: 'Assam',
  BR: 'Bihar',
  CH: 'Chandigarh',
  CG: 'Chhattisgarh',
  DN: 'Dadra and Nagar Haveli',
  DD: 'Daman and Diu',
  DL: 'Delhi',
  GA: 'Goa',
  GJ: 'Gujarat',
  HR: 'Haryana',
  HP: 'Himachal Pradesh',
  JK: 'Jammu and Kashmir',
  JH: 'Jharkhand',
  KA: 'Karnataka',
  KL: 'Kerala',
  LA: 'Ladakh',
  LD: 'Lakshadweep',
  MP: 'Madhya Pradesh',
  MH: 'Maharashtra',
  MN: 'Manipur',
  ML: 'Meghalaya',
  MZ: 'Mizoram',
  NL: 'Nagaland',
  OD: 'Odisha',
  PB: 'Punjab',
  PY: 'Puducherry',
  RJ: 'Rajasthan',
  SK: 'Sikkim',
  TN: 'Tamil Nadu',
  TS: 'Telangana',
  TR: 'Tripura',
  UP: 'Uttar Pradesh',
  UK: 'Uttarakhand',
  UA: 'Uttarakhand',
  WB: 'West Bengal'
};

/**
 * Validate Indian Driving Licence Format & Expiry (Parivahan MoRTH standard).
 */
function validateIndianDrivingLicense(dlNumber, expiryDate) {
  if (!dlNumber || typeof dlNumber !== 'string') {
    return { valid: false, message: 'Driving Licence number is required.' };
  }

  const cleanDl = dlNumber.replace(/[\s\-\/]/g, '').toUpperCase();
  const dlRegex = /^[A-Z]{2}[0-9]{2}[0-9]{4}[0-9]{4,7}$/;

  if (!dlRegex.test(cleanDl) || cleanDl.length < 12 || cleanDl.length > 16) {
    return {
      valid: false,
      message: 'Invalid Driving Licence format. Indian MoRTH licence must follow 15-character Parivahan format (e.g. MH1420210012345: 2 letters State + 2 digits RTO + 4 digits Year + 7 digits Serial).'
    };
  }

  const stateCode = cleanDl.slice(0, 2);
  if (!INDIAN_STATE_CODES[stateCode]) {
    return {
      valid: false,
      message: `Invalid State/UT code '${stateCode}' in licence number. Must begin with a valid Indian state code (e.g. MH, DL, KA, GJ, HR, RJ).`
    };
  }

  const issueYear = parseInt(cleanDl.slice(4, 8), 10);
  const currentYear = new Date().getFullYear();
  if (issueYear < 1960 || issueYear > currentYear) {
    return {
      valid: false,
      message: `Invalid licence issue year (${issueYear}). Issue year must be between 1960 and ${currentYear}.`
    };
  }

  if (expiryDate) {
    const exp = new Date(expiryDate);
    if (isNaN(exp.getTime())) {
      return { valid: false, message: 'Invalid licence expiry date.' };
    }
    if (exp <= new Date()) {
      return {
        valid: false,
        message: 'Driving Licence has expired. Self-drive rentals require a valid, unexpired licence.'
      };
    }
  }

  return {
    valid: true,
    cleaned_number: cleanDl,
    state_code: stateCode,
    state_name: INDIAN_STATE_CODES[stateCode]
  };
}

module.exports = {
  INDIAN_STATE_CODES,
  validateIndianDrivingLicense
};
