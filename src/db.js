// This is a mock database file with hardcoded data for testing purposes.
// You should replace this with your actual database queries.

const students = [
    { reg_number: '110', name: 'Rashi', class: 'II MCA A' },
    { reg_number: '140', name: 'john', class: 'II MCA A' },
    { reg_number: '171', name: 'preema', class: 'II MCA B' },
    { reg_number: '178', name: 'abhi', class: 'II MCA A' },
];

const certificates = [
    { reg_number: '110', course_id: 'noc25_ne20', course_name: 'AJAX', duration: '12 weeks', start_date: new Date('2025-02-08'), end_date: new Date('2025-09-01'), file_path: '/uploads/certs/110_noc25_ne20.pdf' },
    { reg_number: '140', course_id: 'noc25_ne20', course_name: 'ajax', duration: '12 weeks', start_date: new Date('2025-05-02'), end_date: new Date('2025-07-08'), file_path: '/uploads/certs/140_noc25_ne20.pdf' },
    { reg_number: '171', course_id: 'ec_101', course_name: 'AI', duration: '12 weeks', start_date: new Date('2025-02-06'), end_date: new Date('2025-06-08'), file_path: null },
    { reg_number: '171', course_id: 'ec_102', course_name: 'jupyter', duration: '12 weeks', start_date: new Date('2025-01-23'), end_date: new Date('2025-09-05'), file_path: null },
    { reg_number: '178', course_id: 'noc25_ne23', course_name: 'data base', duration: '12 weeks', start_date: new Date('2025-06-06'), end_date: new Date('2025-08-31'), file_path: null },
];

const courseDetails = [
    { course_id: 'noc25_ne20', course_name: 'AJAX' },
    { course_id: 'ec_101', course_name: 'AI' },
    { course_id: 'ec_102', course_name: 'jupyter' },
    { course_id: 'noc25_ne23', course_name: 'data base' },
];

const db = {
    getStudentsByClasses: (classes) => {
        if (classes.includes('ALL')) {
            return students;
        }
        return students.filter(student => classes.includes(student.class));
    },
    getCertificatesByClasses: (classes) => {
        const selectedStudents = db.getStudentsByClasses(classes).map(s => s.reg_number);
        return certificates.filter(cert => selectedStudents.includes(cert.reg_number));
    },
    getCourseDetails: () => {
        return courseDetails;
    }
};

module.exports = db;