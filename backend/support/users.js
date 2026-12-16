import crypto from 'crypto';
import mongoose from 'mongoose';
import User from '../models/User.js';
import SupportTicket from '../models/SupportTicket.js';
import { emit } from './webhooks.js';

/** Stable id for someone who wrote in but has no account. */
export const contactId = (email) =>
    'c-' + crypto.createHash('sha256').update(`genaicourse:${email.trim().toLowerCase()}`).digest('hex').slice(0, 24);

export const liveUser = (filter) => User.findOne({ ...filter, isDeleted: { $ne: true } });

/** The account behind a ticket: the linked one, else the one with the same email. */
export const userForTicket = async (ticket) =>
    (ticket.userId && await liveUser({ _id: ticket.userId })) || liveUser({ email: ticket.email });

/**
 * Resolves a support user id to { id, email, user, contactTickets }.
 * `user` is null for a contact with no account. Returns null when unknown.
 */
export const resolvePerson = async (id) => {
    if (mongoose.isValidObjectId(id) && id.length === 24) {
        const user = await liveUser({ _id: id });
        return user ? { id: String(user._id), email: user.email, user } : null;
    }
    if (!/^c-[0-9a-f]{24}$/.test(id)) return null;
    const emails = await SupportTicket.distinct('email', { hiddenFromSupport: { $ne: true } });
    const email = emails.find((e) => contactId(e) === id);
    if (!email) return null;
    // Once they have an account, the caller gets the new record (with previous_ids).
    const user = await liveUser({ email });
    return user ? { id: String(user._id), email, user } : { id, email, user: null };
};

/** All tickets belonging to a person, by account or by email. */
export const ticketFilterFor = (person) => ({
    hiddenFromSupport: { $ne: true },
    $or: [{ email: person.email }, ...(person.user ? [{ userId: person.user._id }] : [])]
});

/** Call after a user is deleted: hides their tickets and tells the Nexus. */
export const forgetUser = async (user) => {
    try {
        await SupportTicket.updateMany(
            { $or: [{ userId: user._id }, { email: user.email }] },
            { hiddenFromSupport: true }
        );
        await emit('user.deleted', user._id, { user_id: String(user._id), previous_ids: [contactId(user.email)] });
    } catch (error) {
        console.error('⚠️ Could not notify support of a deleted user:', error.message);
    }
};
