import User from '../models/User.js';
import { recordActivity } from '../support/activity.js';
import UserProgress from '../models/UserProgress.js';
import { generateToken } from '../middleware/auth.js';
import { sendEmail } from '../services/emailService.js';
import { issueCertificate } from '../services/certificateService.js';
import { welcomeTemplate } from '../utils/email/templates/welcomeTemplate.js';
import { loginAlertTemplate } from '../utils/email/templates/loginAlertTemplate.js';
import { resetPasswordTemplate } from '../utils/email/templates/resetPasswordTemplate.js';
import { resetConfirmationTemplate } from '../utils/email/templates/resetConfirmationTemplate.js';
import { verificationTemplate } from '../utils/email/templates/verificationTemplate.js';

/**
 * Authentication Controller
 * Handles user registration, login, and profile management
 */

/**
 * @desc    Register a new user
 * @route   POST /api/auth/register
 * @access  Public
 */
export const register = async (req, res, next) => {
    try {
        const { name, email, password, role = 'User', profile = {} } = req.body;

        // Check if user already exists
        const existingUser = await User.findOne({ email });
        if (existingUser) {
            return res.status(400).json({
                success: false,
                message: 'User already exists with this email'
            });
        }

        // Role validation (only admin can create instructor or admin roles)
        let userRole = role;
        if (role !== 'User') {
            const userCount = await User.countDocuments();
            if (userCount > 0) {
                const currentUser = await User.findById(req.user?._id);
                if (!currentUser || currentUser.role !== 'admin') {
                    userRole = 'User';
                }
            } else {
                userRole = 'admin'; // First user becomes admin
            }
        }

        // Create user
        const user = new User({
            name,
            email,
            password,
            role: userRole,
            profile: profile,
            isVerified: true // Temporarily set to true by default so students can sign in immediately
        });

        // Generate verification token (still good to have for later)
        let verificationUrl = '';
        if (user.role !== 'admin') {
            const token = user.getVerificationToken();
            verificationUrl = `${process.env.FRONTEND_URL}/verify-email?token=${token}`;
        }

        await user.save();

        // 🔥 SEND WELCOME OR VERIFICATION EMAIL
        try {
            if (user.role === 'admin' || user.isVerified) {
                await sendEmail(
                    user.email,
                    'Welcome to GENAICOURSE.IO 🚀',
                    welcomeTemplate(user.name)
                );
            } else {
                await sendEmail(
                    user.email,
                    'Verify Your Email - GENAICOURSE.IO',
                    verificationTemplate(user.name, verificationUrl)
                );
            }
        } catch (emailError) {
            console.error('❌ Failed to send initial email:', emailError.message);
        }

        const token = generateToken(user._id);

        res.status(201).json({
            success: true,
            message: `${userRole} registered successfully`,
            data: {
                user: user.getPublicProfile(),
                token
            }
        });
    } catch (error) {
        next(error);
    }
};

/**
 * @desc    Login user
 * @route   POST /api/auth/login
 * @access  Public
 */
export const login = async (req, res, next) => {
    try {
        const { email, password } = req.body;

        const user = await User.findOne({ email }).select('+password');

        if (!user) {
            return res.status(401).json({
                success: false,
                message: 'Invalid email or password'
            });
        }

        if (user.isDeleted) {
            return res.status(401).json({
                success: false,
                message: 'Account not found or has been deleted.'
            });
        }

        if (!user.isActive) {
            return res.status(401).json({
                success: false,
                message: 'Your account has been deactivated'
            });
        }

        const isPasswordMatch = await user.comparePassword(password);

        if (!isPasswordMatch) {
            await recordActivity(user._id, 'sign_in_failed', 'Sign-in failed: wrong password', { req, area: 'Account', outcome: 'failed' });
            return res.status(401).json({
                success: false,
                message: 'Invalid email or password'
            });
        }

        user.lastLoginAt = new Date();
        user.isVerified = true; // Auto-verify on successful login to prevent blocking students during development
        await user.save();
        await recordActivity(user._id, 'sign_in', 'Signed in', { req, area: 'Account', outcome: 'success' });

        // 🔥 SEND LOGIN SECURITY ALERT
        try {
            await sendEmail(
                user.email,
                'Security Alert: New Sign-in Detected - GENAICOURSE.IO',
                loginAlertTemplate(user.name)
            );
        } catch (emailError) {
            console.error('❌ Failed to send login alert email:', emailError.message);
        }

        const token = generateToken(user._id);

        res.status(200).json({
            success: true,
            message: 'Login successful',
            data: {
                user: user.getPublicProfile(),
                token
            }
        });
    } catch (error) {
        next(error);
    }
};

