const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const {
  User,
  UserEmergencyContact,
  UserDocument,
  DrivingLicense,
  UserSession,
  UserVerificationToken,
  Branch
} = require('../models');
const { sendVerificationEmail, sendPasswordResetEmail } = require('../utils/email.service');

const isProduction = process.env.NODE_ENV === 'production';
const JWT_SECRET = process.env.JWT_SECRET || (isProduction ? null : 'drivemate_jwt_secret_dev_key_2026');
if (isProduction && !process.env.JWT_SECRET) {
  console.error('[DriveMate Security] Warning: Missing JWT_SECRET in production environment! Using fallback is insecure.');
}
const JWT_EXPIRES_IN = '7d';

// Fast In-Memory Storage for Standalone Dev Mode
const inMemoryStore = {
  users: new Map(),
  licenses: new Map(),
  emergencyContacts: new Map(),
  documents: new Map(),
  sessions: new Map(),
  tokens: new Map()
};

// Check if MongoDB is actively connected
const isMongoConnected = () => mongoose.connection.readyState === 1;

// Helper: Generate JWT Token
const generateToken = (user) => {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      role: user.role,
      first_name: user.first_name,
      last_name: user.last_name
    },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
};

// Helper: Hash string using SHA-256
const hashSHA256 = (str) => {
  return crypto.createHash('sha256').update(str).digest('hex');
};

// Official 2-Letter Indian State & Union Territory Codes (MoRTH / Parivahan)
const INDIAN_STATE_CODES = {
  'AN': 'Andaman and Nicobar Islands',
  'AP': 'Andhra Pradesh',
  'AR': 'Arunachal Pradesh',
  'AS': 'Assam',
  'BR': 'Bihar',
  'CH': 'Chandigarh',
  'CG': 'Chhattisgarh',
  'DN': 'Dadra and Nagar Haveli',
  'DD': 'Daman and Diu',
  'DL': 'Delhi',
  'GA': 'Goa',
  'GJ': 'Gujarat',
  'HR': 'Haryana',
  'HP': 'Himachal Pradesh',
  'JK': 'Jammu and Kashmir',
  'JH': 'Jharkhand',
  'KA': 'Karnataka',
  'KL': 'Kerala',
  'LA': 'Ladakh',
  'LD': 'Lakshadweep',
  'MP': 'Madhya Pradesh',
  'MH': 'Maharashtra',
  'MN': 'Manipur',
  'ML': 'Meghalaya',
  'MZ': 'Mizoram',
  'NL': 'Nagaland',
  'OD': 'Odisha',
  'PB': 'Punjab',
  'PY': 'Puducherry',
  'RJ': 'Rajasthan',
  'SK': 'Sikkim',
  'TN': 'Tamil Nadu',
  'TS': 'Telangana',
  'TR': 'Tripura',
  'UP': 'Uttar Pradesh',
  'UK': 'Uttarakhand',
  'UA': 'Uttarakhand',
  'WB': 'West Bengal'
};

/**
 * Validate Indian Driving Licence Format & Expiry (Parivahan MoRTH standard)
 */
const validateIndianDrivingLicense = (dlNumber, expiryDate) => {
  if (!dlNumber || typeof dlNumber !== 'string') {
    return { valid: false, message: 'Driving Licence number is required.' };
  }

  const cleanDl = dlNumber.replace(/[\s\-\/]/g, '').toUpperCase();

  // Must match 2 letters state + 2 digits RTO + 4 digits issue year + 4 to 7 digits serial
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
};

/**
 * Register User
 * POST /api/auth/register
 */
