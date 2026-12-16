import { config } from './config.js';
import User from '../models/User.js';
import Course from '../models/Course.js';
import Payment from '../models/Payment.js';
import UserProgress from '../models/UserProgress.js';
import UserQuizAttempt from '../models/UserQuizAttempt.js';
import Certificate from '../models/Certificate.js';
import ActivityEvent from '../models/ActivityEvent.js';
import SupportTicket from '../models/SupportTicket.js';
import { contactId } from './users.js';
import { conversation } from './tickets.js';
import { signedFileUrl } from './files.js';

/** Shapes database records into the Nexus spec (v5, section 5). */

export const adminUrl = () => `${(process.env.FRONTEND_URL || 'https://www.genaicourse.io').replace(/\/$/, '')}/admin`;

const iso = (date) => (date ? new Date(date).toISOString().replace(/\.\d{3}Z$/, 'Z') : null);
const money = (cents) => ((cents || 0) / 100).toFixed(2);
export const historyStart = () => {
    const date = new Date();
    date.setMonth(date.getMonth() - (Number(config('historyMonths')) || 6));
    return date;
};

const realName = (name) => (name && name !== 'Guest' ? name : '');

export const messageShape = (ticket, m) => ({
    id: String(m._id),
    ticket_id: String(ticket._id),
    type: m.type,
    author: m.author || 'Support',
    body_text: m.bodyText,
    body_html: null,
    attachments: (m.attachments || []).map((a) => ({ name: a.name, size: a.size, url: signedFileUrl(ticket._id, m._id, a.id) })),
    created_at: iso(m.createdAt)
});

/** Shape a list of tickets, looking their people up in one query. */
export const ticketShapes = async (tickets) => {
    const users = await User.find({
        isDeleted: { $ne: true },
        $or: [{ _id: { $in: tickets.map((t) => t.userId).filter(Boolean) } }, { email: { $in: tickets.map((t) => t.email) } }]
    }).select('name email');
    const byId = new Map(users.map((u) => [String(u._id), u]));
    const byEmail = new Map(users.map((u) => [u.email, u]));

    return tickets.map((ticket) => {
        const user = byId.get(String(ticket.userId)) || byEmail.get(ticket.email);
        const visible = conversation(ticket).filter((m) => m.type !== 'note');
        const last = visible[visible.length - 1];
        return {
            id: String(ticket._id),
            subject: ticket.subject,
            status: ticket.status,
            priority: ticket.priority || 'normal',
            channel: ticket.channel || 'form',
            user_id: user ? String(user._id) : contactId(ticket.email),
            user_email: ticket.email,
            user_name: realName(user?.name) || ticket.name || '',
            assignee: ticket.assignee || null,
            created_at: iso(ticket.createdAt),
            updated_at: new Date(ticket.updatedAt).toISOString(), // milliseconds kept: the Nexus compares this
            last_message_preview: (last?.bodyText || '').slice(0, 200)
        };
    });
};

export const ticketWithMessages = async (ticket) => ({
    ...(await ticketShapes([ticket]))[0],
    messages: conversation(ticket).map((m) => messageShape(ticket, m))
});

const planName = (user) => user.hasAllCoursesAccess ? 'All-Access Bundle'
    : user.enrolledCourses?.length ? 'Individual courses' : 'Free';

export const userShape = async (person) => {
    const { user, id, email } = person;
    const tickets = await SupportTicket.find({ email, hiddenFromSupport: { $ne: true } }).sort({ createdAt: 1 });

    if (!user) {
        return {
            id, name: tickets.find((t) => t.name)?.name || '', email,
            plan: 'None', account_status: 'active', account_type: 'guest', previous_ids: [],
            created_at: iso(tickets[0]?.createdAt), last_active_at: iso(tickets[tickets.length - 1]?.updatedAt),
            email_verified: false, admin_url: adminUrl()
        };
    }

    const lastProgress = await UserProgress.findOne({ userId: user._id }).sort({ lastAccessedAt: -1 }).select('lastAccessedAt');
    const lastActive = Math.max(user.lastLoginAt || 0, lastProgress?.lastAccessedAt || 0);
    return {
        id, email,
        name: realName(user.name),
        plan: planName(user),
        account_status: user.isActive === false ? 'suspended' : 'active',
        account_type: user.isGuest ? 'guest' : 'registered',
        previous_ids: tickets.length ? [contactId(email)] : [],
        created_at: iso(user.createdAt),
        last_active_at: iso(lastActive || user.createdAt),
        email_verified: Boolean(user.emailVerifiedAt),
        admin_url: adminUrl()
    };
};

