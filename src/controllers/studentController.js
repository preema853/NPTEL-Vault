const db = require('../config/db');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const bcrypt = require('bcryptjs');

// Configure multer for certificate uploads
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, 'public/certificates');
    },
    filename: (req, file, cb) => {
        const studentId = req.session.user.id;
        const courseId = req.body.course_id;
        const fileExt = path.extname(file.originalname);
        cb(null, `${studentId}_${courseId}${fileExt}`);
    }
});
const upload = multer({
    storage: storage,
    limits: { fileSize: 2 * 1024 * 1024 }
});

// Configure multer for profile photo uploads
const photoStorage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, 'public/images/students');
    },
    filename: (req, file, cb) => {
        const studentId = req.session.user.id;
        const fileExt = path.extname(file.originalname);
        cb(null, `${studentId}_photo${fileExt}`);
    }
});
const uploadPhoto = multer({ 
    storage: photoStorage,
    limits: { fileSize: 2 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        const allowedTypes = /jpeg|jpg|png|gif/;
        const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
        const mimetype = allowedTypes.test(file.mimetype);
        if (extname && mimetype) {
            return cb(null, true);
        }
        cb(new Error('Only image files are allowed!'));
    }
});

exports.showStudentHome = async (req, res) => {
    const studentId = req.session.user.id;
    const success = req.session.success;
    const error = req.session.error;
    req.session.success = null;
    req.session.error = null;
    
    try {
        const [studentDetails] = await db.execute('SELECT * FROM students WHERE reg_number = ?', [studentId]);
        const student = studentDetails[0];
        
        const [certificatesFromDB] = await db.execute('SELECT * FROM certificates WHERE student_reg_number = ? ORDER BY id ASC', [studentId]);
        
        const certificates = [
            certificatesFromDB[0] || {},
            certificatesFromDB[1] || {}
        ];
        
        res.render('student_dashboard', { student, certificates, success, error });
    } catch (err) {
        console.error(err);
        res.status(500).send('Error fetching student data.');
    }
};

exports.updateCertificate = (req, res, next) => {
    upload.single('certificateFile')(req, res, async (err) => {
        if (err) {
            console.error('File upload error:', err);
            if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
                req.session.error = 'Certificate file size must be 2 MB or less.';
                return res.redirect('/student/dashboard');
            }
            return res.status(500).send('File upload failed.');
        }

        const studentId = req.session.user.id;
        const { course_id, course_name, duration, start_date, end_date } = req.body;
        const file_path = req.file ? `/certificates/${req.file.filename}` : null;

        if (new Date(end_date) < new Date(start_date)) {
            req.session.error = 'End date cannot be earlier than start date.';
            return res.redirect('/student/dashboard');
        }
        
        try {
            const [existingCerts] = await db.execute(
                'SELECT * FROM certificates WHERE student_reg_number = ? AND course_id = ?',
                [studentId, course_id]
            );

            if (existingCerts.length > 0) {
                const updateQuery = `
                    UPDATE certificates
                    SET course_name = ?, duration = ?, start_date = ?, end_date = ?
                    ${file_path ? ', file_path = ?' : ''}
                    WHERE student_reg_number = ? AND course_id = ?
                `;
                const updateParams = [course_name, duration, start_date, end_date];
                if (file_path) updateParams.push(file_path);
                updateParams.push(studentId, course_id);

                await db.execute(updateQuery, updateParams);

            } else {
                await db.execute(
                    'INSERT INTO certificates (student_reg_number, course_id, course_name, duration, start_date, end_date, file_path) VALUES (?, ?, ?, ?, ?, ?, ?)',
                    [studentId, course_id, course_name, duration, start_date, end_date, file_path]
                );
            }
            
            req.session.success = 'Certificate details saved successfully!';
            res.redirect('/student/dashboard');

        } catch (err) {
            console.error('Database update error:', err);
            res.status(500).send('Failed to save certificate details.');
        }
    });
};

exports.deleteCertificate = async (req, res) => {
    const studentId = req.session.user.id;
    const { course_id } = req.params;

    try {
        const [certDetails] = await db.execute(
            'SELECT file_path FROM certificates WHERE student_reg_number = ? AND course_id = ?',
            [studentId, course_id]
        );

        if (certDetails.length > 0 && certDetails[0].file_path) {
            const filePath = path.join(__dirname, '..', '..', 'public', certDetails[0].file_path);
            
            fs.unlink(filePath, (err) => {
                if (err) {
                    console.error('Error deleting file:', err);
                }
            });
        }
        
        await db.execute(
            'UPDATE certificates SET file_path = NULL WHERE student_reg_number = ? AND course_id = ?',
            [studentId, course_id]
        );

        res.json({ success: true, message: 'Certificate file deleted successfully.' });

    } catch (err) {
        console.error('Database update error:', err);
        res.status(500).json({ success: false, message: 'Failed to delete certificate file.' });
    }
};

