const db = require('../config/db');
const bcrypt = require('bcryptjs');

// Renders the student registration page
exports.showRegister = (req, res) => {
    const error = req.session.error;
    req.session.error = null;
    res.render('register', { error });
};

// Renders the admin registration page
exports.showAdminRegister = async (req, res) => {
    const error = req.session.error;
    req.session.error = null;

    try {
        const [settings] = await db.execute('SELECT admin_registration_enabled FROM settings WHERE id = 1');
        const adminRegistrationEnabled = settings[0]?.admin_registration_enabled;

        // If registration is disabled, show the error page
        if (!adminRegistrationEnabled) {
            return res.render('error', { message: 'Admin registration is currently disabled.' });
        }
        
        // Otherwise, allow registration
        res.render('admin_register', { error });
    } catch (err) {
        console.error('Error fetching settings:', err);
        res.render('error', { message: 'An internal server error occurred.' });
    }
};


// Handles new student registration
exports.registerStudent = async (req, res) => {
    const { name, reg_number, class_name, email, password } = req.body;
    if (!name || !reg_number || !class_name || !email || !password) {
        req.session.error = 'All fields are required.';
        return res.redirect('/register');
    }

    const normalizedName = name.trim().replace(/\s+/g, ' ');
    const normalizedRegNumber = reg_number.trim();

    if (!/^[A-Za-z\s]+$/.test(normalizedName)) {
        req.session.error = 'Full name can contain letters and spaces only.';
        return res.redirect('/register');
    }

    if (!/^\d{8}$/.test(normalizedRegNumber)) {
        req.session.error = 'Registration number must contain exactly 8 digits.';
        return res.redirect('/register');
    }

    try {
        // Check if email already exists in students table
        const [existingStudent] = await db.execute('SELECT email FROM students WHERE email = ?', [email]);
        if (existingStudent.length > 0) {
            req.session.error = 'This email is already registered as a student.';
            return res.redirect('/register');
        }
        
        // Check if email already exists in admins table
        const [existingAdmin] = await db.execute('SELECT email FROM admins WHERE email = ?', [email]);
        if (existingAdmin.length > 0) {
            req.session.error = 'This email is already registered as an admin.';
            return res.redirect('/register');
        }
        
        const hashedPassword = await bcrypt.hash(password, 10);
        
        // Get photo path if uploaded
        const photo = req.file ? `/images/students/${req.file.filename}` : null;
        
        await db.execute(
            'INSERT INTO students (name, reg_number, class, email, password, photo) VALUES (?, ?, ?, ?, ?, ?)',
            [normalizedName, normalizedRegNumber, class_name, email, hashedPassword, photo]
        );
        req.session.message = 'Registration successful! Please login.';
        res.redirect('/login');
    } catch (err) {
        console.error(err);
        req.session.error = 'Registration failed. Registration number or email may already be in use.';
        res.redirect('/register');
    }
};


// Handles new admin registration
exports.registerAdmin = async (req, res) => {
    const { name, email, password } = req.body;
    if (!name || !email || !password) {
        req.session.error = 'All fields are required.';
        return res.redirect('/admin/register');
    }

    try {
        // Check if admin registration is enabled before proceeding
        const [settings] = await db.execute('SELECT admin_registration_enabled FROM settings WHERE id = 1');
        const adminRegistrationEnabled = settings[0]?.admin_registration_enabled;

        if (!adminRegistrationEnabled) {
            return res.render('error', { message: 'Admin registration is currently disabled.' });
        }

        // Check if email already exists in admins table
        const [existingAdmin] = await db.execute('SELECT email FROM admins WHERE email = ?', [email]);
        if (existingAdmin.length > 0) {
            req.session.error = 'This email is already registered as an admin.';
            return res.redirect('/admin/register');
        }
        
        // Check if email already exists in students table
        const [existingStudent] = await db.execute('SELECT email FROM students WHERE email = ?', [email]);
        if (existingStudent.length > 0) {
            req.session.error = 'This email is already registered as a student.';
            return res.redirect('/admin/register');
        }

        const hashedPassword = await bcrypt.hash(password, 10);
        await db.execute(
            'INSERT INTO admins (name, email, password) VALUES (?, ?, ?)',
            [name, email, hashedPassword]
        );

        // Update the settings table to disable further admin registrations
        await db.execute('UPDATE settings SET admin_registration_enabled = FALSE WHERE id = 1');

        req.session.message = 'Admin registration successful! Please login.';
        res.redirect('/login');
    } catch (err) {
        console.error(err);
        req.session.error = 'Admin registration failed. Email may already be in use.';
        res.redirect('/admin/register');
    }
};

// Renders the common login page for students and admins
exports.showLogin = (req, res) => {
    const error = req.session.error;
    const message = req.session.message;
    req.session.error = null;
    req.session.message = null;
    res.render('login', { error, message });
};

// Handles login for both students and admins
exports.login = async (req, res) => {
    const { email, password } = req.body;
    try {
        const [students] = await db.execute('SELECT * FROM students WHERE email = ?', [email]);
        if (students.length > 0) {
            const student = students[0];
            const isMatch = await bcrypt.compare(password, student.password);
            if (isMatch) {
                req.session.user = { id: student.reg_number, role: 'student', name: student.name, photo: student.photo };
                return res.redirect('/student/dashboard');
            }
        }
        const [admins] = await db.execute('SELECT * FROM admins WHERE email = ?', [email]);
        if (admins.length > 0) {
            const admin = admins[0];
            const isMatch = await bcrypt.compare(password, admin.password);
            if (isMatch) {
                req.session.user = { id: admin.id, role: 'admin', name: admin.name };
                return res.redirect('/admin/dashboard');
            }
        }
        req.session.error = 'Invalid email or password.';
        res.redirect('/login');
    } catch (err) {
        console.error(err);
        res.status(500).send('Server Error');
    }
};

// Handles user logout
exports.logout = (req, res) => {
    req.session.destroy(err => {
        if (err) {
            return res.status(500).send('Could not log out.');
        }
        res.redirect('/login');
    });
};