const paymentsFor = (person) => person.user
    ? Payment.find({ userId: person.user._id }).populate('courseId', 'title').sort({ createdAt: -1 })
    : Promise.resolve([]);

const itemName = (p) => p.purchaseType === 'all' ? 'All-Access Bundle' : p.courseId?.title || 'Course';

export const billingSummary = async (person) => {
    const payments = (await paymentsFor(person)).filter((p) => p.status !== 'pending');
    const paid = payments.filter((p) => p.status === 'completed');
    const total = paid.reduce((sum, p) => sum + p.amountPaid, 0);
    const lastPaid = paid.find((p) => p.amountPaid > 0);
    return {
        user_id: person.id,
        plan: person.user ? planName(person.user) : 'None',
        plan_status: paid.length || person.user?.hasAllCoursesAccess ? 'active' : payments.length ? 'cancelled' : 'none',
        billing_period: payments.length ? 'one_time' : 'none',
        next_renewal_at: null,
        current_period_end: null,
        amount_due: '0.00',
        currency: (payments[0]?.currency || 'usd').toUpperCase(),
        payment_method_type: total > 0 ? 'other' : 'none', // the method itself is held by Stripe only
        items: payments.map((p) => ({
            name: itemName(p),
            type: p.purchaseType === 'all' ? 'plan' : 'course',
            status: p.status === 'completed' ? 'active' : p.status === 'refunded' ? 'refunded' : p.status === 'disputed' ? 'past_due' : 'pending',
            price: money(p.amountPaid),
            currency: (p.currency || 'usd').toUpperCase(),
            period: 'one_time',
            purchased_at: iso(p.createdAt),
            expires_at: null
        })),
        last_payment_at: iso(lastPaid?.createdAt),
        total_paid: money(total),
        billing_admin_url: adminUrl()
    };
};

const maskEmail = (email) => email.replace(/^(.).*(@.*)$/, '$1***$2');

export const billingEvents = async (person) => {
    const events = [];
    for (const p of await paymentsFor(person)) {
        if (p.status === 'pending') continue;
        const base = {
            amount: money(p.amountPaid),
            currency: (p.currency || 'usd').toUpperCase(),
            invoice_number: null,
            failure_reason: null,
            item_name: itemName(p),
            item_type: p.purchaseType === 'all' ? 'plan' : 'course',
            payment_method_type: null,
            document_number: null,
            invoice_sent_at: null
        };
        const receipt = {
            receipt_status: p.amountPaid === 0 ? 'not_applicable' : p.emailSent ? 'sent' : 'not_sent',
            receipt_sent_at: iso(p.receiptSentAt),
            sent_to: p.emailSent ? maskEmail(p.email) : null
        };
        const noReceipt = { receipt_status: 'not_applicable', receipt_sent_at: null, sent_to: null };

        if (p.status === 'failed') {
            events.push({ ...base, ...noReceipt, id: `${p._id}-failed`, type: 'payment_failed', occurred_at: iso(p.createdAt), status: 'failed', failure_reason: 'other', description: `${itemName(p)}, payment failed` });
            continue;
        }
        events.push({ ...base, ...receipt, id: String(p._id), type: 'payment_succeeded', occurred_at: iso(p.createdAt), status: 'paid', description: `${itemName(p)}, one-time purchase` });
        if (p.status === 'refunded' || p.status === 'disputed') {
            events.push({ ...base, ...noReceipt, id: `${p._id}-${p.status}`, type: 'refunded', occurred_at: iso(p.updatedAt), status: 'refunded', description: p.status === 'disputed' ? `Chargeback opened on ${itemName(p)}; funds on hold` : `Refund for ${itemName(p)}` });
        }
    }
    return events.sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
};

