const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const {
  User,
  DrivingLicense,
  UserSession
} = require('../../models');
const { sendVerificationEmail } = require('../../utils/email.service');
const { getPrimaryClientUrl } = require('../../config/env');
const { validateIndianDrivingLicense } = require('../../services/dl-validator.service');
const {
  REFRESH_COOKIE_NAME,
  REFRESH_TOKEN_TTL_MS,
  inMemoryStore,
  isMongoConnected,
  canUseInMemoryStore,
  hashSHA256,
  generateAccessToken,
  setRefreshCookie,
  clearRefreshCookie,
  createSessionRecord
} = require('../../services/token.service');
const {
  validatePasswordLength,
  findUserByEmail,
  issueOtpAndTokenPair,
  buildSanitizedUser
} = require('./helpers.auth');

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

    const passCheck = validatePasswordLength(password, 'Password');
    if (!passCheck.valid) {
      return res.status(400).json({ success: false, message: passCheck.message });
    }

    let validatedDlData = null;
    if (license_number && license_number.trim()) {
      const dlVal = validateIndianDrivingLicense(license_number, license_expiry);
      if (!dlVal.valid) {
        return res.status(400).json({ success: false, message: dlVal.message });
      }
      validatedDlData = dlVal;
    }

    const { user: existingUser, normalizedEmail, dbAvailable } = await findUserByEmail(email);
    if (!dbAvailable) {
      return res.status(503).json({ success: false, message: 'Database unavailable.' });
    }

    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'An account with this email already exists. Please login instead.'
      });
    }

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

    const { otp: verificationOTP, rawToken: verificationToken } = await issueOtpAndTokenPair({
      userId,
      tokenType: 'email_verification',
      ttlMs: 24 * 60 * 60 * 1000,
      replaceExisting: false
    });

    const directLink = `${getPrimaryClientUrl()}/verify-email?token=${verificationToken}&email=${encodeURIComponent(normalizedEmail)}`;
    sendVerificationEmail(normalizedEmail, first_name, verificationOTP, directLink).catch(err => {
      console.error('[DriveMate Email Dispatch Error]:', err);
    });

    const { session, rawRefreshToken } = await createSessionRecord(user, req);
    setRefreshCookie(res, rawRefreshToken);
    const token = generateAccessToken(user, session.id);
    const sanitizedUser = await buildSanitizedUser(user, license);

    return res.status(201).json({
      success: true,
      message: 'Account created successfully! Verification email sent.',
      token,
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
 * Login User
 * POST /api/auth/login
 */
exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Please provide email and password.' });
    }

    const { user, dbAvailable } = await findUserByEmail(email);
    if (!dbAvailable) {
      return res.status(503).json({ success: false, message: 'Database unavailable.' });
    }

    if (!user) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    if (user.account_status !== 'active') {
      return res.status(403).json({
        success: false,
        message: `Your account is currently ${user.account_status}. Please contact DriveMate support.`
      });
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    if (isMongoConnected()) {
      user.last_login_at = new Date();
      await user.save();
    } else if (inMemoryStore.users.has(user.id)) {
      inMemoryStore.users.get(user.id).last_login_at = new Date();
    }

    const { session, rawRefreshToken } = await createSessionRecord(user, req);
    setRefreshCookie(res, rawRefreshToken);

    let license = null;
    if (isMongoConnected()) {
      license = await DrivingLicense.findOne({ user_id: user.id });
    } else if (canUseInMemoryStore()) {
      license = Array.from(inMemoryStore.licenses.values()).find(l => l.user_id === user.id) || null;
    }

    const token = generateAccessToken(user, session.id);
    const sanitizedUser = await buildSanitizedUser(user, license);

    return res.status(200).json({
      success: true,
      message: 'Logged in successfully.',
      token,
      user: sanitizedUser
    });
  } catch (error) {
    console.error('[DriveMate Auth] Login Error:', error);
    return res.status(500).json({ success: false, message: 'Server error during login. Please try again.' });
  }
};

/**
 * Refresh Short-Lived Access Token via httpOnly Refresh Cookie
 * POST /api/auth/refresh
 */
exports.refreshToken = async (req, res) => {
  try {
    const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME] || req.body?.refresh_token;
    if (!rawRefreshToken) {
      clearRefreshCookie(res);
      return res.status(401).json({ success: false, message: 'Refresh token missing. Please sign in again.' });
    }

    const refreshHash = hashSHA256(rawRefreshToken);
    const now = new Date();
    let session = null;
    let user = null;

    if (isMongoConnected()) {
      session = await UserSession.findOne({
        refresh_token_hash: refreshHash,
        revoked_at: null,
        expires_at: { $gt: now }
      });
      if (session) user = await User.findOne({ id: session.user_id });
    } else if (canUseInMemoryStore()) {
      session = Array.from(inMemoryStore.sessions.values()).find(
        s => s.refresh_token_hash === refreshHash && !s.revoked_at && new Date(s.expires_at) > now
      );
      if (session) user = inMemoryStore.users.get(session.user_id) || null;
    } else {
      return res.status(503).json({ success: false, message: 'Database unavailable.' });
    }

    if (!session || !user || user.account_status !== 'active') {
      clearRefreshCookie(res);
      return res.status(401).json({ success: false, message: 'Session is invalid or has expired. Please sign in again.' });
    }

    const nextRefreshToken = crypto.randomBytes(40).toString('hex');
    session.refresh_token_hash = hashSHA256(nextRefreshToken);
    session.expires_at = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);
    if (isMongoConnected()) {
      await session.save();
    }

    setRefreshCookie(res, nextRefreshToken);

    let license = null;
    if (isMongoConnected()) {
      license = await DrivingLicense.findOne({ user_id: user.id });
    } else if (canUseInMemoryStore()) {
      license = Array.from(inMemoryStore.licenses.values()).find(l => l.user_id === user.id) || null;
    }

    const token = generateAccessToken(user, session.id);
    const sanitizedUser = await buildSanitizedUser(user, license);

    return res.status(200).json({ success: true, token, user: sanitizedUser });
  } catch (error) {
    console.error('[DriveMate Auth] Refresh Token Error:', error);
    return res.status(500).json({ success: false, message: 'Failed to refresh authentication session.' });
  }
};

/**
 * Logout User
 * POST /api/auth/logout
 */
exports.logout = async (req, res) => {
  try {
    const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME] || req.body?.refresh_token;
    if (rawRefreshToken) {
      const hash = hashSHA256(rawRefreshToken);
      if (isMongoConnected()) {
        await UserSession.updateOne({ refresh_token_hash: hash }, { revoked_at: new Date() });
      } else if (canUseInMemoryStore()) {
        for (const s of inMemoryStore.sessions.values()) {
          if (s.refresh_token_hash === hash) s.revoked_at = new Date();
        }
      }
    }
    clearRefreshCookie(res);
    return res.status(200).json({ success: true, message: 'Logged out successfully.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error during logout.' });
  }
};
