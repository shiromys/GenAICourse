import SupportTicket from '../models/SupportTicket.js';
import { emit } from './webhooks.js';
import { recordActivity } from './activity.js';
import { sendTicketReply } from './email.js';
import { userForTicket, contactId } from './users.js';

export const STATUSES = ['open', 'pending', 'resolved', 'closed'];
export const PRIORITIES = ['low', 'normal', 'high', 'urgent'];

export class SupportError extends Error {
    constructor(status, code, message) {
        super(message);
        this.status = status;
        this.code = code;
    }
}

/** Full conversation, including tickets created before conversations existed. */
export const conversation = (ticket) => {
    const messages = [...ticket.messages];
    const hasOriginal = messages.some((m) => m.type === 'user' && m.bodyText === ticket.message);
    if (!hasOriginal) {
        messages.unshift({ _id: `${ticket._id}-first`, type: 'user', author: ticket.name || ticket.email, bodyText: ticket.message, createdAt: ticket.createdAt, attachments: [] });
    }
    if (ticket.adminNotes) {
        messages.push({ _id: `${ticket._id}-note`, type: 'note', author: 'GenAICourse admin', bodyText: ticket.adminNotes, createdAt: ticket.updatedAt, attachments: [] });
    }
    return messages.sort((a, b) => a.createdAt - b.createdAt);
};

export const createTicket = async ({ name, email, subject, message, channel = 'form', source = 'contact-form', emailId, emailMessageId, attachments }) => {
    const address = email.trim().toLowerCase();
    const ticket = new SupportTicket({
        name, email: address, subject, message, channel, source,
        messages: [{ type: 'user', author: name || address, bodyText: message, emailId, emailMessageId, attachments }]
    });
    const user = await userForTicket(ticket);
    if (user) ticket.userId = user._id;
    await ticket.save();
    await recordActivity(user?._id || contactId(address), 'ticket', `Contacted support: ${subject}`, { area: 'Support' });
    await emit('ticket.created', ticket._id, { ticket_id: String(ticket._id) });
    return ticket;
};

/** Change status, priority or assignee. */
export const changeTicket = async (ticket, { status, priority, assignee }) => {
    if (status !== undefined) {
        if (!STATUSES.includes(status)) throw new SupportError(400, 'bad_status', `Status must be one of: ${STATUSES.join(', ')}.`);
        if (status !== ticket.status) {
            ticket.resolvedAt = ['resolved', 'closed'].includes(status) ? new Date() : undefined;
            ticket.status = status;
        }
    }
    if (priority !== undefined) {
        if (!PRIORITIES.includes(priority)) throw new SupportError(400, 'bad_priority', `Priority must be one of: ${PRIORITIES.join(', ')}.`);
        ticket.priority = priority;
    }
    if (assignee !== undefined) ticket.assignee = assignee ? String(assignee).slice(0, 100) : null;
    if (!ticket.isModified()) return ticket;
    await ticket.save();
    await emit('ticket.updated', ticket._id, { ticket_id: String(ticket._id) });
    return ticket;
};

const addMessage = async (ticket, message) => {
    ticket.messages.push(message);
    await ticket.save();
    const saved = ticket.messages[ticket.messages.length - 1];
    await emit('message.created', saved._id, { ticket_id: String(ticket._id) });
    return saved;
};

/** A reply (emailed to the user) or an internal note (never shown to the user). */
export const addSupportMessage = async (ticket, { type, body, author, idempotencyKey }) => {
    if (!['reply', 'note'].includes(type)) throw new SupportError(400, 'bad_type', 'Type must be reply or note.');
    const bodyText = typeof body === 'string' ? body.trim() : '';
    if (!bodyText) throw new SupportError(400, 'empty_message', 'The message is empty.');
    if (bodyText.length > 20000) throw new SupportError(400, 'message_too_long', 'The message is longer than 20,000 characters.');
    if (type === 'reply') {
        try {
            await sendTicketReply(ticket, bodyText, idempotencyKey);
        } catch (error) {
            console.error('❌ Support reply email failed:', error.message);
            throw new SupportError(502, 'email_failed', 'The reply email could not be sent, so nothing was saved. Please try again.');
        }
    }
    return addMessage(ticket, { type, author: author || 'Support', bodyText });
};

/** An answer from the user (by email): reopens a ticket that was waiting or finished. */
export const addUserMessage = async (ticket, { author, bodyText, emailId, emailMessageId, attachments }) => {
    const reopened = ticket.status !== 'open';
    if (reopened) {
        ticket.status = 'open';
        ticket.resolvedAt = undefined;
    }
    const saved = await addMessage(ticket, { type: 'user', author, bodyText, emailId, emailMessageId, attachments });
    if (reopened) await emit('ticket.updated', ticket._id, { ticket_id: String(ticket._id) });
    return saved;
};
