const express = require('express');
const router = express.Router();
const { auth, requireStudent, requireAdmin } = require('../middleware/auth');
const reportController = require('../controllers/reportController');
const rateLimit = require('express-rate-limit');

// Rate limit for report submissions — 5 per 15 minutes per IP
const reportLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    message: { error: 'Too many reports submitted. Please try again later.' },
    standardHeaders: true,
    legacyHeaders: false,
});

// Submit a new report
router.post('/submit', reportLimiter, auth, requireStudent, reportController.submitReport);

// Get all reports for a class (admin use) - Protected
router.get('/class/:classId', auth, requireAdmin, reportController.getClassReports);

// Get all reports for a specific student
router.get('/:classId/:rollNumber', auth, requireStudent, reportController.getStudentReports);

// Update report status (admin use) - Protected
router.patch('/:reportId', auth, requireAdmin, reportController.updateReportStatus);

// Delete report (Student use)
router.delete('/delete/:reportId', auth, requireStudent, reportController.deleteReport);

// Edit report (Student use)
router.patch('/edit/:reportId', reportLimiter, auth, requireStudent, reportController.editReport);

module.exports = router;
