import crypto from 'crypto';
import NexusConfig from '../models/NexusConfig.js';

/**
 * Effective Nexus settings: what was saved in the admin panel, else the environment variable.
 * Secrets are encrypted with AES-256-GCM before they reach the database.
 */
const SECRET_FIELDS = ['apiKey', 'previousApiKey', 'webhookSecret', 'inboundSecret'];
const ENV = {
    apiKey: 'SUPPORT_API_KEY',
    previousApiKey: 'SUPPORT_API_KEY_PREVIOUS',
    webhookUrl: 'NEXUS_WEBHOOK_URL',
    webhookSecret: 'NEXUS_WEBHOOK_SECRET',
    signaturePrefix: 'NEXUS_WEBHOOK_SIGNATURE_PREFIX',
    inboundDomain: 'SUPPORT_INBOUND_DOMAIN',
    inboundSecret: 'RESEND_INBOUND_WEBHOOK_SECRET',
    historyMonths: 'SUPPORT_HISTORY_MONTHS',
    rateLimit: 'SUPPORT_RATE_LIMIT'
};

const cipherKey = () => crypto.createHash('sha256')
    .update(`nexus-config:${process.env.SETTINGS_ENCRYPTION_KEY || process.env.JWT_SECRET}`).digest();

export const encrypt = (text) => {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', cipherKey(), iv);
    const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
    return [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64')).join('.');
};

const decrypt = (value) => {
    const [iv, tag, data] = value.split('.').map((part) => Buffer.from(part, 'base64'));
    const decipher = crypto.createDecipheriv('aes-256-gcm', cipherKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
};

let saved = {};
let unreadable = [];

export const loadConfig = async () => {
    const doc = await NexusConfig.findById('nexus').lean();
    const next = {};
    const failed = [];
    for (const field of Object.keys(ENV)) {
        const value = doc?.[field];
        if (value === undefined || value === null || value === '') continue;
        try {
            next[field] = SECRET_FIELDS.includes(field) ? decrypt(value) : value;
        } catch {
            failed.push(field); // the encryption secret changed: enter the value again
        }
    }
    saved = next;
    unreadable = failed;
};

export const config = (field) => saved[field] ?? (process.env[ENV[field]] || '');

/** 'panel', 'server' (environment variable) or '' when not set. */
export const sourceOf = (field) => (saved[field] !== undefined ? 'panel' : process.env[ENV[field]] ? 'server' : '');

export const unreadableFields = () => unreadable;

/** Save changes. An empty string removes the saved value. */
export const saveConfig = async (changes, by) => {
    const set = { updatedBy: by };
    const unset = {};
    for (const [field, value] of Object.entries(changes)) {
        if (value === '') unset[field] = 1;
        else set[field] = SECRET_FIELDS.includes(field) ? encrypt(String(value)) : value;
    }
    await NexusConfig.updateOne({ _id: 'nexus' },
        { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) }, { upsert: true });
    await loadConfig();
};

/** Load now-and-then so every server instance picks up changes. */
export const startConfigRefresh = () => {
    const refresh = () => loadConfig().catch((e) => console.error('⚠️ Could not load Nexus settings:', e.message));
    refresh();
    setInterval(refresh, 30000).unref();
};
