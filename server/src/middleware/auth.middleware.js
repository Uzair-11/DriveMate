const jwt = require('jsonwebtoken');
const { User } = require('../models');

const JWT_SECRET = process.env.JWT_SECRET || 'drivemate_jwt_secret_dev_key_2026';

exports.protect = async (req, res, next) => {
  let token;
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return res.status(401).json({
      success: false,
      message: 'Not authorized to access this route. Bearer token missing.'
    });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    let user;
    try {
      user = await User.findOne({ id: decoded.id });
    } catch (e) {
      // Standalone mode fallback
    }

    if (!user) {
      req.user = {
        id: decoded.id,
        email: decoded.email,
        role: decoded.role || 'customer',
        first_name: decoded.first_name || 'Driver',
        last_name: decoded.last_name || ''
      };
    } else {
      if (user.account_status !== 'active') {
        return res.status(403).json({
          success: false,
          message: `Account is ${user.account_status}. Please contact DriveMate support.`
        });
      }
      req.user = user;
    }
    next();
  } catch (err) {
    return res.status(401).json({
      success: false,
      message: 'Token is invalid or has expired.'
    });
  }
};

exports.optionalAuth = async (req, res, next) => {
  let token;
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return next();
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    let user;
    try {
      user = await User.findOne({ id: decoded.id });
    } catch (e) {}

    if (!user) {
      req.user = {
        id: decoded.id,
        email: decoded.email,
        role: decoded.role || 'customer',
        first_name: decoded.first_name || 'Driver',
        last_name: decoded.last_name || ''
      };
    } else {
      req.user = user;
    }
  } catch (err) {
    // Ignore optional token expiry
  }
  next();
};
