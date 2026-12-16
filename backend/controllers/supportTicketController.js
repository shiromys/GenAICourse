import SupportTicket from '../models/SupportTicket.js';
import { STATUSES, changeTicket, addSupportMessage, conversation, SupportError } from '../support/tickets.js';

const forAdmin = (ticket) => ({ ...ticket.toObject(), conversation: conversation(ticket) });

const fail = (error, res, next) => error instanceof SupportError
    ? res.status(error.status).json({ success: false, message: error.message })
    : next(error);

/**
 * @desc    List support tickets, newest first. Optional ?status= filter.
 * @route   GET /api/admin/support-tickets
 * @access  Private/Admin
 */
export const getSupportTickets = async (req, res, next) => {
    try {
        const { status } = req.query;
        const filter = STATUSES.includes(status) ? { status } : {};

        const tickets = await SupportTicket.find(filter).sort({ createdAt: -1 });
        const openCount = await SupportTicket.countDocuments({ status: 'open' });

        res.status(200).json({
            success: true,
            data: tickets.map(forAdmin),
            meta: { total: tickets.length, open: openCount }
        });
    } catch (error) {
        next(error);
    }
};

/**
 * @desc    Update a ticket's status, priority and/or internal note.
 * @route   PUT /api/admin/support-tickets/:id
 * @access  Private/Admin
 */
export const updateSupportTicket = async (req, res, next) => {
    try {
        const { status, priority, adminNotes } = req.body;
        const ticket = await SupportTicket.findById(req.params.id);
        if (!ticket) {
            return res.status(404).json({ success: false, message: 'Support ticket not found.' });
        }

        if (typeof adminNotes === 'string') ticket.adminNotes = adminNotes;
        await changeTicket(ticket, { status, priority });
        if (ticket.isModified()) await ticket.save();

        res.status(200).json({ success: true, data: forAdmin(ticket) });
    } catch (error) {
        fail(error, res, next);
    }
};

/**
 * @desc    Reply to the user, or add an internal note
 * @route   POST /api/admin/support-tickets/:id/messages
 * @access  Private/Admin
 */
export const addTicketMessage = async (req, res, next) => {
    try {
        const ticket = await SupportTicket.findById(req.params.id);
        if (!ticket) {
            return res.status(404).json({ success: false, message: 'Support ticket not found.' });
        }
        await addSupportMessage(ticket, { type: req.body.type, body: req.body.body, author: req.user.name });
        res.status(201).json({ success: true, data: forAdmin(ticket) });
    } catch (error) {
        fail(error, res, next);
    }
};
