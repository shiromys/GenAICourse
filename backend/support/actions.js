import { sendEmail } from '../services/emailService.js';
import { resetPasswordTemplate } from '../utils/email/templates/resetPasswordTemplate.js';
import { verificationTemplate } from '../utils/email/templates/verificationTemplate.js';
import { SupportError } from './tickets.js';

const site = () => process.env.FRONTEND_URL;

export const sendPasswordReset = async (user) => {
    const token = user.getResetPasswordToken();
    await user.save({ validateBeforeSave: false });
    try {
        await sendEmail(user.email, 'Password Reset Request - GENAICOURSE.IO', resetPasswordTemplate(user.name, `${site()}/reset-password/${token}`));
    } catch {
        throw new SupportError(502, 'email_failed', 'The email could not be sent. Please try again.');
    }
    return 'Password reset email sent. The link works for 10 minutes.';
};

export const sendVerification = async (user) => {
    if (user.emailVerifiedAt) throw new SupportError(400, 'already_verified', 'This email address is already verified.');
    const token = user.verificationToken || user.getVerificationToken();
    await user.save({ validateBeforeSave: false });
    try {
        await sendEmail(user.email, 'Verify Your Email - GENAICOURSE.IO', verificationTemplate(user.name, `${site()}/verify-email?token=${token}`));
    } catch {
        throw new SupportError(502, 'email_failed', 'The email could not be sent. Please try again.');
    }
    return 'Verification email sent.';
};