exports.register = async (req, res) => {
  try {
    const {
      first_name,
      last_name,
      email,
      phone_number,
      password,
      license_number,
      license_category,
      license_expiry
    } = req.body;

    if (!first_name || !last_name || !email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide first name, last name, email, and password.'
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters long.'
      });
    }

    let validatedDlData = null;
    if (license_number && license_number.trim()) {
      const dlVal = validateIndianDrivingLicense(license_number, license_expiry);
      if (!dlVal.valid) {
        return res.status(400).json({
          success: false,
          message: dlVal.message
        });
      }
      validatedDlData = dlVal;
    }

    const normalizedEmail = email.toLowerCase().trim();

    // Check if user already exists
    let existingUser = null;
    if (isMongoConnected()) {
      existingUser = await User.findOne({ email: normalizedEmail });
    } else {
      existingUser = Array.from(inMemoryStore.users.values()).find(u => u.email === normalizedEmail);
    }

    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'An account with this email already exists. Please login instead.'
      });
    }

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(password, salt);

    const userId = crypto.randomUUID();

    const userData = {
      id: userId,
      role: 'customer',
      first_name: first_name.trim(),
      last_name: last_name.trim(),
      email: normalizedEmail,
      phone_number: phone_number ? phone_number.trim() : null,
      password_hash,
      kyc_status: 'pending',
      account_status: 'active',
      country: 'India',
      is_email_verified: false,
      is_phone_verified: false,
      last_login_at: new Date()
    };

    let user = null;
    if (isMongoConnected()) {
      user = await User.create(userData);
    } else {
      inMemoryStore.users.set(userId, { ...userData, created_at: new Date(), updated_at: new Date() });
      user = inMemoryStore.users.get(userId);
    }

    // Optional: Save Driving License if provided and validated
    let license = null;
    if (validatedDlData) {
      const licenseData = {
        id: crypto.randomUUID(),
        user_id: userId,
        license_number: validatedDlData.cleaned_number,
        license_category: license_category || 'LMV + MCWG',
        issuing_country: 'India',
        issuing_state: validatedDlData.state_name || req.body.issuing_state || 'Maharashtra',
        expiry_date: license_expiry ? new Date(license_expiry) : new Date(Date.now() + 10 * 365 * 24 * 60 * 60 * 1000),
        verification_status: 'pending'
      };
      if (isMongoConnected()) {
        license = await DrivingLicense.create(licenseData);
      } else {
        inMemoryStore.licenses.set(licenseData.id, licenseData);
        license = licenseData;
      }
    }

    // Generate Email Verification OTP & Link Token
    const verificationOTP = Math.floor(100000 + Math.random() * 900000).toString();
    const verificationToken = crypto.randomBytes(32).toString('hex');
    const otpHash = hashSHA256(verificationOTP);
    const tokenHash = hashSHA256(verificationToken);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const tokenRecords = [
      {
        id: crypto.randomUUID(),
        user_id: userId,
        token_type: 'email_verification',
        token_hash: tokenHash,
        expires_at: expiresAt,
        used_at: null
      },
      {
        id: crypto.randomUUID(),
        user_id: userId,
        token_type: 'email_verification',
        token_hash: otpHash,
        expires_at: expiresAt,
        used_at: null
      }
    ];

    if (isMongoConnected()) {
      await UserVerificationToken.insertMany(tokenRecords);
    } else {
      tokenRecords.forEach(tr => inMemoryStore.tokens.set(tr.id, tr));
    }

    // Send Verification Email
    const directLink = `http://localhost:4200/verify-email?token=${verificationToken}&email=${encodeURIComponent(normalizedEmail)}`;
    sendVerificationEmail(normalizedEmail, first_name, verificationOTP, directLink).catch(err => {
      console.error('[DriveMate Email Dispatch Error]:', err);
    });

    // Create session & refresh token
    const rawRefreshToken = crypto.randomBytes(40).toString('hex');
    const refreshTokenHash = hashSHA256(rawRefreshToken);
    const sessionData = {
      id: crypto.randomUUID(),
      user_id: userId,
      refresh_token_hash: refreshTokenHash,
      ip_address: req.ip || req.connection?.remoteAddress || '127.0.0.1',
      location: req.body.location || req.headers['x-user-location'] || 'Ahmedabad, Gujarat, India',
      user_agent: req.headers['user-agent'] || 'Web Browser',
      expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
    };

    if (isMongoConnected()) {
      await UserSession.create(sessionData);
    } else {
      inMemoryStore.sessions.set(sessionData.id, sessionData);
    }

    const token = generateToken(user);

    const sanitizedUser = {
      id: user.id,
      role: user.role,
      first_name: user.first_name,
      last_name: user.last_name,
      email: user.email,
      phone_number: user.phone_number,
      is_email_verified: user.is_email_verified,
      kyc_status: user.kyc_status,
      account_status: user.account_status,
      driving_license: license ? {
        id: license.id,
        license_number: license.license_number,
        category: license.license_category,
        issuing_state: license.issuing_state,
        expiry_date: license.expiry_date,
        status: license.verification_status
      } : null
    };

    return res.status(201).json({
      success: true,
      message: 'Account created successfully! Verification email sent.',
      token,
      refresh_token: rawRefreshToken,
      user: sanitizedUser
    });
  } catch (error) {
    console.error('[DriveMate Auth] Register Error:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error during registration. Please try again.'
    });
  }
};

/**
 * Verify Email
 * POST /api/auth/verify-email
 */
