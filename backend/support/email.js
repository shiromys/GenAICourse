import { config } from './config.js';
import crypto from 'crypto';
import { Resend } from 'resend';

export const escapeHtml = (value) => String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const inboundSecretKey = () => config('inboundSecret');

export const inboundDomain = () => String(config('inboundDomain')).trim().toLowerCase();

export const emailCaptureOn = () => Boolean(inboundDomain() && inboundSecretKey());

const ticketMac = (ticketId) =>
    crypto.createHmac('sha256', inboundSecretKey()).update(String(ticketId)).digest('hex').slice(0, 10);

/** Where the user's answer should go: back into the ticket when email capture is on. */
export const replyAddress = (ticketId) => emailCaptureOn()
    ? `ticket+${ticketId}.${ticketMac(ticketId)}@${inboundDomain()}`
    : 'info@genaicourse.io';

export const ticketIdFromAddress = (address) => {
    const match = /ticket\+([0-9a-f]{24})\.([0-9a-f]{10})@/i.exec(address || '');
    if (!match) return null;
    const [, id, mac] = match.map((s) => s.toLowerCase());
    return mac === ticketMac(id) ? id : null;
};

export const sendTicketReply = async (ticket, bodyText, idempotencyKey) => {
    const resend = new Resend(process.env.RESEND_API_KEY);
    const lastId = [...ticket.messages].reverse().find((m) => m.emailMessageId)?.emailMessageId;
    const { error } = await resend.emails.send({
        from: 'GenAICourse Support <info@genaicourse.io>',
        to: ticket.email,
        replyTo: replyAddress(ticket._id),
        subject: /^re:/i.test(ticket.subject) ? ticket.subject : `Re: ${ticket.subject}`,
        text: `${bodyText}\n\nGenAICourse.IO Support`,
        html: `<div style="font-family:sans-serif;white-space:pre-wrap">${escapeHtml(bodyText)}</div>` +
            '<p style="font-family:sans-serif;color:#64748b">GenAICourse.IO Support</p>',
        ...(lastId ? { headers: { 'In-Reply-To': lastId, References: lastId } } : {})
    }, idempotencyKey ? { idempotencyKey } : undefined);
    if (error) throw new Error(error.message);
};
