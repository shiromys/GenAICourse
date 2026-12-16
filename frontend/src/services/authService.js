import api from './api';

const authService = {
    register: async (userData) => {
        const response = await api.post('/auth/register', userData);
        // NOTE: We do NOT set user/token here — user must log in after registration
        return response.data;
    },

    login: async (credentials) => {
        const response = await api.post('/auth/login', credentials);
        if (response.data.success && response.data.data.token) {
            localStorage.setItem('token', response.data.data.token);
            localStorage.setItem('user', JSON.stringify(response.data.data.user));
        }
        return response.data;
    },

    logout: () => {
        // Tell the server (for the account's activity history) without waiting for it.
        const token = localStorage.getItem('token');
        if (token) {
            // fetch, not the axios client: an expired token must not trigger its redirect to /login.
            fetch(`${api.defaults.baseURL}/auth/logout`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, keepalive: true }).catch(() => {});
        }
        localStorage.removeItem('token');
        localStorage.removeItem('user');
    },

    /**
     * Fetches the freshest user profile from the server.
     * Use this after payment to pick up new enrolledCourses.
     */
    getCurrentUser: async () => {
        const response = await api.get('/auth/me');
        if (response.data.success) {
            // Keep localStorage in sync
            localStorage.setItem('user', JSON.stringify(response.data.data));
        }
        return response.data;
    },

    updateProfile: async (userData) => {
        const response = await api.put('/auth/profile', userData);
        if (response.data.success) {
            localStorage.setItem('user', JSON.stringify(response.data.data));
        }
        return response.data;
    },

    changePassword: async (passwordData) => {
        const response = await api.put('/auth/change-password', passwordData);
        return response.data;
    },

    /**
     * Converts a guest account (created during guest checkout) into a full
     * account by setting a real name and password.
     */
    completeAccountSetup: async ({ name, password }) => {
        const response = await api.put('/auth/complete-setup', { name, password });
        if (response.data.success) {
            localStorage.setItem('user', JSON.stringify(response.data.data));
        }
        return response.data;
    },

    getStoredUser: () => {
        try {
            const user = localStorage.getItem('user');
            return user ? JSON.parse(user) : null;
        } catch (error) {
            console.error('Error parsing stored user:', error);
            localStorage.removeItem('user');
            return null;
        }
    },

    getToken: () => localStorage.getItem('token'),
};

export default authService;
