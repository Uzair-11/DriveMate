const crypto = require('crypto');
const { User, UserDocument, DrivingLicense, UserVerificationToken } = require('../models');
const { isDigiLockerSandboxEnabled } = require('../config/env');
const {
  inMemoryStore,
  isMongoConnected,
  canUseInMemoryStore,
  hashSHA256,
  generateOtpCode,
  verifyAndConsumeOtpToken
} = require('../services/token.service');

const DIGILOCKER_OTP_TTL_MS = 10 * 60 * 1000;

/**
 * 1. Initiate DigiLocker Consent Flow (Sandbox gated by ALLOW_DIGILOCKER_SANDBOX=true)
 * POST /api/digilocker/initiate
 */
exports.initiate = async (req, res) => {
  try {
    if (!isDigiLockerSandboxEnabled()) {
      return res.status(503).json({
        success: false,
        message: 'DigiLocker sandbox is disabled. Enable ALLOW_DIGILOCKER_SANDBOX=true in development or configure a live DigiLocker provider.'
      });
    }

    const userId = req.user.id;
    const txnId = 'DL-' + crypto.randomBytes(6).toString('hex').toUpperCase();
    const generatedOtp = generateOtpCode();
    const otpHash = hashSHA256(generatedOtp);
    const expiresAt = new Date(Date.now() + DIGILOCKER_OTP_TTL_MS);

    const tokenRecord = {
      id: txnId,
      user_id: userId,
      token_type: 'digilocker_otp',
      token_hash: otpHash,
      failed_attempts: 0,
      metadata: { scopes: ['UIDAI_AADHAAR', 'MORTH_DRIVING_LICENSE'] },
      expires_at: expiresAt,
      used_at: null
    };

    if (isMongoConnected()) {
      // Invalidate any prior unused DigiLocker OTP sessions for this user
      await UserVerificationToken.updateMany(
        { user_id: userId, token_type: 'digilocker_otp', used_at: null },
        { $set: { used_at: new Date() } }
      );
      await UserVerificationToken.create(tokenRecord);
    } else if (canUseInMemoryStore()) {
      for (const tok of inMemoryStore.tokens.values()) {
        if (tok.user_id === userId && tok.token_type === 'digilocker_otp' && !tok.used_at) {
          tok.used_at = new Date();
        }
      }
      inMemoryStore.tokens.set(txnId, tokenRecord);
    } else {
      return res.status(503).json({
        success: false,
        message: 'Database connection unavailable for DigiLocker verification session.'
      });
    }

    return res.status(200).json({
      success: true,
      sandbox: true,
      txn_id: txnId,
      otp: generatedOtp,
      sms_preview: `VM-UIDAI: ${generatedOtp} is your DigiLocker sandbox OTP for DriveMate verification. Valid for 10 mins.`,
      message: 'DigiLocker sandbox authentication session initiated.',
      scopes: ['UIDAI_AADHAAR', 'MORTH_DRIVING_LICENSE'],
      consent_version: '2.0-DPDP-Act'
    });
  } catch (error) {
    console.error('[DigiLocker] Initiate Error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to initiate DigiLocker session.'
    });
  }
};

/**
 * 2. Verify Aadhaar/DigiLocker OTP & Pull Documents
 * POST /api/digilocker/verify-and-pull
 */
