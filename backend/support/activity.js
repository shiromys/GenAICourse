import ActivityEvent from '../models/ActivityEvent.js';

/** Browser and operating system only: no IP address, no full user agent. */
export const deviceFrom = (req) => {
    const ua = req?.headers?.['user-agent'];
    if (!ua) return null;
    const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\/|CriOS/.test(ua) ? 'Chrome'
        : /Firefox\/|FxiOS/.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : null;
    const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS'
        : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : null;
    return [browser, os].filter(Boolean).join(' on ') || null;
};

/** Record a key event. Never throws. */
export const recordActivity = async (userId, type, summary, { req, area = null, outcome = null } = {}) => {
    try {
        if (!userId) return;
        await ActivityEvent.create({
            userId: String(userId), type, summary: summary.slice(0, 200), area, outcome, device: deviceFrom(req)
        });
    } catch (error) {
        console.error('⚠️ Could not record activity:', error.message);
    }
};
