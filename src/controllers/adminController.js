const db = require('../config/db');
const path = require('path');
const PDFDocument = require('pdfkit');
const bcrypt = require('bcryptjs'); // Import bcrypt for password hashing

// This function now fetches all necessary data and prepares it for the EJS template
exports.showAdminHome = async (req, res) => {
    try {
        const [allStudents] = await db.execute('SELECT * FROM students');
        const [allCertificates] = await db.execute('SELECT * FROM certificates ORDER BY student_reg_number, id ASC');

        // Create a map of certificates for easy lookup by student
        const certificatesByStudent = allCertificates.reduce((acc, cert) => {
            if (!acc[cert.student_reg_number]) {
                acc[cert.student_reg_number] = [];
            }
            acc[cert.student_reg_number].push(cert);
            return acc;
        }, {});

        // Filter students based on selected classes
        let students = allStudents;
        let selectedClasses = req.query.selectedClasses || [];
        if (!Array.isArray(selectedClasses)) {
            selectedClasses = [selectedClasses];
        }
        if (selectedClasses.length > 0 && !selectedClasses.includes('ALL')) {
            students = allStudents.filter(student => selectedClasses.includes(student.class));
        }

        // Calculate summary statistics
        const summary = {
            completed_2_courses: 0,
            completed_1_course: 0,
            both_pending: 0
        };

        students.forEach(student => {
            const studentCerts = certificatesByStudent[student.reg_number] || [];
            const completedCertificates = studentCerts.filter(cert => cert.file_path);

            if (completedCertificates.length === 2) {
                summary.completed_2_courses++;
            } else if (completedCertificates.length === 1) {
                summary.completed_1_course++;
            } else {
                summary.both_pending++;
            }
        });

        const [courseDetails] = await db.execute('SELECT DISTINCT course_id, course_name FROM certificates');

        // The template now receives the filtered students and the certificatesByStudent map
        res.render('admin_dashboard', {
            students,
            summary,
            selectedClasses,
            certificatesByStudent,
            courseDetails
        });

    } catch (err) {
        console.error(err);
        res.status(500).send('Error fetching data for admin dashboard.');
    }
};

exports.showStudentDetails = async (req, res) => {
    const selectedClasses = req.body.classes;

    if (!selectedClasses || selectedClasses.length === 0) {
        return res.redirect('/admin/dashboard?error=Please select at least one class.');
    }

    try {
        let sql = 'SELECT * FROM students WHERE class IN (?)';
        const [studentsData] = await db.execute(sql, [selectedClasses]);

        const [certificatesData] = await db.execute('SELECT * FROM certificates');
        const [courses] = await db.execute('SELECT DISTINCT course_id, course_name FROM certificates');

        const studentsWithCerts = studentsData.map(student => {
            const studentCertificates = certificatesData.filter(cert => cert.student_reg_number === student.reg_number);
            return {
                ...student,
                certificates: studentCertificates
            };
        });

        res.render('admin_dashboard', {
            students: studentsWithCerts,
            selectedClasses,
            courseDetails: courses
        });

    } catch (err) {
        console.error('Error fetching student details:', err);
        res.status(500).send('Error loading student details.');
    }
};

// Generates a PDF report
exports.generateReport = async (req, res) => {
    let classesToQuery = [];
    try {
        const { classes } = req.body;
        // Safely parse the JSON string from the form
        classesToQuery = JSON.parse(classes);

        // Handle the 'ALL' case to include all classes
        if (classesToQuery.includes('ALL')) {
            classesToQuery = ['I MCA A', 'I MCA B', 'II MCA A', 'II MCA B'];
        }

        const placeholders = classesToQuery.map(() => '?').join(', ');

        // Fetch all students and their certificates for the selected classes
        const [data] = await db.execute(`
            SELECT
                s.reg_number,
                s.name AS student_name,
                s.class,
                c.course_id,
                c.course_name,
                c.duration,
                c.start_date,
                c.end_date,
                c.file_path
            FROM students AS s
            LEFT JOIN certificates AS c ON s.reg_number = c.student_reg_number
            WHERE s.class IN (${placeholders})
            ORDER BY s.reg_number, c.course_id
        `, classesToQuery);

        const doc = new PDFDocument();
        const filename = `report_${new Date().toISOString().substring(0, 10)}.pdf`;

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        doc.pipe(res);

        // PDF content logic
        doc.fontSize(20).text('Student Certificate Report', { align: 'center' });
        doc.moveDown();

        const summaryCounts = await calculateSummary(classesToQuery);
        doc.fontSize(14).text(`Completed 2 courses: ${summaryCounts.completedTwo}`);
        doc.text(`Completed 1 course: ${summaryCounts.completedOne}`);
        doc.text(`Both Pending: ${summaryCounts.pending}`);
        doc.moveDown();

        let currentRegNumber = null;
        let studentCerts = [];
        let firstStudent = true;

        // Group data by student for the PDF
        data.forEach((row, index) => {
            if (row.reg_number !== currentRegNumber) {
                // New student or the first one
                if (studentCerts.length > 0) {
                    // Print previous student's info
                    if (!firstStudent) doc.moveDown();
                    printStudentDetails(doc, studentCerts);
                    firstStudent = false;
                }
                // Reset for the new student
                currentRegNumber = row.reg_number;
                studentCerts = [];
            }
            // Add the current row's certificate to the list
            if (row.course_id) {
                studentCerts.push(row);
            }
        });

        // Print the last student's details
        if (studentCerts.length > 0) {
            if (!firstStudent) doc.moveDown();
            printStudentDetails(doc, studentCerts);
        }

        // Handle students with no certificates
        const studentsWithNoCerts = await getStudentsWithNoCertificates(classesToQuery);
        if (studentsWithNoCerts.length > 0) {
            doc.moveDown();
            doc.fontSize(16).text('Students with No Certificates Submitted:', { underline: true }).moveDown();
            studentsWithNoCerts.forEach(student => {
                doc.fontSize(12).text(`Reg. No.: ${student.reg_number}, Name: ${student.name}`);
            });
        }

        doc.end();

    } catch (err) {
        console.error('Error generating PDF report:', err);
        res.status(500).send('Error generating PDF report. Please ensure classes are selected and try again.');
    }
};