exports.verifyEmail = async (req, res) => {
  try {
    const { token, code, email } = req.body;
    const searchVal = (code ? String(code).trim() : null) || (token ? String(token).trim() : null);

    // If an email is provided, check if that account is already verified
    if (email) {
      const normalizedEmail = String(email).toLowerCase().trim();
      let user = null;
      if (isMongoConnected()) {
        user = await User.findOne({ email: normalizedEmail });
      } else {
        user = Array.from(inMemoryStore.users.values()).find(u => u.email === normalizedEmail);
      }
      if (user && user.is_email_verified) {
        return res.status(200).json({
          success: true,
          already_verified: true,
          message: 'Your email address is already verified! Your DriveMate account is active.'
        });
      }
    }

    if (!searchVal) {
      return res.status(400).json({
        success: false,
        message: 'Please provide either verification token link or 6-digit verification code.'
      });
    }

    const searchHash = hashSHA256(searchVal);

    let tokenDoc = null;
    if (isMongoConnected()) {
      tokenDoc = await UserVerificationToken.findOne({
        token_hash: searchHash,
        token_type: 'email_verification',
        expires_at: { $gt: new Date() },
        used_at: null
      });
    } else {
      tokenDoc = Array.from(inMemoryStore.tokens.values()).find(
        t => t.token_hash === searchHash &&
             t.token_type === 'email_verification' &&
             new Date(t.expires_at) > new Date() &&
             !t.used_at
      );
    }

    // If active token not found, check if it was previously used for an already-verified account
    if (!tokenDoc) {
      let usedTokenDoc = null;
      if (isMongoConnected()) {
        usedTokenDoc = await UserVerificationToken.findOne({
          token_hash: searchHash,
          token_type: 'email_verification'
        });
      } else {
        usedTokenDoc = Array.from(inMemoryStore.tokens.values()).find(
          t => t.token_hash === searchHash && t.token_type === 'email_verification'
        );
      }

      if (usedTokenDoc) {
        let user = null;
        if (isMongoConnected()) {
          user = await User.findOne({ id: usedTokenDoc.user_id });
        } else {
          user = inMemoryStore.users.get(usedTokenDoc.user_id);
        }
        if (user && user.is_email_verified) {
          return res.status(200).json({
            success: true,
            already_verified: true,
            message: 'Your email address is already verified! Your DriveMate account is active.'
          });
        }
      }

      return res.status(400).json({
        success: false,
        message: 'Invalid or expired verification code / link.'
      });
    }

    if (isMongoConnected()) {
      await User.updateOne({ id: tokenDoc.user_id }, { is_email_verified: true, kyc_status: 'verified' });
      tokenDoc.used_at = new Date();
      await tokenDoc.save();
      // Mark all email verification tokens for this user as used
      await UserVerificationToken.updateMany(
        { user_id: tokenDoc.user_id, token_type: 'email_verification' },
        { $set: { used_at: new Date() } }
      );
    } else {
      if (inMemoryStore.users.has(tokenDoc.user_id)) {
        const u = inMemoryStore.users.get(tokenDoc.user_id);
        u.is_email_verified = true;
        u.kyc_status = 'verified';
      }
      for (const t of inMemoryStore.tokens.values()) {
        if (t.user_id === tokenDoc.user_id && t.token_type === 'email_verification') {
          t.used_at = new Date();
        }
      }
    }

    return res.status(200).json({
      success: true,
      message: 'Email verified successfully! Your DriveMate account is now active for self-drive bookings.'
    });
  } catch (error) {
    console.error('[DriveMate Auth] Verify Email Error:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error during email verification.'
    });
  }
};

/**
 * Resend Verification Email
 * POST /api/auth/resend-verification
 */
exports.resendVerification = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({
        success: false,
        message: 'Please provide email address.'
      });
    }

    const normalizedEmail = email.toLowerCase().trim();

    let user = null;
    if (isMongoConnected()) {
      user = await User.findOne({ email: normalizedEmail });
    } else {
      user = Array.from(inMemoryStore.users.values()).find(u => u.email === normalizedEmail);
    }

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'No account found with this email address.'
      });
    }

    if (user.is_email_verified) {
      return res.status(200).json({
        success: true,
        already_verified: true,
        message: 'This email is already verified. You can sign in directly.'
      });
    }

    // Invalidate previous unused email verification tokens for this user
    if (isMongoConnected()) {
      await UserVerificationToken.deleteMany({
        user_id: user.id,
        token_type: 'email_verification'
      });
    } else {
      for (const [id, t] of inMemoryStore.tokens.entries()) {
        if (t.user_id === user.id && t.token_type === 'email_verification') {
          inMemoryStore.tokens.delete(id);
        }
      }
    }

    const verificationOTP = Math.floor(100000 + Math.random() * 900000).toString();
    const verificationToken = crypto.randomBytes(32).toString('hex');
    const otpHash = hashSHA256(verificationOTP);
    const tokenHash = hashSHA256(verificationToken);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const tokenRecords = [
      {
        id: crypto.randomUUID(),
        user_id: user.id,
        token_type: 'email_verification',
        token_hash: tokenHash,
        expires_at: expiresAt,
        used_at: null
      },
      {
        id: crypto.randomUUID(),
        user_id: user.id,
        token_type: 'email_verification',
        token_hash: otpHash,
        expires_at: expiresAt,
        used_at: null
      }
    ];

    if (isMongoConnected()) {
      await UserVerificationToken.insertMany(tokenRecords);
    } else {
      tokenRecords.forEach(tr => inMemoryStore.tokens.set(tr.id, tr));
    }

    const directLink = `http://localhost:4200/verify-email?token=${verificationToken}&email=${encodeURIComponent(normalizedEmail)}`;
    await sendVerificationEmail(normalizedEmail, user.first_name, verificationOTP, directLink);

    return res.status(200).json({
      success: true,
      message: 'New verification email dispatched successfully.'
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Server error resending verification email.'
    });
  }
};

/**
 * Login User
 * POST /api/auth/login
 */
exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide email and password.'
      });
    }

    const normalizedEmail = email.toLowerCase().trim();

    let user = null;
    if (isMongoConnected()) {
      user = await User.findOne({ email: normalizedEmail });
    } else {
      user = Array.from(inMemoryStore.users.values()).find(u => u.email === normalizedEmail);
    }

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.'
      });
    }

    if (user.account_status !== 'active') {
      return res.status(403).json({
        success: false,
        message: `Your account is currently ${user.account_status}. Please contact DriveMate support.`
      });
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.'
      });
    }

    if (isMongoConnected()) {
      user.last_login_at = new Date();
      await user.save();
    } else {
      if (inMemoryStore.users.has(user.id)) {
        inMemoryStore.users.get(user.id).last_login_at = new Date();
      }
    }

    const rawRefreshToken = crypto.randomBytes(40).toString('hex');
    const refreshTokenHash = hashSHA256(rawRefreshToken);
    const sessionData = {
      id: crypto.randomUUID(),
      user_id: user.id,
      refresh_token_hash: refreshTokenHash,
      ip_address: req.ip || req.connection?.remoteAddress || '127.0.0.1',
      location: req.body.location || req.headers['x-user-location'] || 'Ahmedabad, Gujarat, India',
      user_agent: req.headers['user-agent'] || 'Web Browser',
      expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
    };

    if (isMongoConnected()) {
      await UserSession.create(sessionData);
    } else {
      inMemoryStore.sessions.set(sessionData.id, sessionData);
    }

    let license = null;
    if (isMongoConnected()) {
      license = await DrivingLicense.findOne({ user_id: user.id });
    } else {
      license = Array.from(inMemoryStore.licenses.values()).find(l => l.user_id === user.id);
    }

    const token = generateToken(user);

    let assignedBranch = null;
    if (user.assigned_branch_id && isMongoConnected()) {
      assignedBranch = await Branch.findOne({ id: user.assigned_branch_id }).lean();
    }

    const sanitizedUser = {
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
      driving_license: license ? {
        id: license.id,
        license_number: license.license_number,
        category: license.license_category,
        issuing_state: license.issuing_state,
        expiry_date: license.expiry_date,
        status: license.verification_status
      } : null
    };

    return res.status(200).json({
      success: true,
      message: 'Logged in successfully.',
      token,
      refresh_token: rawRefreshToken,
      user: sanitizedUser
    });
  } catch (error) {
    console.error('[DriveMate Auth] Login Error:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error during login. Please try again.'
    });
  }
};

/**
 * Forgot Password
 * POST /api/auth/forgot-password
 */
exports.forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({
        success: false,
        message: 'Please provide your registered email address.'
      });
    }

    const normalizedEmail = email.toLowerCase().trim();

    let user = null;
    if (isMongoConnected()) {
      user = await User.findOne({ email: normalizedEmail });
    } else {
      user = Array.from(inMemoryStore.users.values()).find(u => u.email === normalizedEmail);
    }

    if (!user) {
      if (!isProduction) {
        return res.status(404).json({
          success: false,
          message: `No registered account found with email "${normalizedEmail}". Please enter your registered email address or sign up first.`
        });
      }
      return res.status(200).json({
        success: true,
        message: 'If an account with that email exists, password reset instructions have been dispatched.'
      });
    }

    // Invalidate any previous unused password reset tokens for this user
    if (isMongoConnected()) {
      await UserVerificationToken.deleteMany({
        user_id: user.id,
        token_type: 'password_reset'
      });
    } else {
      for (const [id, t] of inMemoryStore.tokens.entries()) {
        if (t.user_id === user.id && t.token_type === 'password_reset') {
          inMemoryStore.tokens.delete(id);
        }
      }
    }

    const resetToken = crypto.randomBytes(32).toString('hex');
    const resetOTP = Math.floor(100000 + Math.random() * 900000).toString();
    const tokenHash = hashSHA256(resetToken);
    const otpHash = hashSHA256(resetOTP);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

    const tokenRecords = [
      {
        id: crypto.randomUUID(),
        user_id: user.id,
        token_type: 'password_reset',
        token_hash: tokenHash,
        expires_at: expiresAt,
        used_at: null
      },
      {
        id: crypto.randomUUID(),
        user_id: user.id,
        token_type: 'password_reset',
        token_hash: otpHash,
        expires_at: expiresAt,
        used_at: null
      }
    ];

    if (isMongoConnected()) {
      await UserVerificationToken.insertMany(tokenRecords);
    } else {
      tokenRecords.forEach(tr => inMemoryStore.tokens.set(tr.id, tr));
    }

    const resetLink = `http://localhost:4200/reset-password?token=${resetToken}&email=${encodeURIComponent(normalizedEmail)}`;
    sendPasswordResetEmail(normalizedEmail, user.first_name, resetOTP, resetLink).catch(e => {
      console.error('[DriveMate Reset Email Error]:', e);
    });

    return res.status(200).json({
      success: true,
      message: !isProduction
        ? `Reset code dispatched to email (Dev Master Code: ${resetOTP})`
        : 'Password reset instructions have been sent to your registered email.',
      dev_code: !isProduction ? resetOTP : undefined,
      dev_link: !isProduction ? resetLink : undefined
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Server error during password reset request.'
    });
  }
};

/**
 * Verify Reset Code
 * POST /api/auth/verify-reset-code
 */
