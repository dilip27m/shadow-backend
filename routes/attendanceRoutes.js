const express = require('express');
const router = express.Router();
const { auth, requireAdmin } = require('../middleware/auth');
const attendanceController = require('../controllers/attendanceController');

// @route   POST /api/attendance/mark
router.post('/mark', auth, requireAdmin, attendanceController.postMark);

// @route   GET /api/attendance/by-date/:classId/:date
// @access  Public — intentionally unauthenticated so students can view attendance
//          Students do not have auth tokens; they access via classId + rollNumber
router.get('/by-date/:classId/:date', attendanceController.getByDateClassidDate);

// @route   GET /api/attendance/dates/:classId
// @access  Public — students use this to populate the calendar view
router.get('/dates/:classId', attendanceController.getDatesClassid);

module.exports = router;
