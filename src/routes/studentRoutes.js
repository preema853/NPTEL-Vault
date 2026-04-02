const express = require('express');
const router = express.Router();
const studentController = require('../controllers/studentController');
const multer = require('multer');

// Configure multer for profile photo uploads
const photoStorage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, 'public/images/students');
    },
    filename: (req, file, cb) => {
        const studentId = req.session.user.id;
        const fileExt = file.originalname.substring(file.originalname.lastIndexOf('.'));
        cb(null, `${studentId}_photo${fileExt}`);
    }
});
const uploadPhoto = multer({ 
    storage: photoStorage,
    limits: { fileSize: 2 * 1024 * 1024 }, // 2MB limit
    fileFilter: (req, file, cb) => {
        const allowedTypes = /jpeg|jpg|png|gif/;
        const extname = allowedTypes.test(file.originalname.substring(file.originalname.lastIndexOf('.')).toLowerCase());
        const mimetype = allowedTypes.test(file.mimetype);
        if (extname && mimetype) {
            return cb(null, true);
        }
        cb(new Error('Only image files are allowed!'));
    }
});

// Student Dashboard Page
router.get('/dashboard', studentController.showStudentHome);

// Update certificate details
router.post('/update-certificate', studentController.updateCertificate);

// Delete certificate details
router.post('/delete-certificate/:course_id', studentController.deleteCertificate);

// Student Profile page
router.get('/profile', studentController.showStudentProfile);

// Handle student class update
router.post('/profile', studentController.updateStudentClass);

// Handle profile photo upload
router.post('/profile/photo', uploadPhoto.single('profilePhoto'), studentController.updateProfilePhoto);

// Show account deletion confirmation page
router.get('/profile/delete', studentController.showDeleteConfirmation);

// Handle permanent account deletion
router.post('/profile/delete/confirm', studentController.deleteStudentAccount);

// Student Reset Password routes
router.get('/reset-password', studentController.showResetPassword);
router.post('/update-password', studentController.updatePassword);

module.exports = router;
