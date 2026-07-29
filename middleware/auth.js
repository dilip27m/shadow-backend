const jwt = require('jsonwebtoken');

const auth = (req, res, next) => {
    try {
        const token = req.header('Authorization');

        if (!token) {
            return res.status(401).json({ error: 'No token, authorization denied' });
        }

        // Handle "Bearer <token>" format if sent from frontend
        const tokenString = token.replace('Bearer ', '');

        const decoded = jwt.verify(tokenString, process.env.JWT_SECRET);
        req.user = decoded;
        next();
    } catch (err) {
        res.status(401).json({ error: 'Token is not valid' });
    }
};

const requireAdmin = (req, res, next) => {
    if (req.user?.role === 'student') {
        return res.status(403).json({ error: 'Admin authentication required' });
    }
    next();
};

const requireStudent = (req, res, next) => {
    if (req.user?.role !== 'student') {
        return res.status(403).json({ error: 'Student authentication required' });
    }
    next();
};

const superAdminAuth = (req, res, next) => {
    const key = req.headers['x-super-admin-key'];
    if (!key || key !== process.env.SUPER_ADMIN_MASTER_KEY) {
        return res.status(401).json({ error: 'Unauthorized: Invalid Super Admin Key' });
    }
    next();
};

module.exports = {
    auth,
    requireAdmin,
    requireStudent,
    superAdminAuth
};