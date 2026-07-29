const Announcement = require('../models/Announcement');
const { sendPushToClass } = require('../utils/pushService');

exports.getAnnouncements = async (req, res) => {
    try {
        // Announcements are time-sensitive; always bypass browser/proxy caches.
        res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');

        const oneDayAgo = new Date(Date.now() - 1 * 24 * 60 * 60 * 1000);

        // Clean up announcements whose due date passed more than 1 day ago
        await Announcement.deleteMany({
            classId: req.params.classId,
            dueDate: { $ne: null, $lt: oneDayAgo }
        });

        // Backfill expiresAt for old announcements that have dueDate but no expiresAt
        const needsBackfill = await Announcement.find({
            classId: req.params.classId,
            dueDate: { $ne: null },
            expiresAt: null
        });
        for (const ann of needsBackfill) {
            ann.expiresAt = new Date(new Date(ann.dueDate).getTime() + 1 * 24 * 60 * 60 * 1000);
            await ann.save();
        }

        const announcements = await Announcement.find({ classId: req.params.classId })
            .sort({ createdAt: -1 })
            .limit(100).lean();
        res.json({ announcements });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server Error' });
    }
};

exports.createAnnouncement = async (req, res) => {
    try {
        const { classId, title, description, subjectId, subjectName, dueDate } = req.body;

        if (!title) {
            return res.status(400).json({ error: 'title is required' });
        }

        if (classId && classId !== req.user.classId) {
            return res.status(403).json({ error: 'Unauthorized action for this class' });
        }

        // Compute expiry: 1 day after due date
        let expiresAt = null;
        if (dueDate) {
            expiresAt = new Date(new Date(dueDate).getTime() + 1 * 24 * 60 * 60 * 1000);
        }

        const announcement = new Announcement({
            classId: req.user.classId,
            title: title.trim(),
            description: (description || '').trim(),
            subjectId: subjectId || null,
            subjectName: subjectName || 'General',
            dueDate: dueDate || null,
            expiresAt
        });

        await announcement.save();
        res.status(201).json(announcement);

        // Send push notification (non-blocking) — link to the student's attention page
        sendPushToClass(req.user.classId, {
            title: `📢 New Announcement`,
            body: announcement.title,
            urlBuilder: (sub) => sub.rollNumber
                ? `/student/${sub.classId}/${sub.rollNumber}/attention`
                : '/'
        }).catch(() => { });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server Error' });
    }
};

exports.updateAnnouncement = async (req, res) => {
    try {
        const { title, description, subjectId, subjectName, dueDate } = req.body;

        const announcement = await Announcement.findById(req.params.id);
        if (!announcement) return res.status(404).json({ error: 'Announcement not found' });

        if (announcement.classId.toString() !== req.user.classId) {
            return res.status(403).json({ error: 'Unauthorized action for this class' });
        }

        // Update fields
        if (title) announcement.title = title.trim();
        if (description !== undefined) announcement.description = (description || '').trim();
        if (subjectId !== undefined) announcement.subjectId = subjectId || null;
        if (subjectName !== undefined) announcement.subjectName = subjectName || 'General';
        if (dueDate !== undefined) {
            announcement.dueDate = dueDate || null;
            // Recompute expiry: 1 day after due date
            if (dueDate) {
                announcement.expiresAt = new Date(new Date(dueDate).getTime() + 1 * 24 * 60 * 60 * 1000);
            } else {
                announcement.expiresAt = null;
            }
        }

        await announcement.save();
        res.json(announcement);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server Error' });
    }
};

exports.deleteAnnouncement = async (req, res) => {
    try {
        const announcement = await Announcement.findById(req.params.id);
        if (!announcement) return res.status(404).json({ error: 'Announcement not found' });

        if (announcement.classId.toString() !== req.user.classId) {
            return res.status(403).json({ error: 'Unauthorized action for this class' });
        }

        await Announcement.findByIdAndDelete(req.params.id);
        res.json({ message: 'Announcement deleted' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server Error' });
    }
};
