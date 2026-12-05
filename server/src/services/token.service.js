const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const {
  User,
  UserSession,
  UserVerificationToken
} = require('../models');
const {
  getJwtSecret,
  getJwtExpiresIn,
  isProduction,
  isInMemoryFallbackAllowed
} = require('../config/env');

const REFRESH_COOKIE_NAME = 'drivemate_refresh_token';
const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

// Development-only in-memory store (never active in production)
const inMemoryStore = {
  users: new Map(),
  licenses: new Map(),
  emergencyContacts: new Map(),
  documents: new Map(),
  sessions: new Map(),
  tokens: new Map()
};

function isMongoConnected() {
  return mongoose.connection.readyState === 1;
}

function canUseInMemoryStore() {
  return !isMongoConnected() && isInMemoryFallbackAllowed();
}

function hashSHA256(str) {
  return crypto.createHash('sha256').update(String(str)).digest('hex');
}

function generateOtpCode() {
  return crypto.randomInt(100000, 1000000).toString();
}

function generateAccessToken(user, sessionId) {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      role: user.role,
      first_name: user.first_name,
      last_name: user.last_name,
      sid: sessionId
    },
    getJwtSecret(),
    { expiresIn: getJwtExpiresIn() }
  );
}

function verifyAccessToken(token) {
  return jwt.verify(token, getJwtSecret());
}

function getRefreshCookieOptions() {
  return {
    httpOnly: true,
    secure: isProduction(),
    sameSite: 'lax',
    path: '/api/auth',
    maxAge: REFRESH_TOKEN_TTL_MS
  };
}

function setRefreshCookie(res, rawRefreshToken) {
  if (typeof res.cookie === 'function') {
    res.cookie(REFRESH_COOKIE_NAME, rawRefreshToken, getRefreshCookieOptions());
  }
}

function clearRefreshCookie(res) {
  if (typeof res.clearCookie === 'function') {
    res.clearCookie(REFRESH_COOKIE_NAME, {
      httpOnly: true,
      secure: isProduction(),
      sameSite: 'lax',
      path: '/api/auth'
    });
  }
}

async function createSessionRecord(user, req) {
  const rawRefreshToken = crypto.randomBytes(40).toString('hex');
  const refreshTokenHash = hashSHA256(rawRefreshToken);
  const sessionData = {
    id: crypto.randomUUID(),
    user_id: user.id,
    refresh_token_hash: refreshTokenHash,
    ip_address: req.ip || req.connection?.remoteAddress || '127.0.0.1',
    location: req.body?.location || req.headers['x-user-location'] || 'Ahmedabad, Gujarat, India',
    user_agent: req.headers['user-agent'] || 'Web Browser',
    expires_at: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
    revoked_at: null
  };

  if (isMongoConnected()) {
    await UserSession.create(sessionData);
  } else if (canUseInMemoryStore()) {
    inMemoryStore.sessions.set(sessionData.id, sessionData);
  } else {
    throw new Error('Database connection unavailable to persist session.');
  }

  return { session: sessionData, rawRefreshToken };
}

async function findActiveSessionById(sessionId) {
  if (!sessionId) return null;
  const now = new Date();

  if (isMongoConnected()) {
    const session = await UserSession.findOne({
      id: sessionId,
      revoked_at: null,
      expires_at: { $gt: now }
    });
    return session;
  }

  if (canUseInMemoryStore()) {
    const session = inMemoryStore.sessions.get(sessionId);
    if (!session || session.revoked_at || new Date(session.expires_at) <= now) {
      return null;
    }
    return session;
  }

  // Unit tests with mocked Mongoose models when readyState !== 1:
  if (typeof UserSession?.findOne === 'function') {
    try {
      const session = await UserSession.findOne({
        id: sessionId,
        revoked_at: null,
        expires_at: { $gt: now }
      });
      if (session && !session.revoked_at && (!session.expires_at || new Date(session.expires_at) > now)) {
        return session;
      }
    } catch (e) {
      return null;
    }
  }

  return null;
}

async function findUserById(userId) {
  if (!userId) return null;

  if (isMongoConnected()) {
    return User.findOne({ id: userId });
  }

  if (canUseInMemoryStore() && inMemoryStore.users.has(userId)) {
    return inMemoryStore.users.get(userId);
  }

  // Unit tests with mocked Mongoose User model when readyState !== 1
  if (typeof User?.findOne === 'function') {
    try {
      return await User.findOne({ id: userId });
    } catch (e) {
      return null;
    }
  }

  return null;
}

