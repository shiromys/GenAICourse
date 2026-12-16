/**
 * Email capture: Resend calls POST /api/support/inbound for every email received on
 * SUPPORT_INBOUND_DOMAIN. An answer to a ticket goes into that ticket; anything
 * else opens a new one. Does nothing until both environment variables are set.
 */
import { config } from './config.js';
import crypto from 'crypto';
import SupportTicket from '../models/SupportTicket.js';
import { createTicket, addUserMessage } from './tickets.js';
import { emailCaptureOn, inboundDomain, ticketIdFromAddress } from './email.js';

/** Standard (Svix) webhook signature, as used by Resend. */
export const verifySignature = (rawBody, headers, secret, now = Date.now() / 1000) => {
    const id = headers['svix-id'];
    const timestamp = headers['svix-timestamp'];
    const signatures = headers['svix-signature'];
    if (!id || !timestamp || !signatures || Math.abs(now - Number(timestamp)) > 300) return false;
    const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
    const expected = Buffer.from(crypto.createHmac('sha256', key).update(`${id}.${timestamp}.${rawBody}`).digest('base64'));
    return signatures.split(' ').some((part) => {
        const given = Buffer.from(part.split(',')[1] || '');
        return given.length === expected.length && crypto.timingSafeEqual(given, expected);
    });
};

const htmlToText = (html) => (html || '')
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>|<\/(p|div|li)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

/** Drop the quoted copy of earlier messages from an email answer. */
export const stripQuoted = (text) => {
    const lines = text.replace(/\r/g, '').split('\n');
    const cut = lines.findIndex((line, i) =>
        /^-{2,}\s*Original Message/i.test(line) || /^_{10,}$/.test(line)
        || /^On .+wrote:\s*$/.test(line)
        || (/^On /.test(line) && /wrote:\s*$/.test(lines[i + 1] || '')));
    return (cut > 0 ? lines.slice(0, cut) : lines).filter((l) => !l.startsWith('>')).join('\n').trim();
};

const parseFrom = (from) => {
    const match = /^\s*"?([^"<]*?)"?\s*<([^>]+)>/.exec(from || '');
    return match ? { name: match[1].trim(), email: match[2].toLowerCase() } : { name: '', email: String(from || '').trim().toLowerCase() };
};

export const processEmail = async (email) => {
    const headers = Object.fromEntries(Object.entries(email.headers || {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
    const sender = parseFrom(headers.from || email.from);
    const recipients = [...(email.to || []), ...(email.cc || []), ...(email.received_for || [])].map(String);
    const ours = recipients.filter((r) => r.toLowerCase().replace(/>$/, '').endsWith(`@${inboundDomain()}`));

    // Not for this app, our own mail, or a robot (which could loop for ever).
    if (!ours.length || !sender.email.includes('@')) return 'ignored';
    if (/@genaicourse\.io$/.test(sender.email) || sender.email.endsWith(`@${inboundDomain()}`)) return 'ignored';
    if ((headers['auto-submitted'] && headers['auto-submitted'] !== 'no') || /bulk|junk|auto_reply|list/i.test(headers.precedence || '')
        || /mailer-daemon|postmaster|no-?reply/i.test(sender.email)) return 'ignored';

    if (await SupportTicket.exists({ 'messages.emailId': email.id })) return 'duplicate';

    const fullText = (email.text || htmlToText(email.html)).trim();
    const attachments = (email.attachments || []).map((a) => ({ id: a.id, name: a.filename || 'attachment', size: a.size || 0 }));
    const details = { emailId: email.id, emailMessageId: email.message_id, attachments };

    const ticketId = ours.map(ticketIdFromAddress).find(Boolean);
    const ticket = ticketId && await SupportTicket.findById(ticketId);
    if (ticket) {
        const from = sender.email === ticket.email ? ticket.name || sender.email : sender.email;
        await addUserMessage(ticket, { author: from, bodyText: (stripQuoted(fullText) || fullText || '(no text)').slice(0, 20000), ...details });
        return 'appended';
    }
    await createTicket({
        name: sender.name, email: sender.email,
        subject: (email.subject || '(no subject)').slice(0, 200),
        message: (fullText || '(no text)').slice(0, 20000),
        channel: 'email', source: 'email', ...details
    });
    return 'created';
};

export const inboundEmail = async (req, res) => {
    if (!emailCaptureOn()) return res.status(503).json({ message: 'Email capture is not configured.' });
    const rawBody = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
    if (!verifySignature(rawBody, req.headers, config('inboundSecret'))) {
        return res.status(401).json({ message: 'Bad signature.' });
    }
    try {
        const event = JSON.parse(rawBody);
        if (event.type !== 'email.received') return res.json({ result: 'ignored' });
        const id = event.data?.email_id;
        const response = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(id)}`, {
            headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
            signal: AbortSignal.timeout(10000)
        });
        if (!response.ok) throw new Error(`Resend answered ${response.status}`);
        res.json({ result: await processEmail({ ...(await response.json()), id }) });
    } catch (error) {
        console.error('❌ Inbound email failed:', error.message);
        res.status(500).json({ message: 'Could not process the email.' }); // Resend retries
    }
};
