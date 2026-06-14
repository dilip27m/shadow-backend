const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const Classroom = require('../models/Classroom');
const StudentRecord = require('../models/StudentRecord');
const StudentProfile = require('../models/StudentProfile');
const bcrypt = require('bcrypt');
const getTransporter = require('../utils/getTransporter'); // We will create this
const crypto = require('crypto');

const sanitizeRollNumber = (value) => {
    if (value === undefined || value === null) return null;
    const cleaned = String(value).trim();
    return cleaned || null;
};

const getClassRollNumbers = (classroom) => {
    if (Array.isArray(classroom?.rollNumbers) && classroom.rollNumbers.length > 0) {
        return classroom.rollNumbers
            .map((roll) => sanitizeRollNumber(roll))
            .filter(Boolean);
    }

    const totalStudents = Number(classroom?.totalStudents);
    if (Number.isInteger(totalStudents) && totalStudents > 0) {
        return Array.from({ length: totalStudents }, (_, index) => String(index + 1));
    }

    return [];
};

// ── Issue student access token ─────────────────────────────────────────────
router.post('/access', async (req, res) => {
    try {
        const className = String(req.body?.className || '').trim();
        const rollNumber = sanitizeRollNumber(req.body?.rollNumber);

        if (!className || !rollNumber) {
            return res.status(400).json({ error: 'className and rollNumber are required' });
        }

        const classroom = await Classroom.findOne({ className })
            .collation({ locale: 'en', strength: 2 })
            .select('_id className rollNumbers totalStudents blockedRollNumbers')
            .lean();

        if (!classroom) {
            return res.status(404).json({ error: 'Class not found' });
        }

        const classRollNumbers = getClassRollNumbers(classroom);
        if (!classRollNumbers.includes(rollNumber)) {
            return res.status(404).json({ error: 'Student not found' });
        }

        const blockedRolls = (classroom.blockedRollNumbers || [])
            .map(r => sanitizeRollNumber(r)).filter(Boolean);
        if (blockedRolls.includes(rollNumber)) {
            return res.status(403).json({ error: 'This roll number\'s attendance is set to private by the class admin.' });
        }

        const password = req.body.password || '';

        // Check if StudentProfile exists
        let profile = await StudentProfile.findOne({ classId: classroom._id, rollNumber });

        if (!profile) {
            // Auto-create with default password
            if (password !== 'shadow123') {
                return res.status(401).json({ error: 'Invalid password. (Default is shadow123)' });
            }
            const salt = await bcrypt.genSalt(10);
            const hashedPassword = await bcrypt.hash('shadow123', salt);

            profile = await StudentProfile.create({
                classId: classroom._id,
                rollNumber,
                password: hashedPassword
            });
        } else {
            // Verify password
            const isMatch = await profile.matchPassword(password);
            if (!isMatch) {
                return res.status(401).json({ error: 'Invalid password' });
            }
        }

        const token = jwt.sign(
            { classId: classroom._id.toString(), rollNumber, profileId: profile._id.toString(), role: 'student' },
            process.env.JWT_SECRET,
            { expiresIn: '30d' }
        );

        res.json({
            classId: classroom._id,
            className: classroom.className,
            rollNumber,
            token,
            isEmailVerified: profile.isEmailVerified,
            hasDefaultPassword: await profile.matchPassword('shadow123')
        });
    } catch (err) {
        console.error('Student access error:', err);
        res.status(500).json({ error: 'Server Error' });
    }
});

// Middleware for student auth
const studentAuth = (req, res, next) => {
    const authHeader = req.header('Authorization');
    if (!authHeader) return res.status(401).json({ error: 'No token, authorization denied' });

    const token = authHeader.replace('Bearer ', '');

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        if (decoded.role !== 'student') {
            return res.status(403).json({ error: 'Access denied' });
        }
        req.user = decoded;
        next();
    } catch (err) {
        res.status(401).json({ error: 'Token is not valid' });
    }
};

// ── Profile routes ─────────────────────────────────────────────