// Helper function to calculate summary for PDF
async function calculateSummary(classesToQuery) {
    const placeholders = classesToQuery.map(() => '?').join(', ');
    const [counts] = await db.execute(`
        SELECT
            SUM(CASE WHEN num_certs = 2 THEN 1 ELSE 0 END) AS completedTwo,
            SUM(CASE WHEN num_certs = 1 THEN 1 ELSE 0 END) AS completedOne,
            SUM(CASE WHEN num_certs = 0 THEN 1 ELSE 0 END) AS pending
        FROM (
            SELECT s.reg_number, COUNT(c.course_id) AS num_certs
            FROM students AS s
            LEFT JOIN certificates AS c ON s.reg_number = c.student_reg_number
            WHERE s.class IN (${placeholders})
            GROUP BY s.reg_number
        ) AS summary_counts
    `, classesToQuery);
    return counts[0];
}

// Helper function for PDF content
function printStudentDetails(doc, studentCerts) {
    const student = studentCerts[0];
    doc.fontSize(14).text(`Reg. No.: ${student.reg_number}, Name: ${student.student_name}`);
    doc.fontSize(12).text(`Class: ${student.class}`);
    studentCerts.forEach(cert => {
        doc.text(`- Course: ${cert.course_name} (${cert.course_id})`, { indent: 20 });
        doc.text(`  Duration: ${cert.duration}`, { indent: 20 });
        doc.text(`  Dates: ${cert.start_date ? new Date(cert.start_date).toLocaleDateString() : 'N/A'} to ${cert.end_date ? new Date(cert.end_date).toLocaleDateString() : 'N/A'}`, { indent: 20 });
        doc.text(`  Status: ${cert.file_path ? 'Certificate Uploaded' : 'Pending'}`, { indent: 20 });
        doc.moveDown(0.5);
    });
}

async function getStudentsWithNoCertificates(classesToQuery) {
    const placeholders = classesToQuery.map(() => '?').join(', ');
    const [students] = await db.execute(`
        SELECT s.reg_number, s.name
        FROM students AS s
        LEFT JOIN certificates AS c ON s.reg_number = c.student_reg_number
        WHERE s.class IN (${placeholders})
        GROUP BY s.reg_number
        HAVING COUNT(c.course_id) = 0
    `, classesToQuery);
    return students;
}

// ⭐ NEW: Function to render the reset password page with an error/success message
exports.showResetPassword = (req, res) => {
    const error = req.session.error;
    const message = req.session.message;
    req.session.error = null;
    req.session.message = null;
    res.render('reset', { title: 'Reset Password', error, message });
};

exports.updatePassword = async (req, res) => {
    const { newPassword, confirmPassword } = req.body;
    const adminId = req.session.user?.id;

    if (!adminId) {
        return res.redirect('/login');
    }

    if (newPassword !== confirmPassword) {
        req.session.error = 'Passwords do not match.';
        return res.redirect('/admin/reset-password');
    }

    try {
        const hashedPassword = await bcrypt.hash(newPassword, 10);
        await db.execute('UPDATE admins SET password = ? WHERE id = ?', [hashedPassword, adminId]);
        
        // ⭐ NEW: Set a success message in the session and redirect to login
        req.session.message = 'Password updated successfully! Please log in with your new password.';
        res.redirect('/login'); 
    } catch (err) {
        console.error(err);
        req.session.error = 'Failed to update password. Please try again.';
        res.redirect('/admin/reset-password');
    }
};


// src/controllers/adminController.js

// ... (all existing code) ...

// ⭐ NEW: Function to handle the admin account deletion
exports.deleteAdminAccount = async (req, res) => {
    const adminId = req.session.user?.id;
    if (!adminId) {
        return res.redirect('/login');
    }

    try {
        await db.execute('DELETE FROM admins WHERE id = ?', [adminId]);

        // Destroy the session and redirect to logout
        req.session.destroy(err => {
            if (err) {
                console.error(err);
                return res.status(500).send('Could not log out.');
            }
            // ⭐ Change the redirect to pass a query parameter
            res.redirect('/logout?message=deleted');
        });
    } catch (err) {
        console.error(err);
        res.status(500).send('Server Error: Failed to delete account.');
    }
};

exports.grantAdminAccess = async (req, res) => {
    if (req.session.user?.role !== 'admin') {
        return res.status(403).send('Access denied.');
    }
    
    try {
        await db.execute('UPDATE settings SET admin_registration_enabled = TRUE WHERE id = 1');
        req.session.message = 'Admin registration has been enabled. A new admin can now register.';
        res.redirect('/admin/dashboard');
    } catch (err) {
        console.error(err);
        req.session.error = 'Failed to enable admin registration.';
        res.redirect('/admin/dashboard');
    }
};