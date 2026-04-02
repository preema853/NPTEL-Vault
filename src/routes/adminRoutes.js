const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');

// Route for the main dashboard page
router.get('/dashboard', adminController.showAdminHome);

// Route for handling class selection form submission
router.post('/students', adminController.showStudentDetails);

// Route to generate and download the PDF report
router.post('/report', adminController.generateReport);

// ⭐ NEW ROUTE for Reset Password Page
router.get('/reset-password', adminController.showResetPassword);

// ⭐ NEW ROUTE to handle the password update form submission
router.post('/update-password', adminController.updatePassword);

// ⭐ NEW ROUTE for Deleting an Admin Account
router.get('/delete-account', adminController.deleteAdminAccount);

router.post('/grant-access', adminController.grantAdminAccess);

module.exports = router;