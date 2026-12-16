import mongoose from 'mongoose';

/**
 * A support ticket: a conversation between a user and support. Created by the
 * contact form, by inbound email, or manually. The same records are served to
 * the Nexus support desk through /api/support/v1.
 *
 * `message` keeps the original first message (older tickets have only that);
 * `messages` holds the conversation. See support/tickets.js → conversation().
 */
const attachmentSchema = new mongoose.Schema(
    { id: String, name: String, size: Number },
    { _id: false }
);

const messageSchema = new mongoose.Schema({
    type: { type: String, enum: ['user', 'reply', 'note'], required: true },
    author: { type: String, default: '' },
    bodyText: { type: String, required: true },
    emailId: { type: String }, // provider id of an inbound email, used to ignore redeliveries
    emailMessageId: { type: String }, // RFC Message-ID, used to keep replies in one thread
    attachments: { type: [attachmentSchema], default: [] },
    createdAt: { type: Date, default: Date.now }
});

const supportTicketSchema = new mongoose.Schema(
    {
        name: { type: String, trim: true, default: '' },
        email: { type: String, required: true, trim: true, lowercase: true, index: true },
        subject: { type: String, required: true, trim: true },
        message: { type: String, required: true, trim: true },
        messages: { type: [messageSchema], default: [] },
        status: { type: String, enum: ['open', 'pending', 'resolved', 'closed'], default: 'open', index: true },
        priority: { type: String, enum: ['low', 'normal', 'high', 'urgent'], default: 'normal' },
        channel: { type: String, enum: ['email', 'in_app', 'form', 'chat'], default: 'form' },
        assignee: { type: String, default: null },
        source: { type: String, enum: ['contact-form', 'manual', 'email'], default: 'contact-form' },
        userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        adminNotes: { type: String, trim: true, default: '' },
        resolvedAt: { type: Date },
        // Set when the user was deleted: the ticket is no longer shown to the Nexus.
        hiddenFromSupport: { type: Boolean, default: false }
    },
    { timestamps: true }
);

supportTicketSchema.index({ updatedAt: -1, _id: -1 });

export default mongoose.model('SupportTicket', supportTicketSchema);
