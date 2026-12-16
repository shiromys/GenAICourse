import React, { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { toast } from 'react-toastify';
import { FaPlug, FaCopy } from 'react-icons/fa';
import adminService from '../../services/adminService.js';

const card = 'bg-white dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-2xl p-5 space-y-4';
const input = 'w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white px-3 py-2 text-sm font-semibold';
const primary = 'px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-black disabled:opacity-50';
const secondary = 'px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs font-black disabled:opacity-50';
const muted = 'text-xs font-semibold text-slate-500 dark:text-slate-400';
const heading = 'text-sm font-black text-slate-900 dark:text-white';

const when = (value) => (value ? format(new Date(value), 'dd MMM yyyy, HH:mm') : 'Never');

const copy = async (value) => {
    try {
        await navigator.clipboard.writeText(value);
        toast.success('Copied');
    } catch {
        toast.error('Could not copy. Select the text and copy it yourself.');
    }
};

const emptyForm = (data) => ({
    webhookUrl: data.webhookUrl.value,
    webhookSecret: '',
    apiKey: '',
    signaturePrefix: data.signaturePrefix.value,
    inboundDomain: data.inboundDomain.value,
    inboundSecret: '',
    historyMonths: data.historyMonths.value,
    rateLimit: data.rateLimit.value
});

const Status = ({ ok, children }) => (
    <span className={`inline-flex items-center gap-2 text-xs font-black px-3 py-1.5 rounded-full ${ok ? 'bg-emerald-500/10 text-emerald-600' : 'bg-amber-500/10 text-amber-600'}`}>
        <span className={`w-2 h-2 rounded-full ${ok ? 'bg-emerald-500' : 'bg-amber-500'}`} />{children}
    </span>
);

const Field = ({ label, hint, children }) => (
    <label className="block space-y-1">
        <span className="text-xs font-black text-slate-700 dark:text-slate-200">{label}</span>
        {children}
        {hint && <span className={`block ${muted}`}>{hint}</span>}
    </label>
);

const CopyRow = ({ label, value, hint }) => (
    <Field label={label} hint={hint}>
        <div className="flex gap-2">
            <input className={input} readOnly value={value} onFocus={(e) => e.target.select()} />
            <button type="button" className={secondary} onClick={() => copy(value)} aria-label={`Copy ${label}`}><FaCopy /></button>
        </div>
    </Field>
);

const secretHint = (secret, fallback) => (secret.set
    ? `Saved: ${secret.preview}${secret.source === 'server' ? ' (from server settings)' : ''}. Leave blank to keep it.`
    : fallback);

const NexusSettings = () => {
    const [data, setData] = useState(null);
    const [form, setForm] = useState(null);
    const [newKey, setNewKey] = useState('');
    const [busy, setBusy] = useState('');
    const [error, setError] = useState('');

    const apply = (next, resetForm = true) => {
        setData(next);
        if (resetForm) setForm(emptyForm(next));
    };

    const load = () => adminService.getNexus()
        .then((res) => { apply(res.data); setError(''); })
        .catch((e) => setError(e.response?.data?.message || 'Could not load the Nexus settings.'));

    useEffect(() => { load(); }, []);

    const run = async (name, action, message, resetForm = true) => {
        setBusy(name);
        try {
            const res = await action();
            apply(res.data, resetForm);
            if (res.data.newApiKey) setNewKey(res.data.newApiKey);
            if (message) toast.success(message);
        } catch (e) {
            toast.error(e.response?.data?.message || 'Something went wrong. Please try again.');
        } finally {
            setBusy('');
        }
    };

    if (error) return <div className={card}><p className={muted}>{error}</p><button className={secondary} onClick={load}>Try again</button></div>;
    if (!data) return <p className={muted}>Loading…</p>;

    const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });
    const save = (e) => {
        e.preventDefault();
        run('save', () => adminService.updateNexus(form), 'Settings saved');
    };
    const generate = () => {
        if (data.apiKey.set && !window.confirm('Create a new API key? The current key keeps working until you remove it.')) return;
        run('generate', adminService.generateNexusKey, 'New key created', false);
    };
    const remove = (field, question) => {
        if (window.confirm(question)) run('save', () => adminService.updateNexus({ clear: [field] }), 'Removed');
    };
    const notificationsOn = data.webhookUrl.value && data.webhookSecret.set;

    return (
        <div className="space-y-5 animate-in fade-in duration-300 max-w-3xl">
            <div>
                <h1 className="text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2"><FaPlug className="text-slate-400" size={20} /> Nexus</h1>
                <p className="text-slate-500 dark:text-slate-400 text-sm font-semibold mt-0.5">Connect GenAICourse to the Application Nexus support desk</p>
            </div>

            <div className="flex flex-wrap gap-2">
                <Status ok={data.apiKey.set}>{data.apiKey.set ? 'API key ready' : 'No API key'}</Status>
                <Status ok={notificationsOn}>{notificationsOn ? 'Notifications on' : 'Notifications off'}</Status>
                <Status ok={data.lastCallAt}>{data.lastCallAt ? `Nexus last called ${when(data.lastCallAt)}` : 'Nexus has not called yet'}</Status>
            </div>

            {data.unreadable.length > 0 && (
                <div className={card}><p className="text-sm font-black text-red-600">Some saved secrets can no longer be read because the server secret changed. Enter them again.</p></div>
            )}

            <div className={card}>
                <h2 className={heading}>1. Copy these into the Nexus</h2>
                <p className={muted}>In the Nexus: Manage → Apps → Add application.</p>
                <CopyRow label="Support API address" value={data.supportApiUrl} />
                <div className="space-y-2">
                    <span className="text-xs font-black text-slate-700 dark:text-slate-200">API key</span>
                    <p className={muted}>{data.apiKey.set ? `Current key: ${data.apiKey.preview}. It cannot be shown again.` : 'No key yet.'}</p>
                    {newKey && <CopyRow label="New key" value={newKey} hint="Copy it now. It is shown only once." />}
                    <div className="flex flex-wrap gap-2">
                        <button type="button" className={primary} disabled={Boolean(busy)} onClick={generate}>Generate new key</button>
                        {data.previousApiKey.set && (
                            <button type="button" className={secondary} disabled={Boolean(busy)} onClick={() => remove('previousApiKey', 'Stop accepting the old key? Do this after the Nexus has the new one.')}>
                                Remove old key {data.previousApiKey.preview}
                            </button>
                        )}
                        {data.apiKey.source === 'panel' && (
                            <button type="button" className={secondary} disabled={Boolean(busy)} onClick={() => remove('apiKey', 'Remove the API key? The Nexus will be cut off unless a key is set on the server.')}>Remove key</button>
                        )}
                    </div>
                </div>
            </div>

            <form onSubmit={save} className="space-y-5">
                <div className={card}>
                    <h2 className={heading}>2. Enter these from the Nexus</h2>
                    <Field label="Webhook URL" hint="Shown on the GenAICourse card in the Nexus, under Apps.">
                        <input className={input} type="url" value={form.webhookUrl} onChange={set('webhookUrl')} placeholder="https://…/webhooks/genaicourse" />
                    </Field>
                    <Field label="Webhook secret" hint={secretHint(data.webhookSecret, 'Created by the Nexus. Paste it here.')}>
                        <input className={input} type="password" autoComplete="new-password" value={form.webhookSecret} onChange={set('webhookSecret')} />
                    </Field>
                    <Field label="Signature format" hint="Change this only if the Nexus rejects the test.">
                        <select className={input} value={form.signaturePrefix} onChange={set('signaturePrefix')}>
                            <option value="">Plain (default)</option>
                            <option value="sha256=">With sha256= in front</option>
                        </select>
                    </Field>
                    <Field label="Use my own API key (optional)" hint="Only if you already have a key of 32 or more characters.">
                        <input className={input} type="password" autoComplete="new-password" value={form.apiKey} onChange={set('apiKey')} />
                    </Field>
                </div>

                <div className={card}>
                    <h2 className={heading}>3. Email reply capture (optional)</h2>
                    <Field label="Reply domain" hint="A subdomain set up for receiving in Resend, such as reply.genaicourse.io.">
                        <input className={input} value={form.inboundDomain} onChange={set('inboundDomain')} />
                    </Field>
                    <Field label="Resend inbound signing secret" hint={secretHint(data.inboundSecret, 'From the webhook you create in Resend.')}>
                        <input className={input} type="password" autoComplete="new-password" value={form.inboundSecret} onChange={set('inboundSecret')} />
                    </Field>
                    <CopyRow label="Address to give Resend for the webhook" value={data.inboundWebhookUrl} />
                </div>

                <div className={card}>
                    <h2 className={heading}>4. Limits</h2>
                    <div className="grid sm:grid-cols-2 gap-4">
                        <Field label="Months of history shared" hint="Default 6">
                            <input className={input} type="number" min="1" max="12" value={form.historyMonths} onChange={set('historyMonths')} />
                        </Field>
                        <Field label="Requests per minute" hint="Default 300">
                            <input className={input} type="number" min="30" max="5000" value={form.rateLimit} onChange={set('rateLimit')} />
                        </Field>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                    <button type="submit" className={primary} disabled={Boolean(busy)}>{busy === 'save' ? 'Saving…' : 'Save settings'}</button>
                    <button type="button" className={secondary} disabled={Boolean(busy) || !notificationsOn} onClick={() => run('test', adminService.testNexus, null, false)}>
                        {busy === 'test' ? 'Testing…' : 'Send test notification'}
                    </button>
                    {data.updatedAt && <span className={muted}>Last saved {when(data.updatedAt)} by {data.updatedBy}</span>}
                </div>
                {data.lastTest?.at && <Status ok={data.lastTest.ok}>{data.lastTest.detail} ({when(data.lastTest.at)})</Status>}
            </form>

            <div className={card}>
                <div className="flex justify-between items-center gap-3">
                    <h2 className={heading}>Notifications waiting to be sent ({data.pending.length})</h2>
                    <div className="flex gap-2">
                        <button type="button" className={secondary} disabled={Boolean(busy)} onClick={() => run('refresh', adminService.getNexus, null, false)}>Refresh</button>
                        <button type="button" className={secondary} disabled={Boolean(busy) || !data.pending.length} onClick={() => run('retry', adminService.retryNexus, 'Retried', false)}>Retry now</button>
                    </div>
                </div>
                {data.pending.length === 0
                    ? <p className={muted}>Nothing is waiting.</p>
                    : data.pending.map((p) => (
                        <p key={p.id} className={muted}>{when(p.createdAt)} · {p.event} · tried {p.attempts}×{p.lastError ? ` · ${p.lastError}` : ''}</p>
                    ))}
            </div>

            <div className={card}>
                <h2 className={heading}>Recent calls from the Nexus</h2>
                {data.calls.length === 0
                    ? <p className={muted}>No calls yet.</p>
                    : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-xs font-semibold text-slate-600 dark:text-slate-300">
                                <tbody>
                                    {data.calls.map((c, i) => (
                                        <tr key={i} className="border-t border-slate-100 dark:border-slate-800">
                                            <td className="py-1.5 pr-3 whitespace-nowrap">{when(c.at)}</td>
                                            <td className="py-1.5 pr-3">{c.method} {c.path}</td>
                                            <td className="py-1.5 pr-3">{c.status}</td>
                                            <td className="py-1.5">{c.agent}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
            </div>
        </div>
    );
};

export default NexusSettings;
