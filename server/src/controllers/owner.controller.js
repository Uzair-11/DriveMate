module.exports = {
  ...require('./owner/analytics.owner'),
  ...require('./owner/fleet.owner'),
  ...require('./owner/bookings.owner'),
  ...require('./owner/users.owner'),
  ...require('./owner/dispatches.owner'),
  ...require('./owner/branches.owner'),
  ...require('./owner/packages.owner'),
  ...require('./owner/addons.owner'),
  ...require('./owner/protection.owner')
};
