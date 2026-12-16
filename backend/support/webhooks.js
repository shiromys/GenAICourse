import crypto from 'crypto';
import { SupportWebhook } from '../models/SupportLogs.js';

/**
 * Signed webhooks to the Nexus.
 *   X-Signature = hex HMAC-SHA256 of the raw body, keyed with NEXUS_WEBHOOK_SECRET
 *   (set NEXUS_WEBHOOK_SIGNATURE_PREFIX=sha256= if the receiver expects a prefix).
 * Failed deliveries are retried with growing delays for a little over 24 hours.
 */
const DELAYS_SECONDS = [30, 120, 600, 1800, 3600, 7200, 14400, 28800, 28800, 28800];

export const webhooksConfigured = () =>
    Boolean(process.env.NEXUS_WEBHOOK_URL && process.env.NEXUS_WEBHOOK_SECRET);

export const sign = (body, secret = process.env.NEXUS_WEBHOOK_SECRET) =>
    (process.env.NEXUS_WEBHOOK_SIGNATURE_PREFIX || '') +
    crypto.createHmac('sha256', secret).update(body).digest('hex');

let delivering = false;

export const deliverPending = async () => {
    if (delivering || !webhooksConfigured()) return;
    delivering = true;
    try {
        const due = await SupportWebhook.find({ nextAttemptAt: { $lte: new Date() } })
            .sort({ createdAt: 1 }).limit(20);
        for (const item of due) {
            // Claim it first, so a second server instance does not send it too.
            const claimed = await SupportWebhook.findOneAndUpdate(
                { _id: item._id, nextAttemptAt: item.nextAttemptAt },
                { nextAttemptAt: new Date(Date.now() + 60000) }
            );
            if (!claimed) continue;
            try {
                const response = await fetch(process.env.NEXUS_WEBHOOK_URL, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-Signature': sign(item.body) },
                    body: item.body,
                    signal: AbortSignal.timeout(8000)
                });
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                await item.deleteOne();
            } catch (error) {
                const delay = DELAYS_SECONDS[item.attempts];
                console.error(`⚠️ Nexus webhook failed (attempt ${item.attempts + 1}): ${error.message}`);
                if (delay === undefined) await item.deleteOne(); // the Nexus catches up with updated_since
                else await SupportWebhook.updateOne({ _id: item._id }, {
                    $inc: { attempts: 1 },
                    nextAttemptAt: new Date(Date.now() + delay * 1000),
                    lastError: error.message
                });
            }
        }
    } finally {
        delivering = false;
    }
};

/** Queue a webhook. Never throws: a webhook problem must not break the user's action. */
export const emit = async (event, id, extra = {}) => {
    if (!webhooksConfigured()) return;
    try {
        const body = JSON.stringify({
            event, app: 'GenAICourse', timestamp: new Date().toISOString(), id: String(id), ...extra
        });
        await SupportWebhook.create({ body });
        deliverPending().catch((e) => console.error('Webhook delivery error:', e.message));
    } catch (error) {
        console.error('⚠️ Could not queue Nexus webhook:', error.message);
    }
};

export const startWebhookWorker = () => {
    setInterval(() => deliverPending().catch((e) => console.error('Webhook delivery error:', e.message)), 15000).unref();
};
