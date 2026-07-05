const express = require('express');
const router = express.Router();
const pushController = require('../controllers/pushController');

// Return the public VAPID key so the frontend can subscribe
router.get('/vapid-key', pushController.getVapidKey);

// Subscribe to push notifications for a class
router.post('/subscribe', pushController.subscribe);

// Unsubscribe from push notifications
router.post('/unsubscribe', pushController.unsubscribe);

module.exports = router;