/** Activity events for one person, including the contact id they used before registering. */
export const activityFor = async (person) => {
    const ids = [...new Set([person.id, contactId(person.email)])];
    const rows = await ActivityEvent.find({ userId: { $in: ids }, occurredAt: { $gte: historyStart() } }).sort({ occurredAt: -1 }).limit(1000);
    const events = rows.map((e) => ({
        id: String(e._id), type: e.type, occurred_at: iso(e.occurredAt), summary: e.summary,
        area: e.area, outcome: e.outcome, device: e.device, country: null
    }));
    // Accounts created before activity tracking still show when they signed up and last signed in.
    const user = person.user;
    if (user) {
        const since = historyStart();
        const add = (type, at, summary) => {
            if (at && at >= since && !events.some((e) => e.type === type)) {
                events.push({ id: `${user._id}-${type}`, type, occurred_at: iso(at), summary, area: 'Account', outcome: 'success', device: null, country: null });
            }
        };
        add('signup', user.createdAt, 'Signed up');
        add('sign_in', user.lastLoginAt, 'Signed in');
    }
    return events.sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
};

export const SECTIONS = [
    { id: 'access', title: 'Access and enrollments', layout: 'table' },
    { id: 'progress', title: 'Progress', layout: 'table' },
    { id: 'quizzes', title: 'Quiz results', layout: 'table' },
    { id: 'certificates', title: 'Certificates', layout: 'table' }
];

const columns = (...pairs) => pairs.map(([key, label]) => ({ key, label }));
const day = (date) => iso(date) || '';

export const sectionsFor = async (person) => {
    const user = person.user;
    const [progress, attempts, certificates] = user ? await Promise.all([
        UserProgress.find({ userId: user._id }),
        UserQuizAttempt.find({ userId: user._id }).populate('quizId', 'title').sort({ createdAt: -1 }).limit(50),
        Certificate.find({ userId: user._id }).sort({ completionDate: -1 }).limit(50)
    ]) : [[], [], []];
    const courseIds = [...(user?.enrolledCourses || []).map((e) => e.courseId), ...progress.map((p) => p.courseId)];
    const courses = await Course.find({ _id: { $in: courseIds } }).select('title');
    const title = (id) => courses.find((c) => String(c._id) === String(id))?.title || 'Deleted course';

    const access = [
        ...(user?.hasAllCoursesAccess ? [{ course: 'All courses (bundle)', enrolled: '', status: 'ok' }] : []),
        ...(user?.enrolledCourses || []).map((e) => ({ course: title(e.courseId), enrolled: day(e.enrolledAt), status: 'ok' }))
    ];
    const rows = {
        access: { columns: columns(['course', 'Course'], ['enrolled', 'Enrolled']), rows: access },
        progress: {
            columns: columns(['course', 'Course'], ['progress', 'Progress'], ['last_opened', 'Last opened'], ['completed', 'Completed']),
            rows: progress.map((p) => ({ course: title(p.courseId), progress: `${p.progressPercentage}%`, last_opened: day(p.lastAccessedAt), completed: day(p.completedAt), status: p.completedAt ? 'ok' : 'info' }))
        },
        quizzes: {
            columns: columns(['quiz', 'Assessment'], ['attempt', 'Attempt'], ['score', 'Score'], ['result', 'Result'], ['date', 'Date']),
            rows: attempts.map((a) => ({ quiz: a.quizId?.title || 'Course assessment', attempt: String(a.attemptNumber), score: `${a.score}%`, result: a.passed ? 'Passed' : 'Failed', date: day(a.createdAt), status: a.passed ? 'ok' : 'warning' }))
        },
        certificates: {
            columns: columns(['course', 'Course'], ['certificate', 'Certificate ID'], ['issued', 'Issued'], ['state', 'State']),
            rows: certificates.map((c) => ({ course: c.courseTitle, certificate: c.certificateId, issued: day(c.completionDate), state: c.isRevoked ? 'Revoked' : 'Valid', status: c.isRevoked ? 'error' : 'ok' }))
        }
    };
    return SECTIONS.map((s) => ({ ...s, admin_url: adminUrl(), ...rows[s.id], rows: rows[s.id].rows.slice(0, 50) }));
};
