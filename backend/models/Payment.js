import mongoose from 'mongoose';

/**
 * Payment Model
 * Tracks all Stripe payment transactions for audit, deduplication, and reconciliation.
 * Updated to support robust Email-based lookup and optional courseId for bundles.
 */
const paymentSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        index: true
    },
    email: {
        type: String,
        required: true,
        lowercase: true,
        trim: true,
        index: true
    },
    courseId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Course',
        default: null // RECTIFIED: Explicitly allow null for All-Access Bundles
    },
    purchaseType: {
        type: String,
        enum: ['single', 'all'],
        required: true
    },
    // Stripe identifiers — used for deduplication
    stripeSessionId: {
        type: String,
        unique: true,
        sparse: true
    },
    stripePaymentIntentId: {
        type: String,
        unique: true,
        sparse: true
    },
    amountPaid: {
        type: Number, // in cents (e.g., 13000 = $130)
        required: true
    },
    currency: {
        type: String,
        default: 'usd'
    },
    status: {
        type: String,
        // 'disputed' = a chargeback was opened and funds are provisionally frozen;
        // it resolves to either 'completed' (dispute won) or 'refunded' (dispute lost).
        enum: ['pending', 'completed', 'failed', 'refunded', 'disputed'],
        default: 'completed'
    },
    emailSent: {
        type: Boolean,
        default: false
    },
    receiptSentAt: {
        type: Date
    },
    enrollmentUpdated: {
        type: Boolean,
        default: false
    }
}, {
    timestamps: true
});

paymentSchema.pre('save', function (next) {
    if (this.isModified('emailSent') && this.emailSent && !this.receiptSentAt) this.receiptSentAt = new Date();
    next();
});

const Payment = mongoose.model('Payment', paymentSchema);
export default Payment;