router.get('/profile', studentAuth, async (req, res) => {
    try {
        const profile = await StudentProfile.findOne({ classId: req.user.classId, rollNumber: req.user.rollNumber });
        if (!profile) return res.status(404).json({ error: 'Profile not found' });

        res.json({
            name: profile.name || '',
            email: profile.email || '',
            isEmailVerified: profile.isEmailVerified,
            hasDefaultPassword: await profile.matchPassword('shadow123')
        });
    } catch (err) {
        res.status(500).json({ error: 'Server Error' });
    }
});

router.post('/send-verification-otp', studentAuth, async (req, res) => {
    try {
        const { email } = req.body;
        if (!email) return res.status(400).json({ error: 'Email is required' });

        // Check if email is already in use by another verified profile
        const existingProfile = await StudentProfile.findOne({ email, isEmailVerified: true });
        if (existingProfile && existingProfile._id.toString() !== req.user.profileId) {
            return res.status(400).json({ error: 'This email is already registered to another account.' });
        }

        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes from now

        await StudentProfile.findOneAndUpdate(
            { classId: req.user.classId, rollNumber: req.user.rollNumber },
            { otp, otpExpiresAt }
        );

        const transporter = getTransporter();
        await transporter.sendMail({
            from: `"Shadow Attender" <${(process.env.BREVO_SMTP_USER || '').trim()}>`,
            to: email,
            subject: 'Verify your Student Email',
            text: `Your OTP for Shadow Attender is: ${otp}. It expires in 10 minutes.`
        });

        res.json({ message: 'OTP sent successfully' });
    } catch (err) {
        console.error('OTP Send Error:', err);
        res.status(500).json({ error: 'Failed to send OTP' });
    }
});

router.post('/verify-email', studentAuth, async (req, res) => {
    try {
        const { email, otp } = req.body;

        const profile = await StudentProfile.findOne({ classId: req.user.classId, rollNumber: req.user.rollNumber });
        if (!profile) return res.status(404).json({ error: 'Profile not found' });

        if (profile.otp !== otp || profile.otpExpiresAt < new Date()) {
            return res.status(400).json({ error: 'Invalid or expired OTP' });
        }

        profile.email = email;
        profile.isEmailVerified = true;
        profile.otp = undefined;
        profile.otpExpiresAt = undefined;
        await profile.save();

        res.json({ message: 'Email verified successfully' });
    } catch (err) {
        console.error('Verify Email Error:', err);
        res.status(500).json({ error: 'Server Error' });
    }
});

router.post('/change-password', studentAuth, async (req, res) => {
    try {
        const { oldPassword, newPassword } = req.body;

        const profile = await StudentProfile.findOne({ classId: req.user.classId, rollNumber: req.user.rollNumber });
        if (!profile) return res.status(404).json({ error: 'Profile not found' });

        const isMatch = await profile.matchPassword(oldPassword);
        if (!isMatch) return res.status(401).json({ error: 'Incorrect old password' });

        const salt = await bcrypt.genSalt(10);
        profile.password = await bcrypt.hash(newPassword, salt);
        await profile.save();

        res.json({ message: 'Password changed successfully' });
    } catch (err) {
        console.error('Change Password Error:', err);
        res.status(500).json({ error: 'Server Error' });
    }
});

router.post('/update-name', studentAuth, async (req, res) => {
    try {
        const { name } = req.body;
        await StudentProfile.findOneAndUpdate(
            { classId: req.user.classId, rollNumber: req.user.rollNumber },
            { name }
        );
        res.json({ message: 'Name updated successfully' });
    } catch (err) {
        res.status(500).json({ error: 'Server Error' });
    }
});

// ── Forgot Password flow ─────────────────────────────────────────────

