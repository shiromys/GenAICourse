/**
 * Support API for the Application Nexus (integration spec v5), mounted at /api/support/v1.
 * Only the Nexus calls it, using SUPPORT_API_KEY. It can read support data, reply,
 * change tickets and trigger two harmless account emails. It cannot touch billing or accounts.
 */
import express from 'express';
import crypto from 'crypto';
import mongoose from 'mongoose';
import rateLimit from 'express-rate-limit';
import SupportTicket from '../models/SupportTicket.js';
import { SupportAuditLog, SupportIdempotency } from '../models/SupportLogs.js';
import Settings from '../models/Settings.js';
import { changeTicket, addSupportMessage, SupportError, STATUSES } from '../support/tickets.js';
import { resolvePerson, liveUser, ticketFilterFor, contactId } from '../support/users.js';
import {
    ticketShapes, ticketWithMessages, messageShape, userShape, billingSummary, billingEvents,
    activityFor, sectionsFor, SECTIONS, adminUrl, historyStart
} from '../support/data.js';
import { config } from '../support/config.js';
import { recordActivity } from '../support/activity.js';
import { sendPasswordReset, sendVerification } from '../support/actions.js';

const router = express.Router();
const CAPABILITIES = { billing: true, activity: true, sections: true, actions: true };

const route = (handler) => async (req, res, next) => {
    try {
        await handler(req, res);
    } catch (error) {
        next(error);
    }
};

const sendError = (res, status, code, message) => res.status(status).json({ error: { code, message } });

router.use(rateLimit({
    windowMs: 60 * 1000,
    max: () => Number(config('rateLimit')) || 300,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => sendError(res, 429, 'too_many_requests', 'Too many requests. Please wait a minute.')
}));

const digest = (value) => crypto.createHash('sha256').update(value).digest();

router.use((req, res, next) => {
    // The previous key keeps working during a rotation, until it is removed.
    const keys = [config('apiKey'), config('previousApiKey')].filter((k) => k && k.length >= 16);
    const given = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1];
    if (!given || !keys.some((k) => crypto.timingSafeEqual(digest(k), digest(given)))) {
        return sendError(res, 401, 'bad_key', 'The support API key is missing or wrong.');
    }
    res.set('Cache-Control', 'no-store');
    res.on('finish', () => {
        SupportAuditLog.create({ agent: req.get('X-Nexus-Agent') || '', method: req.method, path: req.path, status: res.statusCode })
            .catch((e) => console.error('⚠️ Support audit log failed:', e.message));
    });
    next();
});

/** A retried POST or PATCH with the same Idempotency-Key is answered, not repeated. */
const once = (handler) => route(async (req, res) => {
    const header = req.get('Idempotency-Key');
    if (!header) {
        const [status, body] = await handler(req);
        return res.status(status).json(body);
    }
    const key = `${req.method} ${req.path} ${header}`.slice(0, 500);
    try {
        await SupportIdempotency.create({ key });
    } catch (error) {
        if (error.code !== 11000) throw error;
        const done = await SupportIdempotency.findOne({ key });
        if (done?.status) return res.status(done.status).json(done.body);
        return sendError(res, 409, 'in_progress', 'This request is still being processed. Please wait.');
    }
    try {
        const [status, body] = await handler(req);
        await SupportIdempotency.updateOne({ key }, { status, body });
        res.status(status).json(body);
    } catch (error) {
        await SupportIdempotency.deleteOne({ key });
        throw error;
    }
});

const pageSize = (req) => Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 100);

const date = (value, name) => {
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) throw new SupportError(400, 'bad_date', `"${name}" must be an ISO 8601 date.`);
    return parsed;
};

/** Cursor paging for lists already held in memory (billing and activity). */
const page = (req, events) => {
    const { since, until, type, cursor } = req.query;
    const from = since ? date(since, 'since') : historyStart();
    const start = new Date(Math.max(from, historyStart()));
    const end = until ? date(until, 'until') : null;
    const matching = events.filter((e) => new Date(e.occurred_at) >= start
        && (!end || new Date(e.occurred_at) <= end) && (!type || e.type === type));
    const offset = Math.max(parseInt(cursor, 10) || 0, 0);
    const size = pageSize(req);
    return { items: matching.slice(offset, offset + size), ...(offset + size < matching.length ? { next_cursor: String(offset + size) } : {}) };
};

const findTicket = async (id) => {
    const ticket = mongoose.isValidObjectId(id)
        && await SupportTicket.findOne({ _id: id, hiddenFromSupport: { $ne: true } });
    if (!ticket) throw new SupportError(404, 'not_found', 'GenAICourse has no ticket under that id.');
    return ticket;
};

const findPerson = async (id) => {
    const person = await resolvePerson(id);
    if (!person) throw new SupportError(404, 'not_found', 'GenAICourse has no record under that id.');
    return person;
};

router.get('/health', (req, res) => res.json({ status: 'ok', capabilities: CAPABILITIES }));

router.get('/status', route(async (req, res) => {
    const settings = await Settings.getGlobal();
    res.json({
        state: settings.maintenanceMode ? 'degraded' : 'operational',
        message: settings.maintenanceMode ? settings.maintenanceMessage || 'Maintenance mode is on.' : '',
        updated_at: new Date().toISOString()
    });
}));

router.get('/manifest', (req, res) => res.json({
    app_name: 'GenAICourse',
    user_label: 'student',
    spec_version: '5',
    capabilities: CAPABILITIES,
    sections: SECTIONS,
    ticket_categories: ['General Inquiry', 'Course Support', 'Certificate Verification', 'Billing & Pricing'],
    admin_url: adminUrl(),
    status_page_url: null
}));

