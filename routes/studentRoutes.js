const express = require('express');
const router = express.Router();
const studentController = require('../controllers/studentController');

// Issue student access token after validating class + roll membership
router.post('/access', studentController.postAccess);

// Get overall attendance report — O(1) lookup from StudentRecord
router.get('/report/:classId/:rollNumber', studentController.getReport);

// Get day-level attendance — read from StudentRecord dayLog
router.get('/day-attendance/:classId/:rollNumber/:date', studentController.getDayAttendance);

// Get detailed history for a specific subject — read from StudentRecord dayLog
router.get('/history/:classId/:rollNumber/:subjectId', studentController.getHistory);

module.exports = router;
