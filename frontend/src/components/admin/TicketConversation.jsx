import React, { useState } from 'react';
import { format } from 'date-fns';
import { toast } from 'react-toastify';
import adminService from '../../services/adminService.js';

const STATUSES = ['open', 'pending', 'resolved', 'closed'];
const PRIORITIES = ['low', 'normal', 'high', 'urgent'];
const LABELS = { user: 'User', reply: 'Reply', note: 'Internal note' };
const selectClass = 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 capitalize';

/** Status, priority, conversation and reply box for one support ticket. */
const TicketConversation = ({ ticket, onChange }) => {
    const [text, setText] = useState('');
    const [type, setType] = useState('reply');
    const [busy, setBusy] = useState(false);

    const update = async (changes) => {
        try {
            const res = await adminService.updateSupportTicket(ticket._id, changes);
            onChange(res.data);
            toast.success('Ticket updated');
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to update ticket');
        }
    };

    const send = async () => {
        setBusy(true);
        try {
            const res = await adminService.addTicketMessage(ticket._id, { type, body: text });
            onChange(res.data);
            setText('');
            toast.success(type === 'reply' ? 'Reply sent' : 'Note added');
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to save message');
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
                <select aria-label="Status" className={selectClass} value={ticket.status} onChange={(e) => update({ status: e.target.value })}>
                    {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                <select aria-label="Priority" className={selectClass} value={ticket.priority || 'normal'} onChange={(e) => update({ priority: e.target.value })}>
                    {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
            </div>

            <div className="space-y-2 max-h-[360px] overflow-y-auto">
                {(ticket.conversation || []).map((m) => (
                    <div key={m._id} className={`rounded-xl p-4 ${m.type === 'note' ? 'bg-amber-50 dark:bg-amber-500/10' : m.type === 'reply' ? 'bg-blue-50 dark:bg-blue-500/10' : 'bg-slate-50 dark:bg-white/5'}`}>
                        <p className="text-[10.5px] font-black text-slate-400 uppercase tracking-wide mb-1">
                            {LABELS[m.type]} · {m.author} · {format(new Date(m.createdAt), 'MMM d, h:mm a')}
                        </p>
                        <p className="text-[13px] font-semibold text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">{m.bodyText}</p>
                    </div>
                ))}
            </div>

            <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={4}
                placeholder={type === 'reply' ? 'Write a reply. It is emailed to the user.' : 'Write an internal note. The user never sees it.'}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 text-[13px] text-slate-700 dark:text-slate-200"
            />
            <div className="flex gap-2 justify-end">
                <select aria-label="Message type" className={selectClass} value={type} onChange={(e) => setType(e.target.value)}>
                    <option value="reply">Reply to user</option>
                    <option value="note">Internal note</option>
                </select>
                <button onClick={send} disabled={busy || !text.trim()} className="btn bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-4 py-2 rounded-xl font-bold text-xs">
                    {busy ? 'Saving…' : type === 'reply' ? 'Send reply' : 'Add note'}
                </button>
            </div>
        </div>
    );
};

export default TicketConversation;