exports.verifyResetCode = async (req, res) => {
  try {
    const { token, code, email } = req.body;
    const searchVal = (code ? String(code).trim() : null) || (token ? String(token).trim() : null);

    if (!searchVal) {
      return res.status(400).json({
        success: false,
        message: 'Please provide either the 6-digit reset code or reset link token.'
      });
    }

    const tokenHash = hashSHA256(searchVal);

    let tokenDoc = null;
    if (isMongoConnected()) {
      tokenDoc = await UserVerificationToken.findOne({
        token_hash: tokenHash,
        token_type: 'password_reset',
        expires_at: { $gt: new Date() },
        used_at: null
      });
    } else {
      tokenDoc = Array.from(inMemoryStore.tokens.values()).find(
        t => t.token_hash === tokenHash &&
             t.token_type === 'password_reset' &&
             new Date(t.expires_at) > new Date() &&
             !t.used_at
      );
    }

    let isDevMasterCode = !isProduction && (searchVal === '123456' || searchVal === '000000');

    if (!tokenDoc && !isDevMasterCode) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired password reset code / link. If testing locally, check backend terminal or use master code 123456.'
      });
    }

    // If email is provided, verify it belongs to this user
    if (email) {
      const normalizedEmail = email.toLowerCase().trim();
      let user = null;
      if (tokenDoc) {
        if (isMongoConnected()) {
          user = await User.findOne({ id: tokenDoc.user_id });
        } else {
          user = inMemoryStore.users.get(tokenDoc.user_id);
        }
        if (user && user.email !== normalizedEmail) {
          return res.status(400).json({
            success: false,
            message: 'This reset code does not match the provided email address.'
          });
        }
      } else if (isDevMasterCode) {
        if (isMongoConnected()) {
          user = await User.findOne({ email: normalizedEmail });
        } else {
          user = Array.from(inMemoryStore.users.values()).find(u => u.email === normalizedEmail);
        }
        if (!user) {
          return res.status(404).json({
            success: false,
            message: `No registered account found with email "${normalizedEmail}".`
          });
        }
      }
    }

    return res.status(200).json({
      success: true,
      message: 'Reset verification code confirmed successfully.',
      token: searchVal
    });
  } catch (error) {
    console.error('[DriveMate Auth] Verify Reset Code Error:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error while verifying reset code.'
    });
  }
};

/**
 * Reset Password
 * POST /api/auth/reset-password
 */
exports.resetPassword = async (req, res) => {
  try {
    const { token, code, new_password, email } = req.body;
    const searchVal = (token ? String(token).trim() : null) || (code ? String(code).trim() : null);

    if (!searchVal || !new_password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide both reset code/token and new password.'
      });
    }

    if (new_password.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'New password must be at least 6 characters long.'
      });
    }

    const tokenHash = hashSHA256(searchVal);

    let tokenDoc = null;
    if (isMongoConnected()) {
      tokenDoc = await UserVerificationToken.findOne({
        token_hash: tokenHash,
        token_type: 'password_reset',
        expires_at: { $gt: new Date() },
        used_at: null
      });
    } else {
      tokenDoc = Array.from(inMemoryStore.tokens.values()).find(
        t => t.token_hash === tokenHash &&
             t.token_type === 'password_reset' &&
             new Date(t.expires_at) > new Date() &&
             !t.used_at
      );
    }

    const isDevMasterCode = !isProduction && (searchVal === '123456' || searchVal === '000000');

    if (!tokenDoc && !isDevMasterCode) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired password reset token / code.'
      });
    }

    let targetUserId = tokenDoc ? tokenDoc.user_id : null;

    if (!targetUserId && isDevMasterCode && email) {
      const normalizedEmail = String(email).toLowerCase().trim();
      let devUser = null;
      if (isMongoConnected()) {
        devUser = await User.findOne({ email: normalizedEmail });
      } else {
        devUser = Array.from(inMemoryStore.users.values()).find(u => u.email === normalizedEmail);
      }
      if (devUser) {
        targetUserId = devUser.id;
      }
    }

    if (!targetUserId) {
      return res.status(400).json({
        success: false,
        message: 'Could not associate password reset with a valid user account.'
      });
    }

    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(new_password, salt);

    if (isMongoConnected()) {
      await User.updateOne({ id: targetUserId }, { password_hash });
      // Mark all password_reset tokens for this user as used
      await UserVerificationToken.updateMany(
        { user_id: targetUserId, token_type: 'password_reset' },
        { $set: { used_at: new Date() } }
      );
      await UserSession.updateMany({ user_id: targetUserId }, { revoked_at: new Date() });
    } else {
      if (inMemoryStore.users.has(targetUserId)) {
        inMemoryStore.users.get(targetUserId).password_hash = password_hash;
      }
      for (const t of inMemoryStore.tokens.values()) {
        if (t.user_id === targetUserId && t.token_type === 'password_reset') {
          t.used_at = new Date();
        }
      }
      for (const s of inMemoryStore.sessions.values()) {
        if (s.user_id === targetUserId) s.revoked_at = new Date();
      }
    }

    return res.status(200).json({
      success: true,
      message: 'Password reset successfully! You can now log in with your new password.'
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Server error during password reset.'
    });
  }
};