router.get('/tickets', route(async (req, res) => {
    const { status, assignee, updated_since: updatedSince, q, cursor } = req.query;
    const filter = { hiddenFromSupport: { $ne: true } };
    const and = [];
    if (status) {
        if (!STATUSES.includes(status)) throw new SupportError(400, 'bad_status', `Status must be one of: ${STATUSES.join(', ')}.`);
        filter.status = status;
    }
    if (assignee) filter.assignee = String(assignee);
    if (updatedSince) and.push({ updatedAt: { $gte: date(updatedSince, 'updated_since') } });
    if (q) {
        const pattern = new RegExp(String(q).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        and.push({ $or: [{ subject: pattern }, { email: pattern }, { name: pattern }, { message: pattern }] });
    }
    if (cursor) {
        const [time, id] = Buffer.from(String(cursor), 'base64url').toString().split('|');
        if (!mongoose.isValidObjectId(id)) throw new SupportError(400, 'bad_cursor', 'The cursor is not valid.');
        const at = date(time, 'cursor');
        and.push({ $or: [{ updatedAt: { $lt: at } }, { updatedAt: at, _id: { $lt: id } }] });
    }
    if (and.length) filter.$and = and;

    const size = pageSize(req);
    const found = await SupportTicket.find(filter).sort({ updatedAt: -1, _id: -1 }).limit(size + 1);
    const items = found.slice(0, size);
    const last = items[items.length - 1];
    res.json({
        items: await ticketShapes(items),
        ...(found.length > size ? { next_cursor: Buffer.from(`${last.updatedAt.toISOString()}|${last._id}`).toString('base64url') } : {})
    });
}));

router.get('/tickets/:id', route(async (req, res) => {
    res.json(await ticketWithMessages(await findTicket(req.params.id)));
}));

router.patch('/tickets/:id', once(async (req) => {
    const ticket = await findTicket(req.params.id);
    const { status, priority, assignee } = req.body || {};
    await changeTicket(ticket, { status, priority, assignee });
    return [200, await ticketWithMessages(ticket)];
}));

router.post('/tickets/:id/messages', once(async (req) => {
    const ticket = await findTicket(req.params.id);
    const input = req.body || {};
    const header = req.get('Idempotency-Key');
    const message = await addSupportMessage(ticket, {
        type: input.type || 'reply',
        body: input.body_text ?? input.body ?? input.text ?? input.message,
        author: input.author || input.author_name || req.get('X-Nexus-Agent'),
        idempotencyKey: header ? `support-${ticket._id}-${header}`.slice(0, 256) : undefined
    });
    return [201, messageShape(ticket, message)];
}));

router.get('/users', route(async (req, res) => {
    const email = String(req.query.email || '').trim().toLowerCase();
    if (!email) throw new SupportError(400, 'missing_email', 'Give an email address to search for.');
    const user = await liveUser({ email });
    const hasTicket = !user && await SupportTicket.exists({ email, hiddenFromSupport: { $ne: true } });
    if (!user && !hasTicket) throw new SupportError(404, 'not_found', 'GenAICourse has no record for that email address.');
    const found = await userShape({ id: user ? String(user._id) : contactId(email), email, user });
    res.json({ ...found, items: [found] });
}));

router.get('/users/:id', route(async (req, res) => {
    res.json(await userShape(await findPerson(req.params.id)));
}));

router.get('/users/:id/tickets', route(async (req, res) => {
    const person = await findPerson(req.params.id);
    const tickets = await SupportTicket.find(ticketFilterFor(person)).sort({ updatedAt: -1 }).limit(100);
    res.json({ items: await ticketShapes(tickets) });
}));

router.get('/users/:id/activity', route(async (req, res) => {
    res.json(page(req, await activityFor(await findPerson(req.params.id))));
}));

router.get('/users/:id/billing', route(async (req, res) => {
    res.json(await billingSummary(await findPerson(req.params.id)));
}));

router.get('/users/:id/billing/events', route(async (req, res) => {
    res.json(page(req, await billingEvents(await findPerson(req.params.id))));
}));

router.get('/users/:id/sections', route(async (req, res) => {
    res.json({ sections: await sectionsFor(await findPerson(req.params.id)) });
}));

router.post('/users/:id/actions', once(async (req) => {
    const { user } = await findPerson(req.params.id);
    const action = req.body?.action || req.body?.type;
    if (!['resend_verification', 'send_password_reset'].includes(action)) {
        throw new SupportError(400, 'bad_action', 'Action must be resend_verification or send_password_reset.');
    }
    if (!user) throw new SupportError(400, 'no_account', 'This person has no account, so there is nothing to send.');
    const message = action === 'send_password_reset' ? await sendPasswordReset(user) : await sendVerification(user);
    await recordActivity(user._id, 'other', `Support sent a ${action === 'send_password_reset' ? 'password reset' : 'verification'} email`, { area: 'Support', outcome: 'success' });
    return [200, { status: 'ok', action, message }];
}));

router.use((req, res) => sendError(res, 404, 'not_found', 'There is no such support endpoint.'));

router.use((error, req, res, next) => {
    if (error instanceof SupportError) return sendError(res, error.status, error.code, error.message);
    console.error('❌ Support API error:', error);
    sendError(res, 500, 'server_error', 'GenAICourse could not complete this request.');
});

export default router;
