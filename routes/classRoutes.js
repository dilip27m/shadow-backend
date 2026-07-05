const express = require('express');
const router = express.Router();
const { auth, requireAdmin, superAdminAuth } = require('../middleware/auth');
const classController = require('../controllers/classController');

// Super Admin Routes 
router.get('/super-admin/classes', superAdminAuth, classController.getClassesForSuperAdmin);
router.delete('/super-admin/purge/:classId', superAdminAuth, classController.purgeClass);
router.get('/super-admin/class-details/:classId', superAdminAuth, classController.getClassDetailsForSuperAdmin);

// Admin Routes
router.post('/create', classController.createClass);
router.patch('/:classId/students', auth, requireAdmin, classController.addStudents);
router.post('/admin-login', classController.adminLogin);
router.post('/verify-token', auth, requireAdmin, classController.verifyToken);
router.post('/:id/add-subject', auth, requireAdmin, classController.addSubject);
router.put('/:id/edit-subject/:subjectId', auth, requireAdmin, classController.editSubject);
router.delete('/:id/delete-subject/:subjectId', auth, requireAdmin, classController.deleteSubject);
router.patch('/:classId/block-student', auth, requireAdmin, classController.blockStudent);
router.patch('/:classId/unblock-student', auth, requireAdmin, classController.unblockStudent);

// ─── Public Routes
router.get('/:id', classController.getClassById);

module.exports = router;
