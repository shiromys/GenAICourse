import express from 'express';
import {
    getAllUsers,
    getUserById,
    updateUserRole,
    deleteUser,
    permanentlyDeleteUser,
    getAllCourses,
    getCourse,
    createCourse,
    updateCourse,
    deleteCourse,
    uploadCourseFromJSON,
    getAllBlogPosts,
    getBlogPost,
    createBlogPost,
    updateBlogPost,
    deleteBlogPost,
    getDashboardStats,
    getCourseEnrollments,
    getPaymentAnalytics,
    getDeletedUsers,
    getRecentActivity,
    getQuizPerformance
} from '../controllers/adminController.js';
import { updateMaintenanceMode } from '../controllers/settingsController.js';
import { previewTestDataReset, verifyResetKey, exportResetBackup, resetTestData } from '../controllers/dataResetController.js';
import { grantCourseAccess, setAllCoursesAccess, grantQuizAttempt } from '../controllers/accessController.js';
import { getSupportTickets, updateSupportTicket, addTicketMessage } from '../controllers/supportTicketController.js';

import { getNexus, updateNexus, generateNexusKey, testNexusWebhook, retryNexusWebhooks } from '../controllers/nexusController.js';

import { protect, authorize } from '../middleware/auth.js';


const router = express.Router();

/**
 * Admin Routes
 * All routes require admin authentication
 */

// Apply admin authorization to all routes
router.use(protect);
router.use(authorize('admin'));

// JSON upload
router.post('/courses/save-json', uploadCourseFromJSON);

// Dashboard
// Dashboard & Analytics
router.get('/stats', getDashboardStats);
router.get('/payments/analytics', getPaymentAnalytics);
router.get('/activity', getRecentActivity);
router.get('/quiz-performance', getQuizPerformance);

// Global operations
router.put('/settings/maintenance', updateMaintenanceMode);
router.get('/data-reset/preview', previewTestDataReset);
router.post('/data-reset/verify-key', verifyResetKey);
router.post('/data-reset/backup', exportResetBackup);
router.post('/data-reset', resetTestData);

// Support tickets
router.get('/support-tickets', getSupportTickets);
router.put('/support-tickets/:id', updateSupportTicket);
router.post('/support-tickets/:id/messages', addTicketMessage);

// Nexus connection settings
router.get('/nexus', getNexus);
router.put('/nexus', updateNexus);
router.post('/nexus/generate-key', generateNexusKey);
router.post('/nexus/test', testNexusWebhook);
router.post('/nexus/retry', retryNexusWebhooks);

// Access overrides (support cases)
router.post('/users/:id/grant-course', grantCourseAccess);
router.put('/users/:id/all-access', setAllCoursesAccess);
router.post('/users/:id/grant-quiz-attempt', grantQuizAttempt);

// User management
router.get('/users', getAllUsers);
router.get('/users/:id', getUserById);
router.put('/users/:id/role', updateUserRole);
router.delete('/users/:id', deleteUser);
router.delete('/users/:id/permanent', permanentlyDeleteUser);
router.get('/deleted-users', getDeletedUsers);

// Course management
router.get('/courses', getAllCourses);
router.get('/courses/:id', getCourse);
router.post('/courses', createCourse);
router.put('/courses/:id', updateCourse);
router.delete('/courses/:id', deleteCourse);
router.get('/courses/:id/enrollments', getCourseEnrollments);

// Blog posts (card metadata only — the post itself is written and hosted on Blogger)
router.get('/blog-posts', getAllBlogPosts);
router.get('/blog-posts/:id', getBlogPost);
router.post('/blog-posts', createBlogPost);
router.put('/blog-posts/:id', updateBlogPost);
router.delete('/blog-posts/:id', deleteBlogPost);



export default router;