exports.verifyAndPull = async (req, res) => {
  try {
    if (!isDigiLockerSandboxEnabled()) {
      return res.status(503).json({
        success: false,
        message: 'DigiLocker sandbox is disabled. Enable ALLOW_DIGILOCKER_SANDBOX=true in development or configure a live DigiLocker provider.'
      });
    }

    const userId = req.user.id;
    const { txn_id, aadhaar_number, otp } = req.body;

    if (!txn_id || !otp) {
      return res.status(400).json({
        success: false,
        message: 'Transaction ID (txn_id) and 6-digit DigiLocker OTP are required.'
      });
    }

    const cleanOtp = String(otp).trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      return res.status(400).json({
        success: false,
        message: 'Please enter the valid 6-digit DigiLocker / Aadhaar OTP.'
      });
    }

    const cleanAadhaar = String(aadhaar_number || '').replace(/\D/g, '');
    if (!/^\d{12}$/.test(cleanAadhaar)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid 12-digit Aadhaar number.'
      });
    }

    const otpCheck = await verifyAndConsumeOtpToken({
      tokenType: 'digilocker_otp',
      candidateValue: cleanOtp,
      userId,
      txnId: String(txn_id).trim()
    });

    if (!otpCheck.valid) {
      return res.status(otpCheck.locked ? 429 : 400).json({
        success: false,
        message: otpCheck.message || 'Invalid or expired DigiLocker OTP.'
      });
    }

    let user = null;
    if (isMongoConnected()) {
      user = await User.findOne({ id: userId });
    } else if (canUseInMemoryStore()) {
      user = inMemoryStore.users.get(userId) || req.user;
    }

    const userName = user ? `${user.first_name} ${user.last_name || ''}`.trim() : 'Verified Member';
    const maskedAadhaar = `XXXX-XXXX-${cleanAadhaar.slice(-4)}`;

    const digilockerAadhaarUri = `in.gov.uidai-aadhaar-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const digilockerDlUri = `in.gov.morth-drvlc-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    const aadhaarDocData = {
      id: crypto.randomUUID(),
      user_id: userId,
      document_type: 'national_id',
      document_number: maskedAadhaar,
      verification_status: 'verified',
      is_digilocker_verified: true,
      digilocker_uri: digilockerAadhaarUri,
      digilocker_doc_id: 'UIDAI-' + crypto.randomBytes(6).toString('hex').toUpperCase(),
      issuer_name: 'Unique Identification Authority of India (UIDAI)',
      verified_at: new Date(),
      verified_by: 'DigiLocker Sandbox (Dev)'
    };

    const dlSerial = crypto.randomInt(1000000, 10000000);
    const dlNumber = `MH14 2021${dlSerial}`;
    const dlData = {
      id: crypto.randomUUID(),
      user_id: userId,
      license_number: dlNumber,
      issuing_state: 'Maharashtra',
      issuing_country: 'India',
      license_category: 'LMV + MCWG',
      issue_date: new Date(Date.now() - 3 * 365 * 24 * 60 * 60 * 1000),
      expiry_date: new Date(Date.now() + 12 * 365 * 24 * 60 * 60 * 1000),
      verification_status: 'verified',
      is_digilocker_verified: true,
      digilocker_uri: digilockerDlUri,
      issuer_name: 'Ministry of Road Transport and Highways (MoRTH)',
      verified_at: new Date(),
      verified_by: 'DigiLocker Sandbox (Dev)'
    };

    if (isMongoConnected()) {
      await UserDocument.findOneAndUpdate(
        { user_id: userId, document_type: 'national_id' },
        { $set: aadhaarDocData },
        { upsert: true, new: true }
      );

      await DrivingLicense.findOneAndUpdate(
        { user_id: userId },
        { $set: dlData },
        { upsert: true, new: true }
      );

      await User.updateOne(
        { id: userId },
        { $set: { kyc_status: 'verified' } }
      );
    } else if (canUseInMemoryStore()) {
      inMemoryStore.documents.set(aadhaarDocData.id, aadhaarDocData);
      inMemoryStore.licenses.set(dlData.id, dlData);
      if (inMemoryStore.users.has(userId)) {
        inMemoryStore.users.get(userId).kyc_status = 'verified';
      }
    }

    return res.status(200).json({
      success: true,
      sandbox: true,
      message: 'DigiLocker sandbox identity and Driving Licence verified!',
      digilocker_badge: 'DigiLocker Sandbox Verified',
      aadhaar: {
        name: userName,
        masked_number: maskedAadhaar,
        issuer: 'UIDAI',
        uri: digilockerAadhaarUri,
        status: 'verified'
      },
      driving_license: {
        license_number: dlNumber,
        category: 'LMV + MCWG',
        issuing_state: 'Maharashtra',
        issuer: 'MoRTH (Parivahan)',
        uri: digilockerDlUri,
        status: 'verified'
      }
    });
  } catch (error) {
    console.error('[DigiLocker] Verify & Pull Error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve documents from DigiLocker.'
    });
  }
};

/**
 * 3. Get DigiLocker Verification Status
 * GET /api/digilocker/status
 */
exports.getStatus = async (req, res) => {
  try {
    const userId = req.user.id;
    let aadhaarDoc = null;
    let drivingLicense = null;

    if (isMongoConnected()) {
      [aadhaarDoc, drivingLicense] = await Promise.all([
        UserDocument.findOne({ user_id: userId, document_type: 'national_id', is_digilocker_verified: true }).lean(),
        DrivingLicense.findOne({ user_id: userId, is_digilocker_verified: true }).lean()
      ]);
    } else if (canUseInMemoryStore()) {
      aadhaarDoc = Array.from(inMemoryStore.documents.values()).find(
        d => d.user_id === userId && d.document_type === 'national_id' && d.is_digilocker_verified
      ) || null;
      drivingLicense = Array.from(inMemoryStore.licenses.values()).find(
        l => l.user_id === userId && l.is_digilocker_verified
      ) || null;
    }

    const isFullyVerified = !!(aadhaarDoc && drivingLicense);

    return res.status(200).json({
      success: true,
      sandbox_enabled: isDigiLockerSandboxEnabled(),
      is_digilocker_verified: isFullyVerified,
      aadhaar_verified: !!aadhaarDoc,
      driving_license_verified: !!drivingLicense,
      aadhaar_doc: aadhaarDoc,
      driving_license: drivingLicense
    });
  } catch (error) {
    console.error('[DigiLocker] Status Error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve DigiLocker status.'
    });
  }
};
