const express = require('express');
const path = require('path');
const session = require('express-session');
const bodyParser = require('body-parser');
const multer = require('multer');
const studentRoutes = require('./src/routes/studentRoutes');
const adminRoutes = require('./src/routes/adminRoutes');
const authMiddleware = require('./src/middleware/authMiddleware');
const authController = require('./src/controllers/authController');
const db = require('./src/db');
const mysqlDb = require('./src/config/db');

// Configure multer for student registration photo uploads
const photoStorage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, 'public/images/students');
    },
    filename: (req, file, cb) => {
        const ext = file.originalname.substring(file.originalname.lastIndexOf('.'));
        cb(null, 'reg_' + Date.now() + ext);
    }
});
const uploadPhoto = multer({ 
    storage: photoStorage,
    limits: { fileSize: 2 * 1024 * 1024 },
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

const app = express();
const port = process.env.PORT || 3000;

// ====================================================================
// 1. DEFINE the middleware function (place it here for organization)
// ====================================================================
function preventCaching(req, res, next) {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
}
// ====================================================================

// Set EJS as the view engine
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Serve static files from the 'public' directory
app.use(express.static(path.join(__dirname, 'public')));

// Middleware setup
app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());
app.use(session({
    secret: 'your_strong_secret_key_here',
    resave: false,
    saveUninitialized: true,
    cookie: { 
        secure: false,
        maxAge: 86400000 // 24 hours in milliseconds
    }
}));

// Home page redirection
app.get('/', (req, res) => {
    res.render('index');
});
app.get('/home', (req, res) => {
    res.render('index'); 
});

// --- Public Routes (No Caching Prevention Needed) ---
app.get('/login', authController.showLogin);
app.post('/login', authController.login);
app.get('/register', authController.showRegister);
app.post('/register', uploadPhoto.single('photo'), authController.registerStudent);
app.get('/find-details', (req, res) => {
    res.render('find-details');
});
app.get('/admin/register', authController.showAdminRegister);
app.post('/admin/register', authController.registerAdmin);
app.get('/logout', authController.logout);

// This route is now covered by the app.use('/admin', ...) rule below
// It will automatically get both isAdmin and preventCaching middleware
app.get('/admin/student-details', authMiddleware.isAdmin, async (req, res) => {
    try {
        const selectedClasses = req.query.selectedClasses;
        const classesArray = Array.isArray(selectedClasses) ? selectedClasses : [selectedClasses];
        
        // Fetch students from MySQL with photo field
        const placeholders = classesArray.map(() => '?').join(', ');
        const [students] = await mysqlDb.execute(
            `SELECT * FROM students WHERE class IN (${placeholders})`,
            classesArray
        );
        
        const [certificates] = await mysqlDb.execute('SELECT * FROM certificates');
        const [courseDetails] = await mysqlDb.execute('SELECT DISTINCT course_id, course_name FROM certificates');
        
        const certificatesByStudent = {};
        certificates.forEach(cert => {
            if (!certificatesByStudent[cert.student_reg_number]) {
                certificatesByStudent[cert.student_reg_number] = [];
            }
            certificatesByStudent[cert.student_reg_number].push(cert);
        });

        res.render('admin_student_details', {
            selectedClasses: classesArray,
            students: students,
            certificatesByStudent: certificatesByStudent,
            courseDetails: courseDetails
        });
    } catch (error) {
        console.error('Error fetching student details:', error);
        res.status(500).send('An error occurred while fetching student details.');
    }
});


// =======================================================================
// 2. APPLY the middleware to your protected routes
// =======================================================================
// For any route starting with /student, first check if the user is a student,
// then apply caching prevention before proceeding to the studentRoutes.
app.use('/student', authMiddleware.isStudent, preventCaching, studentRoutes);

// For any route starting with /admin, first check if the user is an admin,
// then apply caching prevention before proceeding to the adminRoutes.
app.use('/admin', authMiddleware.isAdmin, preventCaching, adminRoutes);
// =======================================================================


// Start the server
app.listen(port, () => {
    console.log(`Server is running on http://localhost:${port}`);
});