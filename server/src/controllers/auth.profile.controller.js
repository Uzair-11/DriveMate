const profileAuth = require('./auth/profile.auth');
const securityAuth = require('./auth/security.auth');

module.exports = {
  ...profileAuth,
  ...securityAuth
};
