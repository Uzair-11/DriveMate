const crypto = require('crypto');
const {
  User,
  UserVerificationToken,
  Branch
} = require('../../models');
const {
  inMemoryStore,
  isMongoConnected,
  canUseInMemoryStore,
  hashSHA256,
  generateOtpCode
} = require('../../services/token.service');
const { signLicenseOrDocumentRecord } = require('../../config/imagekit');

const MIN_PASSWORD_LENGTH = 8;

function validatePasswordLength(password, label = 'Password') {
  if (!password || String(password).length < MIN_PASSWORD_LENGTH) {
    return {
      valid: false,
      message: `${label} must be at least ${MIN_PASSWORD_LENGTH} characters long.`
    };
  }
  return { valid: true };
}

async function findUserByEmail(email) {
  const normalizedEmail = String(email).toLowerCase().trim();
  if (isMongoConnected()) {
    return { user: await User.findOne({ email: normalizedEmail }), normalizedEmail, dbAvailable: true };
  }
  if (canUseInMemoryStore()) {
    const user = Array.from(inMemoryStore.users.values()).find(u => u.email === normalizedEmail) || null;
    return { user, normalizedEmail, dbAvailable: true };
  }
  return { user: null, normalizedEmail, dbAvailable: false };
}

async function findUserById(userId) {
  if (isMongoConnected()) {
    return { user: await User.findOne({ id: userId }), dbAvailable: true };
  }
  if (canUseInMemoryStore()) {
    return { user: inMemoryStore.users.get(userId) || null, dbAvailable: true };
  }
  return { user: null, dbAvailable: false };
}

async function issueOtpAndTokenPair({ userId, tokenType, ttlMs, replaceExisting = true }) {
  if (replaceExisting) {
    if (isMongoConnected()) {
      await UserVerificationToken.deleteMany({ user_id: userId, token_type: tokenType });
    } else if (canUseInMemoryStore()) {
      for (const [id, t] of inMemoryStore.tokens.entries()) {
        if (t.user_id === userId && t.token_type === tokenType) {
          inMemoryStore.tokens.delete(id);
        }
      }
    }
  }

  const otp = generateOtpCode();
  const rawToken = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + ttlMs);

  const tokenRecords = [
    {
      id: crypto.randomUUID(),
      user_id: userId,
      token_type: tokenType,
      token_hash: hashSHA256(rawToken),
      failed_attempts: 0,
      expires_at: expiresAt,
      used_at: null
    },
    {
      id: crypto.randomUUID(),
      user_id: userId,
      token_type: tokenType,
      token_hash: hashSHA256(otp),
      failed_attempts: 0,
      expires_at: expiresAt,
      used_at: null
    }
  ];

  if (isMongoConnected()) {
    await UserVerificationToken.insertMany(tokenRecords);
  } else {
    tokenRecords.forEach(tr => inMemoryStore.tokens.set(tr.id, tr));
  }

  return { otp, rawToken };
}

async function buildSanitizedUser(user, license = null) {
  let assignedBranch = null;
  if (user.assigned_branch_id && isMongoConnected()) {
    assignedBranch = await Branch.findOne({ id: user.assigned_branch_id }).lean();
  }

  const signedLicense = license ? signLicenseOrDocumentRecord(license) : null;

  return {
    id: user.id,
    role: user.role,
    first_name: user.first_name,
    last_name: user.last_name,
    email: user.email,
    phone_number: user.phone_number,
    is_email_verified: user.is_email_verified,
    kyc_status: user.kyc_status,
    account_status: user.account_status,
    assigned_branch_id: user.assigned_branch_id || null,
    assigned_branch: assignedBranch ? {
      id: assignedBranch.id,
      branch_name: assignedBranch.branch_name,
      branch_code: assignedBranch.branch_code,
      city: assignedBranch.city
    } : null,
    driving_license: signedLicense ? {
      id: signedLicense.id,
      license_number: signedLicense.license_number,
      category: signedLicense.license_category,
      issuing_state: signedLicense.issuing_state,
      expiry_date: signedLicense.expiry_date,
      status: signedLicense.verification_status
    } : null
  };
}

module.exports = {
  MIN_PASSWORD_LENGTH,
  validatePasswordLength,
  findUserByEmail,
  findUserById,
  issueOtpAndTokenPair,
  buildSanitizedUser
};
