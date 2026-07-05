const express = require('express');
const router = express.Router();
const { auth, requireAdmin } = require('../middleware/auth');
const aiController = require('../controllers/aiController');

router.post('/scan-logbook', auth, requireAdmin, aiController.scanLogbook);

router.post('/scan-full-logbook', auth, requireAdmin, aiController.scanFullLogbook);

router.post('/scan-logbook-app', auth, requireAdmin, aiController.scanLogbookApp);

module.exports = router;
