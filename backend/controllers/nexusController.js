import crypto from 'crypto';
import NexusConfig from '../models/NexusConfig.js';
import { SupportAuditLog, SupportWebhook } from '../models/SupportLogs.js';
import { config, sourceOf, saveConfig, loadConfig, unreadableFields } from '../support/config.js';
import { sign, deliverPending } from '../support/webhooks.js';

/** Admin panel → Nexus. Secrets go in, but only their last four characters come back. */
const mask = (value) => (value ? `••••••••${value.slice(-4)}` : '');

const publicUrl = (req) =>
    (process.env.PUBLIC_API_URL || (process.env.NODE_ENV === 'production'
        ? process.env.FRONTEND_URL || 'https://www.genaicourse.io'
        : `${req.protocol}://${req.get('host')}`)).replace(/\/$/, '');

const view = async (req) => {
    const [doc, lastCall, calls, pending] = await Promise.all([
        NexusConfig.findById('nexus').lean(),
        SupportAuditLog.findOne().sort({ at: -1 }).lean(),
        SupportAuditLog.find().sort({ at: -1 }).limit(20).lean(),
        SupportWebhook.find().sort({ createdAt: -1 }).limit(20).lean()
    ]);
    const secret = (field) => ({ set: Boolean(config(field)), preview: mask(config(field)), source: sourceOf(field) });
    const plain = (field) => ({ value: String(config(field)), source: sourceOf(field) });
    return {
        supportApiUrl: `${publicUrl(req)}/api/support/v1`,
        inboundWebhookUrl: `${publicUrl(req)}/api/support/inbound`,
        apiKey: secret('apiKey'),
        previousApiKey: secret('previousApiKey'),
        webhookUrl: plain('webhookUrl'),
        webhookSecret: secret('webhookSecret'),
        signaturePrefix: plain('signaturePrefix'),
        inboundDomain: plain('inboundDomain'),
        inboundSecret: secret('inboundSecret'),
        historyMonths: plain('historyMonths'),
        rateLimit: plain('rateLimit'),
        unreadable: unreadableFields(),
        updatedAt: doc?.updatedAt || null,
        updatedBy: doc?.updatedBy || '',
        lastTest: doc?.lastTest || null,
        lastCallAt: lastCall?.at || null,
        calls: calls.map((c) => ({ at: c.at, method: c.method, path: c.path, status: c.status, agent: c.agent })),
        pending: pending.map((p) => {
            let body = {};
            try { body = JSON.parse(p.body); } catch { /* shown without details */ }
            return { id: String(p._id), event: body.event, createdAt: p.createdAt, attempts: p.attempts, nextAttemptAt: p.nextAttemptAt, lastError: p.lastError || '' };
        })
    };
};

const reply = async (req, res, extra = {}) => res.json({ success: true, data: { ...(await view(req)), ...extra } });

const route = (handler) => async (req, res, next) => {
    try { await handler(req, res); } catch (error) { next(error); }
};

const invalid = (res, message) => res.status(400).json({ success: false, message });

export const getNexus = route(async (req, res) => {
    await loadConfig();
    await reply(req, res);
});

export const updateNexus = route(async (req, res) => {
    const body = req.body || {};
    const changes = {};
    const clear = Array.isArray(body.clear) ? body.clear : [];
    const text = (field) => (typeof body[field] === 'string' ? body[field].trim() : undefined);

    // Secrets: blank means "keep what is there".
    for (const field of ['apiKey', 'webhookSecret', 'inboundSecret']) {
        const value = text(field);
        if (value) {
            const min = field === 'apiKey' ? 32 : 16;
            if (value.length < min || /\s/.test(value)) return invalid(res, `${field === 'apiKey' ? 'API key' : 'Secret'} must be at least ${min} characters with no spaces.`);
            changes[field] = value;
        }
        if (clear.includes(field)) changes[field] = '';
    }
    if (clear.includes('previousApiKey')) changes.previousApiKey = '';

    const url = text('webhookUrl');
    if (url !== undefined) {
        if (url) {
            let parsed;
            try { parsed = new URL(url); } catch { return invalid(res, 'Webhook URL is not a valid web address.'); }
            const allowed = process.env.NODE_ENV === 'production' ? ['https:'] : ['https:', 'http:'];
            if (!allowed.includes(parsed.protocol) || parsed.username) return invalid(res, 'Webhook URL must start with https://');
        }
        changes.webhookUrl = url;
    }
    const prefix = text('signaturePrefix');
    if (prefix !== undefined) {
        if (!['', 'sha256='].includes(prefix)) return invalid(res, 'Signature format is not supported.');
        changes.signaturePrefix = prefix;
    }
    const domain = text('inboundDomain');
    if (domain !== undefined) {
        if (domain && !/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(domain)) return invalid(res, 'Email capture domain should look like reply.genaicourse.io');
        changes.inboundDomain = domain.toLowerCase();
    }
    for (const [field, min, max] of [['historyMonths', 1, 12], ['rateLimit', 30, 5000]]) {
        if (body[field] === undefined) continue;
        if (body[field] === '') { changes[field] = ''; continue; }
        const number = Number(body[field]);
        if (!Number.isInteger(number) || number < min || number > max) return invalid(res, `${field === 'rateLimit' ? 'Requests per minute' : 'Months of history'} must be between ${min} and ${max}.`);
        changes[field] = number;
    }

    // A replaced key keeps working until it is removed, so the Nexus is not cut off.
    if (changes.apiKey !== undefined) {
        changes.previousApiKey = changes.apiKey && config('apiKey') !== changes.apiKey ? config('apiKey') : '';
    }
    await saveConfig(changes, req.user.email);
    await reply(req, res);
});

export const generateNexusKey = route(async (req, res) => {
    await loadConfig();
    const key = crypto.randomBytes(32).toString('hex');
    await saveConfig({ apiKey: key, previousApiKey: config('apiKey') }, req.user.email);
    await reply(req, res, { newApiKey: key }); // shown this once only
});

export const testNexusWebhook = route(async (req, res) => {
    await loadConfig();
    if (!config('webhookUrl') || !config('webhookSecret')) return invalid(res, 'Save the webhook URL and webhook secret first.');
    const body = JSON.stringify({ event: 'ping', app: 'GenAICourse', timestamp: new Date().toISOString(), id: 'test' });
    let ok = false;
    let detail;
    try {
        const response = await fetch(config('webhookUrl'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Signature': sign(body) },
            body,
            redirect: 'manual',
            signal: AbortSignal.timeout(8000)
        });
        ok = response.ok;
        detail = ok ? `The Nexus accepted the test (HTTP ${response.status}).`
            : [401, 403].includes(response.status) ? `The Nexus rejected the signature (HTTP ${response.status}). Check the webhook secret.`
                : response.status === 404 ? 'The address was not found (HTTP 404). Check the webhook URL.'
                    : `The Nexus answered HTTP ${response.status}.`;
    } catch (error) {
        detail = `Could not reach the address: ${error.cause?.code || error.name}.`;
    }
    await NexusConfig.updateOne({ _id: 'nexus' }, { lastTest: { at: new Date(), ok, detail } }, { upsert: true });
    await reply(req, res);
});

export const retryNexusWebhooks = route(async (req, res) => {
    await SupportWebhook.updateMany({}, { nextAttemptAt: new Date() });
    await deliverPending();
    await reply(req, res);
});
