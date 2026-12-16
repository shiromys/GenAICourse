import { sendEmail } from '../services/emailService.js';
import { contactTemplate } from '../utils/email/templates/contactTemplate.js';
import { createTicket } from '../support/tickets.js';
import { escapeHtml } from '../support/email.js';

/**
 * Handle Contact Form Submission
 */
export const handleContactForm = async (req, res, next) => {
    try {
        const { name, email, subject, message, website } = req.body;

        // Spam trap: `website` is a field real visitors never see or fill.
        if (website) {
            return res.status(200).json({ success: true, message: 'Message sent successfully!' });
        }

        // 1. Validation
        const fields = [name, email, subject, message];
        if (fields.some((v) => typeof v !== 'string' || !v.trim())) {
            return res.status(400).json({
                success: false,
                message: 'All fields are required.'
            });
        }
        if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(email.trim())) {
            return res.status(400).json({ success: false, message: 'Please enter a valid email address.' });
        }
        if (name.length > 100 || email.length > 200 || subject.length > 200 || message.length > 5000) {
            return res.status(400).json({ success: false, message: 'Your message is too long. Please shorten it (5,000 characters at most).' });
        }

        // 2. Set the recipient to your ONLY working inbox
        const recipientEmail = 'info@genaicourse.io';

        console.log(`📡 Sending inquiry from ${name} to ${recipientEmail}`);

        // Log the inquiry as a support ticket so it shows up in the admin panel and in the
        // Nexus, in addition to the email notification below.
        let ticket = null;
        try {
            ticket = await createTicket({ name: name.trim(), email, subject: subject.trim(), message: message.trim() });
        } catch (ticketError) {
            console.error('⚠️ Failed to create support ticket record:', ticketError.message);
        }

        try {
            // 3. Trigger the send
            await sendEmail(
                recipientEmail,                                   // TO: info@
                `📩 New Inquiry: ${subject} from ${name}`,        // Subject
                contactTemplate({ name: escapeHtml(name), email: escapeHtml(email), subject: escapeHtml(subject), message: escapeHtml(message) }),
                email.trim()                                      // REPLY-TO: User's Email
            );

            return res.status(200).json({
                success: true,
                message: "Message sent successfully!"
            });
        } catch (emailError) {
            console.error('❌ Email failed:', emailError.message);
            // The message is safe in the ticket system, so don't ask the visitor to resend it.
            if (ticket) {
                return res.status(200).json({ success: true, message: 'Message sent successfully!' });
            }
            return res.status(500).json({
                success: false,
                message: 'Failed to send email notification.'
            });
        }
    } catch (error) {
        next(error);
    }
};

export default { handleContactForm };