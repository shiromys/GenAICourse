import { config } from './config.js';
import crypto from 'crypto';
import SupportTicket from '../models/SupportTicket.js';

/** Signed links, valid for 15 minutes, to files that arrived with a support email. */
const signature = (path, expires) =>
    crypto.createHmac('sha256', config('apiKey') || process.env.JWT_SECRET).update(`${path}:${expires}`).digest('hex');

const publicBase = () => (process.env.PUBLIC_API_URL || process.env.FRONTEND_URL || 'https://www.genaicourse.io').replace(/\/$/, '');

export const signedFileUrl = (ticketId, messageId, fileId) => {
    const path = `${ticketId}/${messageId}/${fileId}`;
    const expires = Math.floor(Date.now() / 1000) + 15 * 60;
    return `${publicBase()}/api/support-files/${path}?expires=${expires}&signature=${signature(path, expires)}`;
};

/** GET /api/support-files/:ticketId/:messageId/:fileId */
export const serveSupportFile = async (req, res, next) => {
    try {
        const { ticketId, messageId, fileId } = req.params;
        const expires = Number(req.query.expires);
        const given = Buffer.from(String(req.query.signature || ''));
        const wanted = Buffer.from(signature(`${ticketId}/${messageId}/${fileId}`, expires));
        if (!(expires > Date.now() / 1000) || given.length !== wanted.length || !crypto.timingSafeEqual(given, wanted)) {
            return res.status(403).send('This link has expired. Reload the ticket to get a new one.');
        }
        const ticket = await SupportTicket.findById(ticketId);
        const message = ticket?.messages.id(messageId);
        if (!message?.emailId || !message.attachments.some((a) => a.id === fileId)) return res.status(404).send('File not found.');

        const response = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(message.emailId)}/attachments/${encodeURIComponent(fileId)}`, {
            headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
            signal: AbortSignal.timeout(8000)
        });
        const file = response.ok ? await response.json() : null;
        if (!file?.download_url) return res.status(502).send('The file could not be fetched. Please try again.');
        res.redirect(file.download_url);
    } catch (error) {
        next(error);
    }
};
