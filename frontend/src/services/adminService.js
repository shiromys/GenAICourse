import api from './api';

/**
 * Admin Service
 * Handles all admin-related API calls
 */

const adminService = {
    // Get dashboard stats
    getDashboardStats: async () => {
        const response = await api.get('/admin/stats');
        return response.data;
    },

    // Get payment analytics
    getPaymentAnalytics: async () => {
        const response = await api.get('/admin/payments/analytics');
        return response.data;
    },

    // Get all users
    getAllUsers: async () => {
        const response = await api.get('/admin/users');
        return response.data;
    },

    // Get deleted users (Audit Log)
    getDeletedUsers: async () => {
        const response = await api.get('/admin/deleted-users');
        return response.data;
    },

    // Get recent platform activity (purchases, quiz passes, completions)
    getRecentActivity: async () => {
        const response = await api.get('/admin/activity');
        return response.data;
    },

    // Get per-quiz performance (attempts, avg score, pass rate)
    getQuizPerformance: async () => {
        const response = await api.get('/admin/quiz-performance');
        return response.data;
    },

    // Get user by ID
    getUserById: async (id) => {
        const response = await api.get(`/admin/users/${id}`);
        return response.data;
    },

    // Update user role
    updateUserRole: async (id, role) => {
        const response = await api.put(`/admin/users/${id}/role`, { role });
        return response.data;
    },

    // Delete user (Soft)
    deleteUser: async (id) => {
        const response = await api.delete(`/admin/users/${id}`);
        return response.data;
    },
    
    // Delete user (Permanent)
    permanentlyDeleteUser: async (id) => {
        const response = await api.delete(`/admin/users/${id}/permanent`);
        return response.data;
    },

    // Get all courses (including unpublished)
    getAllCourses: async () => {
        const response = await api.get('/admin/courses');
        return response.data;
    },

    // Get single course
    getCourse: async (id) => {
        const response = await api.get(`/admin/courses/${id}`);
        return response.data;
    },

    // Create new course
    createCourse: async (courseData) => {
        const response = await api.post('/admin/courses', courseData);
        return response.data;
    },

    // Update course
    updateCourse: async (id, courseData) => {
        const response = await api.put(`/admin/courses/${id}`, courseData);
        return response.data;
    },

    // Delete course
    deleteCourse: async (id) => {
        const response = await api.delete(`/admin/courses/${id}`);
        return response.data;
    },

    // Get course enrollments
    getCourseEnrollments: async (id) => {
        const response = await api.get(`/admin/courses/${id}/enrollments`);
        return response.data;
    },

    // Get quiz by ID
    getQuiz: async (id) => {
        const response = await api.get(`/quizzes/${id}`);
        return response.data;
    },

    // ---- Blog posts (card metadata only — posts are written/hosted on Blogger) ----

    // Get all blog posts, published and draft
    getAllBlogPosts: async () => {
        const response = await api.get('/admin/blog-posts');
        return response.data;
    },

    // Get single blog post
    getBlogPost: async (id) => {
        const response = await api.get(`/admin/blog-posts/${id}`);
        return response.data;
    },

    // Create blog post card
    createBlogPost: async (postData) => {
        const response = await api.post('/admin/blog-posts', postData);
        return response.data;
    },

    // Update blog post card
    updateBlogPost: async (id, postData) => {
        const response = await api.put(`/admin/blog-posts/${id}`, postData);
        return response.data;
    },

    // Delete blog post card
    deleteBlogPost: async (id) => {
        const response = await api.delete(`/admin/blog-posts/${id}`);
        return response.data;
    },

    // ---- Global operations ----

    // Public maintenance status (also used inside the admin console for the System tab)
    getSettingsStatus: async () => {
        const response = await api.get('/settings/status');
        return response.data;
    },

    // Toggle maintenance mode / update its message
    updateMaintenanceMode: async ({ maintenanceMode, maintenanceMessage }) => {
        const response = await api.put('/admin/settings/maintenance', { maintenanceMode, maintenanceMessage });
        return response.data;
    },

    // Preview what a test-data reset would delete, without deleting anything
    previewDataReset: async () => {
        const response = await api.get('/admin/data-reset/preview');
        return response.data;
    },

    // Step 1 of the wipe flow: check the Railway-only secret key alone, before showing the
    // confirm-phrase step. Does not touch any data.
    verifyResetKey: async (resetKey) => {
        const response = await api.post('/admin/data-reset/verify-key', { resetKey });
        return response.data;
    },

    // Step 2: pull a full JSON backup of everything about to be deleted, as a file download.
    // Requires the same resetKey + confirm phrase the real delete requires. responseType:
    // 'blob' so axios hands back raw file bytes instead of trying to parse them as JSON.
    exportResetBackup: async (resetKey, confirm) => {
        const response = await api.post('/admin/data-reset/backup', { resetKey, confirm }, { responseType: 'blob' });
        return response;
    },

    // Step 3: actually wipe test data — requires the exact confirmation phrase AND the
    // Railway-only secret key.
    resetTestData: async (resetKey, confirm) => {
        const response = await api.post('/admin/data-reset', { resetKey, confirm });
        return response.data;
    },

    // ---- Support tickets ----

    getSupportTickets: async (status) => {
        const response = await api.get('/admin/support-tickets', { params: status ? { status } : {} });
        return response.data;
    },

    updateSupportTicket: async (id, updates) => {
        const response = await api.put(`/admin/support-tickets/${id}`, updates);
        return response.data;
    },

    addTicketMessage: async (id, message) => {
        const response = await api.post(`/admin/support-tickets/${id}/messages`, message);
        return response.data;
    },

    // ---- Access overrides (support cases) ----

    grantCourseAccess: async (userId, courseId) => {
        const response = await api.post(`/admin/users/${userId}/grant-course`, { courseId });
        return response.data;
    },

    setAllCoursesAccess: async (userId, hasAllCoursesAccess) => {
        const response = await api.put(`/admin/users/${userId}/all-access`, { hasAllCoursesAccess });
        return response.data;
    },

    grantQuizAttempt: async (userId, courseId, reason) => {
        const response = await api.post(`/admin/users/${userId}/grant-quiz-attempt`, { courseId, reason });
        return response.data;
    },

    // Nexus connection settings
    getNexus: async () => (await api.get('/admin/nexus')).data,
    updateNexus: async (changes) => (await api.put('/admin/nexus', changes)).data,
    generateNexusKey: async () => (await api.post('/admin/nexus/generate-key')).data,
    testNexus: async () => (await api.post('/admin/nexus/test')).data,
    retryNexus: async () => (await api.post('/admin/nexus/retry')).data,
};

export default adminService;
