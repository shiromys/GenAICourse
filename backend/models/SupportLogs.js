import mongoose from 'mongoose';

const DAY = 24 * 60 * 60;

/** Every call made with the Nexus key, with the support person who made it. */
export const SupportAuditLog = mongoose.model('SupportAuditLog', new mongoose.Schema({
    agent: String,
    method: String,
    path: String,
    status: Number,
    at: { type: Date, default: Date.now, expires: 365 * DAY }
}));

/** Remembers POST/PATCH results so a retried request is never carried out twice. */
export const SupportIdempotency = mongoose.model('SupportIdempotency', new mongoose.Schema({
    key: { type: String, required: true, unique: true },
    status: Number,
    body: mongoose.Schema.Types.Mixed,
    at: { type: Date, default: Date.now, expires: 7 * DAY }
}));

/** Outbox of webhooks waiting to reach the Nexus. */
const webhookSchema = new mongoose.Schema({
    body: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    nextAttemptAt: { type: Date, default: Date.now, index: true },
    lastError: String,
    createdAt: { type: Date, default: Date.now, expires: 14 * DAY }
});
export const SupportWebhook = mongoose.model('SupportWebhook', webhookSchema);
