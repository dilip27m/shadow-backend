const nodemailer = require('nodemailer');

const getTransporter = () => {
    return nodemailer.createTransport({
        host: 'smtp-relay.brevo.com',
        port: 587,
        secure: false, // true for 465, false for other ports
        auth: {
            user: (process.env.BREVO_SMTP_USER || '').trim(),
            pass: (process.env.BREVO_SMTP_PASS || '').trim(),
        },
    });
};

module.exports = getTransporter;