exports.showStudentProfile = async (req, res) => {
    const studentId = req.session.user.id;
    const success = req.session.success;
    req.session.success = null;

    try {
        const [studentDetails] = await db.execute('SELECT * FROM students WHERE reg_number = ?', [studentId]);
        const student = studentDetails[0];

        res.render('student_profile', { student, success, error: null });
    } catch (err) {
        console.error('Error fetching student profile:', err);
        res.status(500).send('Error loading student profile.');
    }
};

exports.updateStudentClass = async (req, res) => {
    const studentId = req.session.user.id;
    const { class: newClass } = req.body;

    if (!studentId || !newClass) {
        return res.status(400).send('Invalid request.');
    }

    try {
        await db.execute('UPDATE students SET class = ? WHERE reg_number = ?', [newClass, studentId]);

        req.session.user.class = newClass;
        
        req.session.success = 'Class updated successfully!';
        res.redirect('/student/dashboard');
    } catch (err) {
        console.error('Error updating student class:', err);
        res.status(500).send('Failed to update class.');
    }
};

exports.showDeleteConfirmation = (req, res) => {
    if (!req.session.user) {
        return res.redirect('/');
    }
    res.render('confirm_delete');
};

exports.deleteStudentAccount = async (req, res) => {
    const studentId = req.session.user.id;
    if (!studentId) {
        return res.redirect('/login?message=deleted');
    }

    try {
        const [certificates] = await db.execute('SELECT file_path FROM certificates WHERE student_reg_number = ?', [studentId]);
        
        for (const cert of certificates) {
            if (cert.file_path) {
                const filePath = path.join(__dirname, '..', '..', 'public', cert.file_path);
                fs.unlink(filePath, (err) => {
                    if (err) {
                        console.error(`Error deleting file: ${filePath}`, err);
                    }
                });
            }
        }

        await db.execute('DELETE FROM certificates WHERE student_reg_number = ?', [studentId]);
        await db.execute('DELETE FROM students WHERE reg_number = ?', [studentId]);
        
        req.session.destroy(err => {
            if (err) {
                console.error('Error destroying session:', err);
            }
            res.redirect('/login?message=deleted');
        });
        
    } catch (err) {
        console.error('Error deleting student account:', err);
        res.status(500).send('Failed to delete account. Please try again.');
    }
};

exports.updateProfilePhoto = async (req, res) => {
    const studentId = req.session.user.id;
    const success = req.session.success;
    req.session.success = null;
    
    try {
        if (!req.file) {
            const [studentDetails] = await db.execute('SELECT * FROM students WHERE reg_number = ?', [studentId]);
            const student = studentDetails[0];
            return res.render('student_profile', { student, success: null, error: 'Please select a photo to upload.' });
        }

        const photoPath = `/images/students/${req.file.filename}`;
        
        const [oldStudent] = await db.execute('SELECT photo FROM students WHERE reg_number = ?', [studentId]);
        if (oldStudent[0] && oldStudent[0].photo) {
            const oldPhotoPath = path.join(__dirname, '..', '..', 'public', oldStudent[0].photo);
            if (fs.existsSync(oldPhotoPath)) {
                fs.unlinkSync(oldPhotoPath);
            }
        }

        await db.execute('UPDATE students SET photo = ? WHERE reg_number = ?', [photoPath, studentId]);

        req.session.user.photo = photoPath;

        const [studentDetails] = await db.execute('SELECT * FROM students WHERE reg_number = ?', [studentId]);
        const student = studentDetails[0];

        res.render('student_profile', { student, success: 'Profile photo updated successfully!', error: null });
    } catch (err) {
        console.error('Error updating profile photo:', err);
        const [studentDetails] = await db.execute('SELECT * FROM students WHERE reg_number = ?', [studentId]);
        const student = studentDetails[0];
        res.render('student_profile', { student, success: null, error: 'Failed to update profile photo. Please try again.' });
    }
};

// Student Password Reset Functions
exports.showResetPassword = (req, res) => {
    const error = req.session.error;
    const message = req.session.message;
    req.session.error = null;
    req.session.message = null;
    res.render('reset', { title: 'Student Reset Password', error, message });
};

exports.updatePassword = async (req, res) => {
    const { newPassword, confirmPassword } = req.body;
    const studentId = req.session.user?.id;

    if (!studentId) {
        return res.redirect('/login');
    }

    if (newPassword !== confirmPassword) {
        req.session.error = 'Passwords do not match.';
        return res.redirect('/student/reset-password');
    }

    try {
        const hashedPassword = await bcrypt.hash(newPassword, 10);
        await db.execute('UPDATE students SET password = ? WHERE reg_number = ?', [hashedPassword, studentId]);
        
        req.session.message = 'Password updated successfully! Please log in with your new password.';
        res.redirect('/login'); 
    } catch (err) {
        console.error(err);
        req.session.error = 'Failed to update password. Please try again.';
        res.redirect('/student/reset-password');
    }
};
