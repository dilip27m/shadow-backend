const sanitizeRollNumber = (value) => {
    if (!value) return null;
    const str = typeof value === 'string' ? value : String(value);
    const cleaned = str.trim().toLowerCase();
    return cleaned || null;
};

const getClassRollNumbers = (classroom) => {
    if (Array.isArray(classroom?.rollNumbers) && classroom.rollNumbers.length > 0) {
        return classroom.rollNumbers
            .map((roll) => sanitizeRollNumber(roll))
            .filter(Boolean);
    }
    return [];
};

module.exports = {
    sanitizeRollNumber,
    getClassRollNumbers
};