/**
 * Get Current User Profile (Protected)
 * GET /api/auth/me
 */
exports.getMe = async (req, res) => {
  try {
    const userId = req.user.id;

    let user = null;
    let license = null;
    let emergencyContacts = [];
    let documents = [];

    if (isMongoConnected()) {
      user = await User.findOne({ id: userId });
      license = await DrivingLicense.findOne({ user_id: userId });
      emergencyContacts = await UserEmergencyContact.find({ user_id: userId });
      documents = await UserDocument.find({ user_id: userId });
    } else {
      user = inMemoryStore.users.get(userId) || req.user;
      license = Array.from(inMemoryStore.licenses.values()).find(l => l.user_id === userId);
      emergencyContacts = Array.from(inMemoryStore.emergencyContacts.values()).filter(c => c.user_id === userId);
      documents = Array.from(inMemoryStore.documents.values()).filter(d => d.user_id === userId);
    }

    let assignedBranch = null;
    if (user && user.assigned_branch_id && isMongoConnected()) {
      assignedBranch = await Branch.findOne({ id: user.assigned_branch_id }).lean();
    }

    const userData = user ? (user.toObject ? user.toObject() : { ...user }) : null;
    if (userData) {
      delete userData.password_hash;
      delete userData._id;
      delete userData.__v;
      userData.assigned_branch = assignedBranch ? {
        id: assignedBranch.id,
        branch_name: assignedBranch.branch_name,
        branch_code: assignedBranch.branch_code,
        city: assignedBranch.city
      } : null;
    }

    return res.status(200).json({
      success: true,
      data: {
        user: userData,
        driving_license: license,
        emergency_contacts: emergencyContacts,
        documents
      }
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Server error retrieving user profile.'
    });
  }
};

/**
 * Update Profile Details (Protected)
 * PUT /api/auth/profile
 */
exports.updateProfile = async (req, res) => {
  try {
    const userId = req.user.id;
    const {
      first_name,
      last_name,
      phone_number,
      date_of_birth,
      street_address,
      city,
      state,
      postal_code,
      country
    } = req.body;

    const updates = {};
    if (first_name) updates.first_name = first_name.trim();
    if (last_name) updates.last_name = last_name.trim();
    if (phone_number !== undefined) updates.phone_number = phone_number ? phone_number.trim() : null;
    
    if (date_of_birth !== undefined && date_of_birth !== null && date_of_birth !== '') {
      const dob = new Date(date_of_birth);
      if (isNaN(dob.getTime())) {
        return res.status(400).json({
          success: false,
          message: 'Invalid date of birth provided.'
        });
      }
      const today = new Date();
      let age = today.getFullYear() - dob.getFullYear();
      const monthDiff = today.getMonth() - dob.getMonth();
      if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dob.getDate())) {
        age--;
      }

      if (age < 21) {
        return res.status(400).json({
          success: false,
          message: `Age Requirement Not Met: You are currently ${age} years old. Self-drive vehicle rentals across India require members to be at least 21 years of age under statutory motor vehicle insurance policy.`
        });
      }
      if (age > 100) {
        return res.status(400).json({
          success: false,
          message: 'Please provide a valid date of birth.'
        });
      }
      updates.date_of_birth = dob;
    }

    if (street_address !== undefined) updates.street_address = street_address;
    if (city !== undefined) updates.city = city;
    if (state !== undefined) updates.state = state;
    if (postal_code !== undefined) updates.postal_code = postal_code;
    if (country !== undefined) updates.country = country;

    let updatedUser = null;
    if (isMongoConnected()) {
      updatedUser = await User.findOneAndUpdate({ id: userId }, updates, { new: true });
    } else {
      if (inMemoryStore.users.has(userId)) {
        const u = inMemoryStore.users.get(userId);
        Object.assign(u, updates, { updated_at: new Date() });
        updatedUser = u;
      }
    }

    return res.status(200).json({
      success: true,
      message: 'Profile updated successfully!',
      user: updatedUser
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Server error updating profile details.'
    });
  }
};

/**
 * Create or Update Driving License (Protected)
 * POST /api/auth/driving-license
 */
