const catalogController = require('./fleet.catalog.controller');
const bookingController = require('./fleet.booking.controller');
const { releaseExpiredHolds } = require('../services/booking.service');

module.exports = {
  ...catalogController,
  ...bookingController,
  releaseExpiredHolds
};
