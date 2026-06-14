const mongoose = require('mongoose');
const bcrypt = require('bcrypt');

const studentProfileSchema = new mongoose.Schema({
    classId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Classroom',
        required: true
    },
    rollNumber: {
        type: String,
        required: true,
        trim: true
    },
    password: {
        type: String,
        required: true
    },
    email: {
        type: String,
        trim: true,
        sparse: true // Allows multiple null/undefined values but unique actual emails
    },
    isEmailVerified: {
        type: Boolean,
        default: false
    },
    name: {
        type: String,
        trim: true
    },
    otp: {
        type: String
    },
    otpExpiresAt: {
        type: Date
    }
}, { timestamps: true });

// Compound index to ensure roll numbers are unique only within a specific class
studentProfileSchema.index({ classId: 1, rollNumber: 1 }, { unique: true });
// Unique email index (sparse ensures only verified/provided emails must be unique)
studentProfileSchema.index({ email: 1 }, { unique: true, sparse: true });

// Method to verify password
studentProfileSchema.methods.matchPassword = async function (enteredPassword) {
    return await bcrypt.compare(enteredPassword, this.password);
};

module.exports = mongoose.model('StudentProfile', studentProfileSchema);