router.post('/forgot-password', async (req, res) => {
    try {
        const { email } = req.body;
        if (!email) return res.status(400).json({ error: 'Email is required' });

        // Find all profiles with this email
        const profiles = await StudentProfile.find({ email, isEmailVerified: true });
        if (profiles.length === 0) {
            return res.status(404).json({ error: 'No verified accounts found with this email' });
        }

        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

        // Save OTP to all linked profiles (so they can reset any of them)
        await StudentProfile.updateMany(
            { email, isEmailVerified: true },
            { otp, otpExpiresAt }
        );

        const transporter = getTransporter();
        await transporter.sendMail({
            from: `"Shadow Attender" <${(process.env.BREVO_SMTP_USER || '').trim()}>`,
            to: email,
            subject: 'Password Reset OTP',
            text: `Your OTP to reset your password is: ${otp}. It expires in 10 minutes.`
        });

        res.json({ message: 'OTP sent to your email' });
    } catch (err) {
        console.error('Forgot Password Error:', err);
        res.status(500).json({ error: 'Server Error' });
    }
});

router.post('/reset-password', async (req, res) => {
    try {
        const { email, otp, newPassword } = req.body;

        const profiles = await StudentProfile.find({ email, isEmailVerified: true });
        if (profiles.length === 0) return res.status(404).json({ error: 'Account not found' });

        // Verify OTP on the first matching profile
        const profile = profiles[0];
        if (profile.otp !== otp || profile.otpExpiresAt < new Date()) {
            return res.status(400).json({ error: 'Invalid or expired OTP' });
        }

        const salt = await bcrypt.genSalt(10);
        const newHashedPassword = await bcrypt.hash(newPassword, salt);

        // Update password and clear OTP for ALL profiles linked to this email
        await StudentProfile.updateMany(
            { email, isEmailVerified: true },
            {
                password: newHashedPassword,
                $unset: { otp: 1, otpExpiresAt: 1 }
            }
        );

        res.json({ message: 'Password reset successfully for all linked classes' });
    } catch (err) {
        console.error('Reset Password Error:', err);
        res.status(500).json({ error: 'Server Error' });
    }
});

// ── Overall attendance report — O(1) lookup from StudentRecord ────────────
router.get('/report/:classId/:rollNumber', async (req, res) => {
    try {
        const { classId, rollNumber } = req.params;
        const rollNo = sanitizeRollNumber(rollNumber);

        if (!mongoose.Types.ObjectId.isValid(classId)) {
            return res.status(400).json({ error: 'Invalid Class ID' });
        }
        if (rollNo === null) {
            return res.status(400).json({ error: 'Invalid Roll Number' });
        }

        const classroom = await Classroom.findById(classId)
            .select('className subjects rollNumbers totalStudents blockedRollNumbers').lean();
        if (!classroom) return res.status(404).json({ error: 'Class not found' });

        const classRollNumbers = getClassRollNumbers(classroom);
        if (!classRollNumbers.includes(rollNo)) {
            return res.status(404).json({ error: 'Student not found' });
        }

        const blockedRolls = (classroom.blockedRollNumbers || [])
            .map(r => sanitizeRollNumber(r)).filter(Boolean);
        if (blockedRolls.includes(rollNo)) {
            return res.status(403).json({ error: 'This roll number\'s attendance is set to private by the class admin.' });
        }

        // O(1) lookup — single document per student
        const studentRecord = await StudentRecord.findOne({
            classId: new mongoose.Types.ObjectId(classId),
            rollNumber: rollNo
        }).lean();

        const lastUpdated = studentRecord?.lastSyncedAt || null;

        // Build report from pre-computed subjects in StudentRecord
        const statsMap = {};
        (studentRecord?.subjects || []).forEach(stat => {
            statsMap[stat.subjectId] = stat;
        });

        const finalReport = classroom.subjects.map(subject => {
            const stat = statsMap[subject._id.toString()] || { totalClasses: 0, attendedClasses: 0 };
            const { totalClasses, attendedClasses } = stat;
            const percentage = totalClasses === 0
                ? 0
                : parseFloat(((attendedClasses / totalClasses) * 100).toFixed(1));

            return {
                _id: subject._id,
                subjectName: subject.name,
                code: subject.code,
                percentage,
                attended: attendedClasses,
                total: totalClasses
            };
        });

        res.json({
            studentRoll: rollNo,
            className: classroom.className,
            lastUpdated,
            subjects: finalReport
        });

    } catch (err) {
        console.error('Report Error:', err);
        res.status(500).json({ error: 'Server Error' });
    }
});