/**
 * @desc    Get current user profile
 * @route   GET /api/auth/me
 * @access  Private
 */
export const getMe = async (req, res, next) => {
    try {
        const user = await User.findById(req.user._id).populate('enrolledCourses.courseId', 'title description thumbnail');

        res.status(200).json({
            success: true,
            data: user.getPublicProfile()
        });
    } catch (error) {
        next(error);
    }
};

/**
 * @desc    Update user profile
 * @route   PUT /api/auth/profile
 * @access  Private
 */
export const updateProfile = async (req, res, next) => {
    try {
        const { name, email, profile, preferences } = req.body;

        const user = await User.findById(req.user._id);

        if (name) user.name = name;
        if (email) user.email = email;
        if (profile) user.profile = { ...user.profile, ...profile };
        if (preferences) user.preferences = { ...user.preferences, ...preferences };

        await user.save();

        res.status(200).json({
            success: true,
            message: 'Profile updated successfully',
            data: user.getPublicProfile()
        });
    } catch (error) {
        next(error);
    }
};

/**
 * @desc    Change password
 * @route   PUT /api/auth/change-password
 * @access  Private
 */
export const changePassword = async (req, res, next) => {
    try {
        const { newPassword } = req.body;

        const user = await User.findById(req.user._id).select('+password');

        user.password = newPassword;
        await user.save();

        res.status(200).json({
            success: true,
            message: 'Password changed successfully'
        });
    } catch (error) {
        next(error);
    }
};

/**
 * @desc    Verify email
 * @route   POST /api/auth/verify-email
 * @access  Public
 */
export const verifyEmail = async (req, res, next) => {
    try {
        const { token } = req.body;

        const user = await User.findOne({ verificationToken: token });

        if (!user) {
            return res.status(400).json({
                success: false,
                message: 'Invalid verification token'
            });
        }

        user.isVerified = true;
        user.emailVerifiedAt = new Date();
        user.verificationToken = undefined;
        await user.save();

        res.status(200).json({
            success: true,
            message: 'Email verified successfully'
        });
    } catch (error) {
        next(error);
    }
};

/**
 * @desc    Logout user
 * @route   POST /api/auth/logout
 * @access  Private
 */
export const logout = async (req, res, next) => {
    try {
        await recordActivity(req.user._id, 'sign_out', 'Signed out', { req, area: 'Account', outcome: 'success' });
        res.status(200).json({
            success: true,
            message: 'Logout successful'
        });
    } catch (error) {
        next(error);
    }
};

/**
 * @desc    Get all users (admin only)
 * @route   GET /api/auth/users
 * @access  Private (Admin)
 */
export const getAllUsers = async (req, res, next) => {
    try {
        const { page = 1, limit = 10, role, search } = req.query;

        const query = {};
        if (role) query.role = role;
        if (search) {
            query.$or = [
                { name: { $regex: search, $options: 'i' } },
                { email: { $regex: search, $options: 'i' } }
            ];
        }

        const users = await User.find(query)
            .select('-password')
            .sort({ createdAt: -1 })
            .limit(limit * 1)
            .skip((page - 1) * limit);

        const total = await User.countDocuments(query);

        res.status(200).json({
            success: true,
            data: {
                users,
                pagination: {
                    page: parseInt(page),
                    limit: parseInt(limit),
                    total,
                    pages: Math.ceil(total / limit)
                }
            }
        });
    } catch (error) {
        next(error);
    }
};

/**
 * @desc    Handle OAuth success and redirect to frontend with token
 * @route   GET /api/auth/oauth/success
 * @access  Private (Internal)
 */
