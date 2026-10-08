const express = require('express');
const router = express.Router();
const digilockerController = require('../controllers/digilocker.controller');
const { protect } = require('../middleware/auth.middleware');

// All DigiLocker routes are protected
router.use(protect);

router.post('/initiate', digilockerController.initiate);
router.post('/verify-and-pull', digilockerController.verifyAndPull);
router.get('/status', digilockerController.getStatus);

module.exports = router;