// ── Day attendance — read from StudentRecord dayLog ────────────────────────
router.get('/day-attendance/:classId/:rollNumber/:date', async (req, res) => {
    try {
        const { classId, rollNumber, date } = req.params;
        const rollNo = sanitizeRollNumber(rollNumber);

        if (!mongoose.Types.ObjectId.isValid(classId)) {
            return res.status(400).json({ error: 'Invalid Class ID' });
        }
        if (rollNo === null) {
            return res.status(400).json({ error: 'Invalid Roll Number' });
        }

        const classroom = await Classroom.findById(classId)
            .select('rollNumbers totalStudents').lean();
        if (!classroom) return res.status(404).json({ error: 'Class not found' });

        const classRollNumbers = getClassRollNumbers(classroom);
        if (!classRollNumbers.includes(rollNo)) {
            return res.status(404).json({ error: 'Student not found' });
        }

        // Fix: extract date part directly to avoid UTC→local day shift
        const datePart = String(date).split('T')[0];
        const queryDate = new Date(`${datePart}T00:00:00.000Z`);

        // O(1) lookup
        const studentRecord = await StudentRecord.findOne({
            classId: new mongoose.Types.ObjectId(classId),
            rollNumber: rollNo
        }).lean();

        if (!studentRecord) {
            return res.json({ periods: [] });
        }

        const dayEntry = (studentRecord.dayLog || []).find(d => {
            const dDate = new Date(d.date).toISOString().split('T')[0];
            return dDate === datePart;
        });

        if (!dayEntry || !dayEntry.periods || dayEntry.periods.length === 0) {
            return res.json({ periods: [] });
        }

        // Status is already stored correctly ('Present', 'Absent', 'Present (DL)')
        // by syncStudentRecords in attendanceRoutes — no recomputation needed
        const periodsWithStatus = dayEntry.periods.map(p => ({
            periodNum: p.periodNum,
            subjectName: p.subjectName,
            status: p.status
        }));

        res.json({ periods: periodsWithStatus });
    } catch (err) {
        console.error('Error in day-attendance:', err);
        res.status(500).json({ error: 'Server Error' });
    }
});

// ── Subject history — read from StudentRecord dayLog ──────────────────────
router.get('/history/:classId/:rollNumber/:subjectId', async (req, res) => {
    try {
        const { classId, rollNumber, subjectId } = req.params;
        const rollNo = sanitizeRollNumber(rollNumber);

        if (!mongoose.Types.ObjectId.isValid(classId)) {
            return res.status(400).json({ error: 'Invalid Class ID' });
        }
        if (rollNo === null) {
            return res.status(400).json({ error: 'Invalid Roll Number' });
        }

        const classroom = await Classroom.findById(classId)
            .select('rollNumbers totalStudents').lean();
        if (!classroom) return res.status(404).json({ error: 'Class not found' });

        const classRollNumbers = getClassRollNumbers(classroom);
        if (!classRollNumbers.includes(rollNo)) {
            return res.status(404).json({ error: 'Student not found' });
        }

        // O(1) lookup
        const studentRecord = await StudentRecord.findOne({
            classId: new mongoose.Types.ObjectId(classId),
            rollNumber: rollNo
        }).lean();

        if (!studentRecord) {
            return res.json({ history: [] });
        }

        // Sort dayLog by date descending (newest first)
        const sortedDayLog = (studentRecord.dayLog || [])
            .slice()
            .sort((a, b) => new Date(b.date) - new Date(a.date));

        const history = [];

        sortedDayLog.forEach(day => {
            const relevantPeriods = (day.periods || []).filter(
                p => String(p.subjectId) === String(subjectId)
            );

            relevantPeriods.forEach(p => {
                history.push({
                    date: day.date,
                    status: p.status,   // already 'Present', 'Absent', or 'Present (DL)'
                    periodNum: p.periodNum
                });
            });
        });

        res.json({ history });

    } catch (err) {
        console.error('History Error:', err);
        res.status(500).json({ error: 'Server Error' });
    }
});

module.exports = router;