async function verifyAndConsumeOtpToken({ tokenType, candidateValue, userId = null, txnId = null }) {
  const cleanValue = String(candidateValue || '').trim();
  if (!cleanValue) {
    return { valid: false, reason: 'missing', message: 'Verification code or token is required.' };
  }

  const candidateHash = hashSHA256(cleanValue);
  const now = new Date();

  if (isMongoConnected()) {
    const directQuery = {
      token_type: tokenType,
      token_hash: candidateHash,
      expires_at: { $gt: now },
      used_at: null
    };
    if (userId) directQuery.user_id = userId;
    if (txnId) directQuery.id = txnId;

    const matched = await UserVerificationToken.findOne(directQuery);
    if (matched) {
      if ((matched.failed_attempts || 0) >= MAX_OTP_ATTEMPTS) {
        matched.used_at = now;
        await matched.save();
        return { valid: false, locked: true, message: 'Too many invalid attempts. Please request a new verification code.' };
      }
      matched.used_at = now;
      await matched.save();
      return { valid: true, tokenDoc: matched };
    }

    // Track failed attempts on active token(s) when userId/txnId is known so brute force locks out
    const activeFilter = {
      token_type: tokenType,
      expires_at: { $gt: now },
      used_at: null
    };
    if (txnId) activeFilter.id = txnId;
    else if (userId) activeFilter.user_id = userId;

    if (txnId || userId) {
      const activeTokens = await UserVerificationToken.find(activeFilter);
      let lockedNow = false;
      for (const tok of activeTokens) {
        tok.failed_attempts = (tok.failed_attempts || 0) + 1;
        if (tok.failed_attempts >= MAX_OTP_ATTEMPTS) {
          tok.used_at = now;
          lockedNow = true;
        }
        await tok.save();
      }
      if (lockedNow) {
        return { valid: false, locked: true, message: 'Too many failed verification attempts. Please request a new code.' };
      }
    }

    return { valid: false, reason: 'invalid', message: 'Invalid or expired verification code.' };
  }

  if (canUseInMemoryStore()) {
    const allTokens = Array.from(inMemoryStore.tokens.values());
    const matched = allTokens.find(t =>
      t.token_type === tokenType &&
      t.token_hash === candidateHash &&
      new Date(t.expires_at) > now &&
      !t.used_at &&
      (!userId || t.user_id === userId) &&
      (!txnId || t.id === txnId)
    );

    if (matched) {
      if ((matched.failed_attempts || 0) >= MAX_OTP_ATTEMPTS) {
        matched.used_at = now;
        return { valid: false, locked: true, message: 'Too many invalid attempts. Please request a new verification code.' };
      }
      matched.used_at = now;
      return { valid: true, tokenDoc: matched };
    }

    if (txnId || userId) {
      let lockedNow = false;
      for (const tok of allTokens) {
        if (
          tok.token_type === tokenType &&
          new Date(tok.expires_at) > now &&
          !tok.used_at &&
          (!userId || tok.user_id === userId) &&
          (!txnId || tok.id === txnId)
        ) {
          tok.failed_attempts = (tok.failed_attempts || 0) + 1;
          if (tok.failed_attempts >= MAX_OTP_ATTEMPTS) {
            tok.used_at = now;
            lockedNow = true;
          }
        }
      }
      if (lockedNow) {
        return { valid: false, locked: true, message: 'Too many failed verification attempts. Please request a new code.' };
      }
    }

    return { valid: false, reason: 'invalid', message: 'Invalid or expired verification code.' };
  }

  return { valid: false, reason: 'db_unavailable', message: 'Verification service unavailable.' };
}

module.exports = {
  REFRESH_COOKIE_NAME,
  REFRESH_TOKEN_TTL_MS,
  MAX_OTP_ATTEMPTS,
  inMemoryStore,
  isMongoConnected,
  canUseInMemoryStore,
  hashSHA256,
  generateOtpCode,
  generateAccessToken,
  verifyAccessToken,
  setRefreshCookie,
  clearRefreshCookie,
  createSessionRecord,
  findActiveSessionById,
  findUserById,
  verifyAndConsumeOtpToken
};
