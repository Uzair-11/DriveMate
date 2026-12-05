const customerSos = require('./sos/customer.sos');
const opsSos = require('./sos/ops.sos');
const resolutionSos = require('./sos/resolution.sos');

module.exports = {
  ...customerSos,
  ...opsSos,
  ...resolutionSos
};
