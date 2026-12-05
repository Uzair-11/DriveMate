const bcrypt = require('bcryptjs');
const {
  User,
  UserSession,
  UserVerificationToken
} = require('../../models');
const { sendVerificationEmail, sendPasswordResetEmail } = require('../../utils/email.service');
const { isProduction, getPrimaryClientUrl } = require('../../config/env');
const {
  inMemoryStore,
  isMongoConnected,
  canUseInMemoryStore,
  hashSHA256,
  verifyAndConsumeOtpToken
} = require('../../services/token.service');
const {
  validatePasswordLength,
  findUserByEmail,
  issueOtpAndTokenPair
} = require('./helpers.auth');

/**
 * Verify Email
 * POST /api/auth/verify-email
 */
exports.verifyEmail = async (req, res) => {
  try {
    const { token, code, email } = req.body;
    const searchVal = (code ? String(code).trim() : null) || (token ? String(token).trim() : null);

    let targetUser = null;
    if (email) {
      const resUser = await findUserByEmail(email);
      targetUser = resUser.user;
      if (targetUser && targetUser.is_email_verified) {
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

    const otpCheck = await verifyAndConsumeOtpToken({
      tokenType: 'email_verification',
      candidateValue: searchVal,
      userId: targetUser ? targetUser.id : null
    });

    if (!otpCheck.valid) {
      const searchHash = hashSHA256(searchVal);
      let usedTokenDoc = null;
      if (isMongoConnected()) {
        usedTokenDoc = await UserVerificationToken.findOne({ token_hash: searchHash, token_type: 'email_verification' });
      } else if (canUseInMemoryStore()) {
        usedTokenDoc = Array.from(inMemoryStore.tokens.values()).find(
          t => t.token_hash === searchHash && t.token_type === 'email_verification'
        );
      }

      if (usedTokenDoc) {
        const verifiedOwner = isMongoConnected()
          ? await User.findOne({ id: usedTokenDoc.user_id })
          : inMemoryStore.users.get(usedTokenDoc.user_id);
        if (verifiedOwner && verifiedOwner.is_email_verified) {
          return res.status(200).json({
            success: true,
            already_verified: true,
            message: 'Your email address is already verified! Your DriveMate account is active.'
          });
        }
      }

      return res.status(otpCheck.locked ? 429 : 400).json({
        success: false,
        message: otpCheck.locked ? otpCheck.message : 'Invalid or expired verification code / link.'
      });
    }

    const tokenDoc = otpCheck.tokenDoc;
    if (isMongoConnected()) {
      await User.updateOne({ id: tokenDoc.user_id }, { is_email_verified: true });
      await UserVerificationToken.updateMany(
        { user_id: tokenDoc.user_id, token_type: 'email_verification', used_at: null },
        { $set: { used_at: new Date() } }
      );
    } else if (canUseInMemoryStore()) {
      if (inMemoryStore.users.has(tokenDoc.user_id)) {
        inMemoryStore.users.get(tokenDoc.user_id).is_email_verified = true;
      }
      for (const t of inMemoryStore.tokens.values()) {
        if (t.user_id === tokenDoc.user_id && t.token_type === 'email_verification' && !t.used_at) {
          t.used_at = new Date();
        }
      }
    }

    return res.status(200).json({
      success: true,
      message: 'Email verified successfully! Your DriveMate account is now active.'
    });
  } catch (error) {
    console.error('[DriveMate Auth] Verify Email Error:', error);
    return res.status(500).json({ success: false, message: 'Server error during email verification.' });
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
      return res.status(400).json({ success: false, message: 'Please provide email address.' });
    }

    const { user, normalizedEmail, dbAvailable } = await findUserByEmail(email);
    if (!dbAvailable) {
      return res.status(503).json({ success: false, message: 'Database unavailable.' });
    }
    if (!user) {
      return res.status(404).json({ success: false, message: 'No account found with this email address.' });
    }
    if (user.is_email_verified) {
      return res.status(200).json({
        success: true,
        already_verified: true,
        message: 'This email is already verified. You can sign in directly.'
      });
    }

    const { otp: verificationOTP, rawToken: verificationToken } = await issueOtpAndTokenPair({
      userId: user.id,
      tokenType: 'email_verification',
      ttlMs: 24 * 60 * 60 * 1000,
      replaceExisting: true
    });

    const directLink = `${getPrimaryClientUrl()}/verify-email?token=${verificationToken}&email=${encodeURIComponent(normalizedEmail)}`;
    await sendVerificationEmail(normalizedEmail, user.first_name, verificationOTP, directLink);

    return res.status(200).json({ success: true, message: 'New verification email dispatched successfully.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error resending verification email.' });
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
      return res.status(400).json({ success: false, message: 'Please provide your registered email address.' });
    }

    const { user, normalizedEmail, dbAvailable } = await findUserByEmail(email);
    if (!dbAvailable) {
      return res.status(503).json({ success: false, message: 'Database unavailable.' });
    }

    if (!user) {
      if (!isProduction()) {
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

    const { otp: resetOTP, rawToken: resetToken } = await issueOtpAndTokenPair({
      userId: user.id,
      tokenType: 'password_reset',
      ttlMs: 60 * 60 * 1000,
      replaceExisting: true
    });

    const resetLink = `${getPrimaryClientUrl()}/reset-password?token=${resetToken}&email=${encodeURIComponent(normalizedEmail)}`;
    sendPasswordResetEmail(normalizedEmail, user.first_name, resetOTP, resetLink).catch(e => {
      console.error('[DriveMate Reset Email Error]:', e);
    });

    return res.status(200).json({
      success: true,
      message: !isProduction()
        ? `Reset code dispatched to email (Dev Code: ${resetOTP})`
        : 'Password reset instructions have been sent to your registered email.',
      dev_code: !isProduction() ? resetOTP : undefined,
      dev_link: !isProduction() ? resetLink : undefined
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error during password reset request.' });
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
    const now = new Date();
    let tokenDoc = null;
    let targetUser = null;

    if (email) {
      const resUser = await findUserByEmail(email);
      targetUser = resUser.user;
    }

    if (isMongoConnected()) {
      tokenDoc = await UserVerificationToken.findOne({
        token_hash: tokenHash,
        token_type: 'password_reset',
        expires_at: { $gt: now },
        used_at: null
      });
    } else if (canUseInMemoryStore()) {
      tokenDoc = Array.from(inMemoryStore.tokens.values()).find(
        t => t.token_hash === tokenHash && t.token_type === 'password_reset' && new Date(t.expires_at) > now && !t.used_at
      );
    } else {
      return res.status(503).json({ success: false, message: 'Database unavailable.' });
    }

    if (!tokenDoc) {
      if (targetUser) {
        const otpCheck = await verifyAndConsumeOtpToken({
          tokenType: 'password_reset',
          candidateValue: searchVal,
          userId: targetUser.id
        });
        if (otpCheck.locked) {
          return res.status(429).json({ success: false, message: otpCheck.message });
        }
      }
      return res.status(400).json({ success: false, message: 'Invalid or expired password reset code / link.' });
    }

    if (email && targetUser && tokenDoc.user_id !== targetUser.id) {
      return res.status(400).json({ success: false, message: 'This reset code does not match the provided email address.' });
    }

    return res.status(200).json({
      success: true,
      message: 'Reset verification code confirmed successfully.',
      token: searchVal
    });
  } catch (error) {
    console.error('[DriveMate Auth] Verify Reset Code Error:', error);
    return res.status(500).json({ success: false, message: 'Server error while verifying reset code.' });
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

    const passCheck = validatePasswordLength(new_password, 'New password');
    if (!passCheck.valid) {
      return res.status(400).json({ success: false, message: passCheck.message });
    }

    let targetUser = null;
    if (email) {
      const resUser = await findUserByEmail(email);
      targetUser = resUser.user;
    }

    const otpCheck = await verifyAndConsumeOtpToken({
      tokenType: 'password_reset',
      candidateValue: searchVal,
      userId: targetUser ? targetUser.id : null
    });

    if (!otpCheck.valid) {
      return res.status(otpCheck.locked ? 429 : 400).json({
        success: false,
        message: otpCheck.locked ? otpCheck.message : 'Invalid or expired password reset token / code.'
      });
    }

    const targetUserId = otpCheck.tokenDoc.user_id;
    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(new_password, salt);

    if (isMongoConnected()) {
      await User.updateOne({ id: targetUserId }, { password_hash });
      await UserVerificationToken.updateMany(
        { user_id: targetUserId, token_type: 'password_reset', used_at: null },
        { $set: { used_at: new Date() } }
      );
      await UserSession.updateMany({ user_id: targetUserId }, { revoked_at: new Date() });
    } else if (canUseInMemoryStore()) {
      if (inMemoryStore.users.has(targetUserId)) {
        inMemoryStore.users.get(targetUserId).password_hash = password_hash;
      }
      for (const t of inMemoryStore.tokens.values()) {
        if (t.user_id === targetUserId && t.token_type === 'password_reset') t.used_at = new Date();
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
    return res.status(500).json({ success: false, message: 'Server error during password reset.' });
  }
};
