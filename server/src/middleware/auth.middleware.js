const {
  verifyAccessToken,
  findUserById,
  findActiveSessionById
} = require('../services/token.service');
const { isProduction } = require('../config/env');

function extractBearerToken(req) {
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
    return req.headers.authorization.split(' ')[1];
  }
  return null;
}

async function resolveAuthenticatedUser(decoded) {
  if (!decoded || !decoded.id) return { errorStatus: 401, message: 'Invalid authentication token.' };

  // Check session revocation if session id claim is present, or require sid in production
  if (!decoded.sid && isProduction()) {
    return { errorStatus: 401, message: 'Session identifier missing from token.' };
  }

  if (decoded.sid) {
    const activeSession = await findActiveSessionById(decoded.sid);
    if (!activeSession || activeSession.user_id !== decoded.id) {
      return { errorStatus: 401, message: 'Session has been revoked or expired. Please sign in again.' };
    }
  } else if (process.env.ALLOW_STATELESS_TEST_AUTH !== 'true') {
    return { errorStatus: 401, message: 'Session identifier missing from token.' };
  }

  const user = await findUserById(decoded.id);
  if (!user) {
    return { errorStatus: 401, message: 'User account not found. Please sign in again.' };
  }

  if (user.account_status !== 'active') {
    return {
      errorStatus: 403,
      message: `Account is ${user.account_status}. Please contact DriveMate support.`
    };
  }

  return { user };
}

exports.protect = async (req, res, next) => {
  const token = extractBearerToken(req);

  if (!token) {
    return res.status(401).json({
      success: false,
      message: 'Not authorized to access this route. Bearer token missing.'
    });
  }

  try {
    const decoded = verifyAccessToken(token);
    const { user, errorStatus, message } = await resolveAuthenticatedUser(decoded);
    if (!user) {
      return res.status(errorStatus || 401).json({
        success: false,
        message
      });
    }
    req.user = user;
    req.sessionId = decoded.sid || null;
    next();
  } catch (err) {
    return res.status(401).json({
      success: false,
      message: 'Token is invalid or has expired.'
    });
  }
};

exports.optionalAuth = async (req, res, next) => {
  const token = extractBearerToken(req);
  if (!token) {
    return next();
  }

  try {
    const decoded = verifyAccessToken(token);
    const { user } = await resolveAuthenticatedUser(decoded);
    if (user) {
      req.user = user;
      req.sessionId = decoded.sid || null;
    }
  } catch (err) {
    // Ignore invalid/expired optional token
  }
  next();
};

/**
 * Staff or Above Guard Middleware
 * Permits 'staff', 'admin', and 'owner' roles for field & station operational actions.
 * Explicitly rejects 'customer' and unauthenticated requests with 403.
 */
exports.staffOrAbove = (req, res, next) => {
  if (!req.user || !['staff', 'admin', 'owner'].includes(req.user.role)) {
    return res.status(403).json({
      success: false,
      message: 'Access denied: Staff, Admin, or Owner credentials required.'
    });
  }
  next();
};