export const oauthSuccess = async (req, res, next) => {
    try {
        await recordActivity(req.user._id, 'sign_in', 'Signed in with a social account', { req, area: 'Account', outcome: 'success' });
        if (!req.user) {
            return res.status(401).json({
                success: false,
                message: 'Authentication failed'
            });
        }

        const token = generateToken(req.user._id);
        const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';

        res.redirect(`${frontendUrl}/oauth-callback?token=${token}`);
    } catch (error) {
        next(error);
    }
};

/**
 * @desc    Forgot Password - Generate reset token and send email
 * @route   POST /api/auth/forgot-password
 * @access  Public
 */
export const forgotPassword = async (req, res, next) => {
    try {
        const { email } = req.body;

        if (!email) {
            return res.status(400).json({
                success: false,
                message: 'Please provide an email address'
            });
        }

        const user = await User.findOne({ email: email.toLowerCase() });

        const successMessage = 'If an account exists with this email, you will receive password reset instructions.';

        if (!user) {
            return res.status(200).json({
                success: true,
                message: successMessage
            });
        }

        const resetToken = user.getResetPasswordToken();
        await user.save({ validateBeforeSave: false });

        const resetUrl = `${process.env.FRONTEND_URL}/reset-password/${resetToken}`;

        try {
            await sendEmail(
                user.email,
                'Password Reset Request - GENAICOURSE.IO',
                resetPasswordTemplate(user.name, resetUrl)
            );

            return res.status(200).json({
                success: true,
                message: successMessage
            });

        } catch (emailError) {
            user.resetPasswordToken = undefined;
            user.resetPasswordExpire = undefined;
            await user.save({ validateBeforeSave: false });

            console.error('❌ Failed to send password reset email:', emailError);

            return res.status(200).json({
                success: true,
                message: successMessage
            });
        }

    } catch (error) {
        next(error);
    }
};

/**
 * @desc    Reset Password - Validate token and update password
 * @route   PUT /api/auth/reset-password/:resetToken
 * @access  Public
 */
export const resetPassword = async (req, res, next) => {
    try {
        const { resetToken } = req.params;
        const { password } = req.body;

        if (!password) {
            return res.status(400).json({ success: false, message: 'Please provide a new password' });
        }

        if (password.length < 6) {
            return res.status(400).json({ success: false, message: 'Password must be at least 6 characters' });
        }

        const crypto = await import('crypto');
        const hashedToken = crypto.createHash('sha256').update(resetToken).digest('hex');

        const user = await User.findOne({
            resetPasswordToken: hashedToken,
            resetPasswordExpire: { $gt: Date.now() }
        });

        if (!user) {
            return res.status(400).json({ success: false, message: 'Invalid or expired reset token' });
        }

        // A guest account (created automatically during guest checkout, with a
        // random password the buyer never chose) can land here too — it's the
        // only way back in for a guest who never clicked "Set Up Account" and
        // is now on a new device or past the login session's expiry. Setting a
        // real password this way is just as valid a "completed setup" as the
        // dedicated flow, so it needs to fully graduate the account the same
        // way: clear isGuest (or certificates and full profile access stay
        // withheld even though they can now log in) and issue anything earned
        // while still a guest.
        const wasGuest = user.isGuest;
        user.password = password;
        user.resetPasswordToken = undefined;
        user.resetPasswordExpire = undefined;
        user.emailVerifiedAt = user.emailVerifiedAt || new Date(); // the link arrived by email
        if (wasGuest) {
            user.isGuest = false;
            user.isVerified = true;
        }

        await user.save();
        await recordActivity(user._id, 'action', 'Reset their password', { req, area: 'Account', outcome: 'success' });

        let certificatesIssued = 0;
        if (wasGuest) {
            certificatesIssued = await issuePendingCertificates(user);
        }

        try {
            await sendEmail(
                user.email,
                'Password Reset Successful - GENAICOURSE.IO',
                resetConfirmationTemplate(user.name)
            );
        } catch (emailError) {
            console.error('❌ Failed to send confirmation email:', emailError);
        }

        const token = generateToken(user._id);

        res.status(200).json({
            success: true,
            message: certificatesIssued > 0
                ? `Password reset successful — ${certificatesIssued} certificate${certificatesIssued > 1 ? 's' : ''} now ready to download.`
                : 'Password reset successful',
            data: { user: user.getPublicProfile(), token }
        });

    } catch (error) {
        next(error);
    }
};

