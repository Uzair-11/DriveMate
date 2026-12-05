const sessionAuth = require('./auth/session.auth');
const verificationAuth = require('./auth/verification.auth');
const profileAuth = require('./auth/profile.auth');
const securityAuth = require('./auth/security.auth');

module.exports = {
  ...sessionAuth,
  ...verificationAuth,
  ...profileAuth,
  ...securityAuth
};
