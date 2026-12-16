import mongoose from 'mongoose';

/** Key account events shown to support (sign-ups, sign-ins and so on). Kept for one year. */
const activityEventSchema = new mongoose.Schema({
    userId: { type: String, required: true },
    type: {
        type: String,
        enum: ['signup', 'sign_in', 'sign_out', 'sign_in_failed', 'action', 'error', 'plan_change', 'payment', 'ticket', 'other'],
        required: true
    },
    summary: { type: String, required: true, maxlength: 200 },
    area: { type: String, default: null },
    outcome: { type: String, enum: ['success', 'failed', null], default: null },
    device: { type: String, default: null },
    occurredAt: { type: Date, default: Date.now }
});

activityEventSchema.index({ userId: 1, occurredAt: -1 });
activityEventSchema.index({ occurredAt: 1 }, { expireAfterSeconds: 365 * 24 * 60 * 60 });

export default mongoose.model('ActivityEvent', activityEventSchema);