/**
 * @desc    Resend verification email
 * @route   POST /api/auth/resend-verification
 * @access  Public
 */
export const resendVerification = async (req, res, next) => {
    try {
        const { email } = req.body;

        if (!email) {
            return res.status(400).json({
                success: false,
                message: 'Please provide an email address'
            });
        }

        const user = await User.findOne({ email: email.toLowerCase() });

        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'No user found with this email'
            });
        }

        if (user.isVerified) {
            return res.status(400).json({
                success: false,
                message: 'This account is already verified'
            });
        }

        // Generate new token if needed or use existing
        const token = user.verificationToken || user.getVerificationToken();
        if (!user.verificationToken) await user.save();

        const verificationUrl = `${process.env.FRONTEND_URL}/verify-email?token=${token}`;

        try {
            await sendEmail(
                user.email,
                'Verify Your Email - GENAICOURSE.IO',
                verificationTemplate(user.name, verificationUrl)
            );

            res.status(200).json({
                success: true,
                message: 'Verification email resent successfully'
            });
        } catch (emailError) {
            console.error('❌ Failed to resend verification email:', emailError.message);
            res.status(500).json({
                success: false,
                message: 'Failed to send verification email. Please try again later.'
            });
        }

    } catch (error) {
        next(error);
    }
};

/**
 * Retroactively issues certificates for any course a (formerly-guest) user
 * finished before their account was fully set up — course completion is
 * never blocked, only the certificate itself was withheld, since it carries
 * the account's name. Shared by completeAccountSetup and resetPassword, since
 * both are valid ways for a guest to become a full account.
 */
const issuePendingCertificates = async (user) => {
    let certificatesIssued = 0;
    try {
        const pendingProgress = await UserProgress.find({
            userId: user._id,
            completedAt: { $ne: null },
            certificate: null,
        });

        for (const progress of pendingProgress) {
            const lastQuiz = progress.completedQuizzes?.[progress.completedQuizzes.length - 1];
            const score = lastQuiz?.score ?? 0;
            const grade = score >= 90 ? 'A' : score >= 80 ? 'B' : score >= 70 ? 'C+' : score >= 60 ? 'C' : 'Pass';

            const certificate = await issueCertificate({
                userId: user._id,
                courseId: progress.courseId,
                score,
                grade,
            });
            if (certificate) {
                progress.certificate = certificate._id;
                await progress.save();
                certificatesIssued += 1;
            }
        }
    } catch (certError) {
        // Never fail the caller over a certificate hiccup — log and move on.
        console.error('❌ Retroactive certificate issuance failed:', certError.message);
    }
    return certificatesIssued;
};

/**
 * @desc    Complete account setup for a guest account created during checkout —
 *          sets a real name and password, converting it into a fully login-capable
 *          account. Certificates are withheld until this runs (see certificateController).
 * @route   PUT /api/auth/complete-setup
 * @access  Private (the guest is already logged in via the token issued at checkout)
 */
export const completeAccountSetup = async (req, res, next) => {
    try {
        const { name, password } = req.body;

        const user = await User.findById(req.user._id).select('+password');
        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        if (!user.isGuest) {
            return res.status(400).json({ success: false, message: 'Your account setup is already complete.' });
        }

        user.name = name;
        user.password = password; // hashed by the pre-save hook
        user.isGuest = false;
        user.isVerified = true;
        await user.save();
        await recordActivity(user._id, 'action', 'Completed account setup (guest to registered)', { req, area: 'Account', outcome: 'success' });

        const certificatesIssued = await issuePendingCertificates(user);

        res.status(200).json({
            success: true,
            message: certificatesIssued > 0
                ? `Account setup complete — ${certificatesIssued} certificate${certificatesIssued > 1 ? 's' : ''} now ready to download.`
                : 'Account setup complete — you can now log in with your password from anywhere.',
            certificatesIssued,
            data: user.getPublicProfile()
        });
    } catch (error) {
        next(error);
    }
};

export default {
    register,
    login,
    getMe,
    updateProfile,
    changePassword,
    forgotPassword,
    resetPassword,
    resendVerification,
    verifyEmail,
    logout,
    getAllUsers,
    oauthSuccess,
    completeAccountSetup
};
