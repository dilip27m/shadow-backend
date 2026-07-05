const express = require('express');
const router = express.Router();
const { auth, requireAdmin } = require('../middleware/auth');
const announcementController = require('../controllers/announcementController');

// Get all announcements for a class (Public - students need access)
router.get('/:classId', announcementController.getAnnouncements);

// Create new announcement (Protected - admin only)
router.post('/', auth, requireAdmin, announcementController.createAnnouncement);

// Update announcement (Protected - admin only)
router.patch('/:id', auth, requireAdmin, announcementController.updateAnnouncement);

// Delete announcement (Protected - admin only)
router.delete('/:id', auth, requireAdmin, announcementController.deleteAnnouncement);

module.exports = router;
