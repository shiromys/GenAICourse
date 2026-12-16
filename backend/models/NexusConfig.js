import mongoose from 'mongoose';

/** Nexus connection settings saved from the admin panel. Secrets are stored encrypted. */
export default mongoose.model('NexusConfig', new mongoose.Schema({
    _id: { type: String, default: 'nexus' },
    apiKey: String,
    previousApiKey: String,
    webhookUrl: String,
    webhookSecret: String,
    signaturePrefix: String,
    inboundDomain: String,
    inboundSecret: String,
    historyMonths: Number,
    rateLimit: Number,
    updatedBy: String,
    lastTest: { at: Date, ok: Boolean, detail: String }
}, { timestamps: true }));