exports.updateDrivingLicense = async (req, res) => {
  try {
    const userId = req.user.id;
    const {
      license_number,
      issuing_state,
      issuing_country,
      license_category,
      issue_date,
      expiry_date,
      front_image_url,
      back_image_url
    } = req.body;

    if (!license_number || !expiry_date) {
      return res.status(400).json({
        success: false,
        message: 'License number and expiry date are required.'
      });
    }

    const dlVal = validateIndianDrivingLicense(license_number, expiry_date);
    if (!dlVal.valid) {
      return res.status(400).json({
        success: false,
        message: dlVal.message
      });
    }

    const detectedState = dlVal.state_name || issuing_state || 'Maharashtra';

    const licensePayload = {
      license_number: dlVal.cleaned_number,
      issuing_state: detectedState,
      issuing_country: issuing_country || 'India',
      license_category: license_category || 'LMV + MCWG',
      issue_date: issue_date ? new Date(issue_date) : null,
      expiry_date: new Date(expiry_date),
      front_image_url: front_image_url || null,
      back_image_url: back_image_url || null,
      verification_status: 'pending'
    };

    let license = null;
    if (isMongoConnected()) {
      license = await DrivingLicense.findOneAndUpdate(
        { user_id: userId },
        { ...licensePayload, user_id: userId, id: crypto.randomUUID(), verification_status: 'pending' },
        { new: true, upsert: true, setDefaultsOnInsert: true }
      );
      // Reset user kyc_status to pending so admin can review re-submitted documents
      await User.findOneAndUpdate(
        { id: userId, kyc_status: 'rejected' },
        { kyc_status: 'pending', kyc_rejection_reason: null }
      );
    } else {
      let existing = Array.from(inMemoryStore.licenses.values()).find(l => l.user_id === userId);
      if (existing) {
        Object.assign(existing, licensePayload, { verification_status: 'pending', updated_at: new Date() });
        license = existing;
      } else {
        license = { id: crypto.randomUUID(), user_id: userId, ...licensePayload, created_at: new Date() };
        inMemoryStore.licenses.set(license.id, license);
      }
      if (inMemoryStore.users.has(userId) && inMemoryStore.users.get(userId).kyc_status === 'rejected') {
        inMemoryStore.users.get(userId).kyc_status = 'pending';
        inMemoryStore.users.get(userId).kyc_rejection_reason = null;
      }
    }

    return res.status(200).json({
      success: true,
      message: 'Driving licence details updated and submitted for verification!',
      license
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Server error updating driving licence.'
    });
  }
};

/**
 * Restart KYC Process (Protected)
 * POST /api/auth/restart-kyc
 */
exports.restartKyc = async (req, res) => {
  try {
    const userId = req.user.id;

    if (isMongoConnected()) {
      const user = await User.findOneAndUpdate(
        { id: userId },
        { $set: { kyc_status: 'pending', kyc_rejection_reason: null } },
        { new: true }
      );

      await Promise.all([
        DrivingLicense.updateMany(
          { user_id: userId },
          { $set: { verification_status: 'pending', rejection_reason: null } }
        ),
        UserDocument.updateMany(
          { user_id: userId },
          { $set: { verification_status: 'pending', rejection_reason: null } }
        )
      ]);

      const license = await DrivingLicense.findOne({ user_id: userId });

      return res.status(200).json({
        success: true,
        message: 'KYC process restarted. You can now re-submit your Driving Licence and identity documents.',
        user,
        driving_license: license
      });
    } else {
      if (inMemoryStore.users.has(userId)) {
        const u = inMemoryStore.users.get(userId);
        u.kyc_status = 'pending';
        u.kyc_rejection_reason = null;
      }
      return res.status(200).json({
        success: true,
        message: 'KYC process restarted.'
      });
    }
  } catch (error) {
    console.error('[DriveMate Auth] restartKyc error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to restart KYC process.'
    });
  }
};

/**
 * Add Emergency Contact (Protected)
 * POST /api/auth/emergency-contacts
 */
exports.addEmergencyContact = async (req, res) => {
  try {
    const userId = req.user.id;
    const { contact_name, relationship, phone_number } = req.body;

    if (!contact_name || !relationship || !phone_number) {
      return res.status(400).json({
        success: false,
        message: 'Contact name, relationship, and phone number are required.'
      });
    }

    const contactData = {
      id: crypto.randomUUID(),
      user_id: userId,
      contact_name: contact_name.trim(),
      relationship: relationship.trim(),
      phone_number: phone_number.trim()
    };

    let contact = null;
    if (isMongoConnected()) {
      contact = await UserEmergencyContact.create(contactData);
    } else {
      inMemoryStore.emergencyContacts.set(contactData.id, contactData);
      contact = contactData;
    }

    return res.status(201).json({
      success: true,
      message: 'Emergency contact added successfully!',
      contact
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Server error adding emergency contact.'
    });
  }
};

/**
 * Delete Emergency Contact (Protected)
 * DELETE /api/auth/emergency-contacts/:id
 */
exports.deleteEmergencyContact = async (req, res) => {
  try {
    const userId = req.user.id;
    const contactId = req.params.id;

    if (isMongoConnected()) {
      await UserEmergencyContact.deleteOne({ id: contactId, user_id: userId });
    } else {
      inMemoryStore.emergencyContacts.delete(contactId);
    }

    return res.status(200).json({
      success: true,
      message: 'Emergency contact removed.'
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Server error deleting emergency contact.'
    });
  }
};

/**
 * Add KYC Identity Document (Protected)
 * POST /api/auth/documents
 */
