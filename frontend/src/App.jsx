import React, { useEffect, useState, lazy, Suspense } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { BrowserRouter as Router, Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

import { AuthProvider, useAuth } from '@/context/AuthContext.jsx';
import Navbar from './components/common/Navbar';
import Footer from './components/common/Footer';
import Loader from './components/common/Loader';
import AdminRoute from './components/routing/AdminRoute';
import ScrollToTop from './components/common/ScrollToTop';
import CookieConsent from './components/common/CookieConsent';

// Page Imports
import Home from './pages/Home';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import CourseCatalogue from './pages/CourseCatalogue';
import CourseDetail from './pages/CourseDetail';
import CourseEnrollment from './pages/CourseEnrollment';
import CourseAccess from './pages/CourseAccess';
import CourseReadingProgress from './components/courses/CourseReadingProgress';
import HowItWorks from './pages/HowItWorks';
import Pricing from './pages/Pricing';
import Contact from './pages/Contact';
import Blog from './pages/Blog';
import ForgotPassword from './pages/ForgotPassword';
import VerifyEmail from './pages/VerifyEmail';
import ResetPassword from './pages/ResetPassword';
import OAuthCallback from './pages/OAuthCallback';
import Profile from './pages/Profile';
import CompleteAccount from './pages/CompleteAccount';
import PaymentPage from './pages/PaymentPage';
import PaymentSuccess from './pages/PaymentSuccess';
import MaintenancePage from './pages/MaintenancePage';
import api from './services/api';


// Legal Page Imports
import PrivacyPolicy from './pages/PrivacyPolicy';
import TermsOfUse from './pages/TermsOfUse';
import RefundPolicy from './pages/RefundPolicy';
import VerifyCertificate from './pages/VerifyCertificate';
import PrivacyPolicycookie from './pages/PrivacyPolicycookie';
import NotFound from './pages/NotFound';

// Admin Imports — lazy-loaded: admin-only, no reason to ship this code to
// every learner's first page load (see course-player group below for why).
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard'));
const CourseForm = lazy(() => import('./pages/admin/CourseForm'));
const AdminJSONUpload = lazy(() => import('./pages/admin/AdminJSONUpload'));
const AdminCourseEnrollments = lazy(() => import('./pages/admin/AdminCourseEnrollments'));

// Course-player group — lazy-loaded together: these are only needed once a
// learner is actually inside a course, not on first paint of the site, and
// they're consistently among the largest route modules in the app.
const CourseViewer = lazy(() => import('./pages/CourseViewer'));
const LessonPlayer = lazy(() => import('./components/lessons/LessonPlayer'));
const AssessmentCenter = lazy(() => import('./components/assessment/AssessmentCenter'));

const PrivateRoute = () => {
    const { isAuthenticated, loading } = useAuth();
    if (loading) return <Loader />;
    return isAuthenticated ? <Outlet /> : <Navigate to="/login" />;
};

const App = () => {
    // Professional Terminal Message for DevTools
    useEffect(() => {
        console.log(
            "%c🚀 GENAICOURSE.IO — FRONTEND ACTIVE",
            "background: #4f46e5; color: white; font-size: 16px; font-weight: bold; padding: 10px; border-radius: 8px; font-family: sans-serif;"
        );
        console.log(
            "%c📡 Status: Operational\n%c🌍 Version: 1.2.0\n%c⚡ Environment: Production",
            "color: #10b981; font-weight: bold;",
            "color: #6366f1;",
            "color: #f59e0b;"
        );
    }, []);

    return (
        <AuthProvider>
            <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
                <AppContent />
            </Router>
        </AuthProvider>
    );
};

const AppContent = () => {
    const location = useLocation();
    const { user } = useAuth();

    // Pages that should not show the standard navbar
    const hideNavbarPaths = [
        '/learn',
        '/lessons/',
        '/assessment',
        '/admin'
    ];

    const shouldHideNavbar = hideNavbarPaths.some(path => location.pathname.includes(path));

    // Maintenance mode: poll the public status endpoint. Admins, and the /login and /admin
    // routes, always bypass this so the toggle can be switched back off from the console.
    const [maintenance, setMaintenance] = useState(null);
    useEffect(() => {
        let mounted = true;
        const check = () => api.get('/settings/status')
            .then(res => { if (mounted) setMaintenance(res.data?.data || null); })
            .catch(() => { if (mounted) setMaintenance(null); });
        check();
        const interval = setInterval(check, 60000);
        return () => { mounted = false; clearInterval(interval); };
    }, []);

    const isAdmin = user?.role === 'admin';
    const bypassesMaintenance = location.pathname.startsWith('/login') || location.pathname.startsWith('/admin');
    if (maintenance?.maintenanceMode && !isAdmin && !bypassesMaintenance) {
        return <MaintenancePage message={maintenance.maintenanceMessage} />;
    }

    return (
        <div className="min-h-screen bg-[var(--bg-main)] text-[var(--text-main)] font-sans selection:bg-blue-600 selection:text-white transition-colors duration-500">
            <ScrollToTop />
            {!shouldHideNavbar && <Navbar />}
            <main className="relative">
                <Suspense fallback={<Loader />}>
                <AnimatePresence mode="wait">
                    <Routes location={location} key={location.pathname}>
                        <Route path="/" element={<PageContainer><Home /></PageContainer>} />
                        <Route path="/courses" element={<PageContainer><CourseCatalogue /></PageContainer>} />
                        <Route path="/courses/:id" element={<PageContainer><CourseDetail /></PageContainer>} />
                        <Route path="/courses/:id/learn" element={<PageContainer><CourseViewer /></PageContainer>} />
                        <Route path="/courses/:id/enroll" element={<PageContainer><CourseEnrollment /></PageContainer>} />
                        <Route path="/courses/:id/access" element={<PageContainer><CourseAccess /></PageContainer>} />
                        <Route path="/courses/:id/assessment" element={<PageContainer><AssessmentCenter /></PageContainer>} />
                        <Route path="/courses/:courseId/lessons/:lessonId" element={<PageContainer><LessonPlayer /></PageContainer>} />
                        <Route path="/pricing" element={<PageContainer><Pricing /></PageContainer>} />
                        <Route path="/blog" element={<PageContainer><Blog /></PageContainer>} />
                        <Route path="/contact" element={<PageContainer><Contact /></PageContainer>} />
                        <Route path="/login" element={<PageContainer><Login /></PageContainer>} />
                        <Route path="/register" element={<PageContainer><Register /></PageContainer>} />
                        <Route path="/verify-email" element={<PageContainer><VerifyEmail /></PageContainer>} />
                        <Route path="/forgot-password" element={<PageContainer><ForgotPassword /></PageContainer>} />
                        <Route path="/reset-password/:token" element={<PageContainer><ResetPassword /></PageContainer>} />
                        <Route path="/how-it-works" element={<PageContainer><HowItWorks /></PageContainer>} />
                        <Route path="/oauth-callback" element={<PageContainer><OAuthCallback /></PageContainer>} />
                        <Route path="/payment-success" element={<PageContainer><PaymentSuccess /></PageContainer>} />
                        {/* Guest checkout: works logged-out (guest enters email) or logged-in */}
                        <Route path="/checkout/:id" element={<PageContainer><PaymentPage /></PageContainer>} />


                        {/* Legal Routes */}
                        <Route path="/privacy" element={<PageContainer><PrivacyPolicy /></PageContainer>} />
                        <Route path="/terms" element={<PageContainer><TermsOfUse /></PageContainer>} />
                        <Route path="/refund" element={<PageContainer><RefundPolicy /></PageContainer>} />
                        <Route path="/verify-certificate/:certificateId" element={<PageContainer><VerifyCertificate /></PageContainer>} />
                        <Route path="/v/:certificateId" element={<PageContainer><VerifyCertificate /></PageContainer>} />

                        <Route element={<PrivateRoute />}>
                            <Route path="/dashboard" element={<PageContainer><Dashboard /></PageContainer>} />
                            <Route path="/profile" element={<PageContainer><Profile /></PageContainer>} />
                            <Route path="/complete-account" element={<PageContainer><CompleteAccount /></PageContainer>} />
                        </Route>

                        {/* Admin Routes */}
                        <Route element={<AdminRoute />}>
                            <Route path="/admin/dashboard" element={<PageContainer><AdminDashboard /></PageContainer>} />
                            <Route path="/admin/courses/new" element={<PageContainer><CourseForm /></PageContainer>} />
                            <Route path="/admin/courses/json" element={<PageContainer><AdminJSONUpload /></PageContainer>} />
                            <Route path="/admin/courses/:id/edit" element={<PageContainer><CourseForm isEditing={true} /></PageContainer>} />
                            <Route path="/admin/courses/:id/enrollments" element={<PageContainer><AdminCourseEnrollments /></PageContainer>} />
                            <Route path="/privacy-cookie" element={<PageContainer><PrivacyPolicycookie /></PageContainer>} />
                        </Route>

                        {/* Catch-all: any URL that doesn't match a route above. Must stay
                            last so it never shadows a real route. */}
                        <Route path="*" element={<PageContainer><NotFound /></PageContainer>} />
                    </Routes>
                </AnimatePresence>
                </Suspense>
            </main>
            <Footer />
            <CookieConsent />

            <ToastContainer
                position="bottom-right"
                theme="light"
                toastClassName="bg-white text-slate-900 border border-slate-100 shadow-2xl rounded-2xl"
            />
        </div>
    );
};

const PageContainer = ({ children }) => (
    <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -10 }}
        transition={{ duration: 0.4, ease: [0.23, 1, 0.32, 1] }}
    >
        {children}
    </motion.div>
);

export default App;