exports.addDocument = async (req, res) => {
  try {
    const userId = req.user.id;
    const { document_type, document_number, front_image_url, back_image_url } = req.body;

    if (!document_type || !document_number) {
      return res.status(400).json({
        success: false,
        message: 'Document type and document number are required.'
      });
    }

    const docData = {
      id: crypto.randomUUID(),
      user_id: userId,
      document_type,
      document_number: document_number.trim(),
      front_image_url: front_image_url || null,
      back_image_url: back_image_url || null,
      verification_status: 'pending'
    };

    let doc = null;
    if (isMongoConnected()) {
      doc = await UserDocument.create(docData);
      // Reset user kyc_status to pending so admin can review re-submitted documents
      await User.findOneAndUpdate({ id: userId, kyc_status: 'rejected' }, { kyc_status: 'pending' });
    } else {
      inMemoryStore.documents.set(docData.id, docData);
      doc = docData;
      if (inMemoryStore.users.has(userId) && inMemoryStore.users.get(userId).kyc_status === 'rejected') {
        inMemoryStore.users.get(userId).kyc_status = 'pending';
      }
    }

    return res.status(201).json({
      success: true,
      message: 'KYC Document submitted for verification!',
      document: doc
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Server error uploading KYC document.'
    });
  }
};

/**
 * Change Password (Protected)
 * PUT /api/auth/change-password
 */
exports.changePassword = async (req, res) => {
  try {
    const userId = req.user.id;
    const { current_password, new_password } = req.body;

    if (!current_password || !new_password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide both current and new password.'
      });
    }

    if (new_password.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'New password must be at least 6 characters long.'
      });
    }

    let user = null;
    if (isMongoConnected()) {
      user = await User.findOne({ id: userId });
    } else {
      user = inMemoryStore.users.get(userId);
    }

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User account not found.'
      });
    }

    const isMatch = await bcrypt.compare(current_password, user.password_hash);
    if (!isMatch) {
      return res.status(400).json({
        success: false,
        message: 'Current password is incorrect.'
      });
    }

    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(new_password, salt);

    if (isMongoConnected()) {
      await User.updateOne({ id: userId }, { password_hash });
    } else {
      user.password_hash = password_hash;
    }

    return res.status(200).json({
      success: true,
      message: 'Password changed successfully!'
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Server error changing password.'
    });
  }
};

/**
 * Get Active Sessions (Protected)
 * GET /api/auth/sessions
 */
exports.getSessions = async (req, res) => {
  try {
    const userId = req.user.id;
    let sessions = [];

    if (isMongoConnected()) {
      sessions = await UserSession.find({ user_id: userId, revoked_at: null }).sort({ created_at: -1 });
    } else {
      sessions = Array.from(inMemoryStore.sessions.values()).filter(s => s.user_id === userId && !s.revoked_at);
    }

    return res.status(200).json({
      success: true,
      sessions
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Server error fetching active sessions.'
    });
  }
};

/**
 * Revoke Session (Protected)
 * DELETE /api/auth/sessions/:id
 */
exports.revokeSession = async (req, res) => {
  try {
    const userId = req.user.id;
    const sessionId = req.params.id;

    if (isMongoConnected()) {
      const matchQuery = {
        user_id: userId,
        $or: [{ id: sessionId }]
      };
      if (sessionId.match(/^[0-9a-fA-F]{24}$/)) {
        matchQuery.$or.push({ _id: sessionId });
      }
      await UserSession.updateMany(matchQuery, { $set: { revoked_at: new Date() } });
    } else {
      if (inMemoryStore.sessions.has(sessionId)) {
        inMemoryStore.sessions.get(sessionId).revoked_at = new Date();
      }
    }

    return res.status(200).json({
      success: true,
      message: 'Device session revoked successfully.'
    });
  } catch (error) {
    console.error('[DriveMate Auth] Revoke Session Error:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error revoking session.'
    });
  }
};

/**
 * Update Current Session Location (Protected)
 * PUT /api/auth/sessions/current-location
 */
exports.updateCurrentSessionLocation = async (req, res) => {
  try {
    const userId = req.user.id;
    const { location } = req.body;

    if (!location) {
      return res.status(400).json({ success: false, message: 'Location is required.' });
    }

    if (isMongoConnected()) {
      const latestSession = await UserSession.findOne({ user_id: userId, revoked_at: null }).sort({ created_at: -1 });
      if (latestSession) {
        latestSession.location = location;
        await latestSession.save();
      }
    } else {
      const activeUserSessions = Array.from(inMemoryStore.sessions.values()).filter(s => s.user_id === userId && !s.revoked_at);
      if (activeUserSessions.length > 0) {
        activeUserSessions[activeUserSessions.length - 1].location = location;
      }
    }

    return res.status(200).json({
      success: true,
      message: 'Session location updated successfully.',
      location
    });
  } catch (error) {
    console.error('[DriveMate Auth] Update Session Location Error:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error updating session location.'
    });
  }
};

/**
 * Logout User
 * POST /api/auth/logout
 */
exports.logout = async (req, res) => {
  try {
    const { refresh_token } = req.body;
    if (refresh_token) {
      const hash = hashSHA256(refresh_token);
      if (isMongoConnected()) {
        await UserSession.updateOne({ refresh_token_hash: hash }, { revoked_at: new Date() });
      } else {
        for (const s of inMemoryStore.sessions.values()) {
          if (s.refresh_token_hash === hash) s.revoked_at = new Date();
        }
      }
    }

    return res.status(200).json({
      success: true,
      message: 'Logged out successfully.'
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Server error during logout.'
    });
  }
};
