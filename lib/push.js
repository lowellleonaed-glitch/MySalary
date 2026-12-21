/**
 * SalaryHub Web Push backend helpers (Vercel Serverless Functions).
 * Shared validation, single private Blob state with ETag/ifMatch CAS,
 * per-IP rate limits, cap + 180-day prune, tombstones/lineage for opt-out,
 * lastClaimDate for at-most-once delivery, and handler factories testable offline.
 */

const crypto = require('node:crypto');
const net = require('node:net');

const STATE_BLOB_PATH = 'salaryhub/push/state.json';
const STATE_VERSION = 1;
const MAX_SUBSCRIPTIONS = 500;
const SUBSCRIPTION_TTL_DAYS = 180;
const SUBSCRIPTION_TTL_MS = SUBSCRIPTION_TTL_DAYS * 24 * 60 * 60 * 1000;
const TOMBSTONE_TTL_DAYS = 7;
const TOMBSTONE_TTL_MS = TOMBSTONE_TTL_DAYS * 24 * 60 * 60 * 1000;
const LINEAGE_TTL_DAYS = 7;
const LINEAGE_TTL_MS = LINEAGE_TTL_DAYS * 24 * 60 * 60 * 1000;
const MAX_ENDPOINT_LENGTH = 2048;
const MAX_KEY_LENGTH = 512;
const MAX_TIMEZONE_LENGTH = 100;
const MAX_BODY_LENGTH = 8192;
const PUSH_TTL_SECONDS = 3600;
const PUSH_SEND_TIMEOUT_MS = 5000;
const DISPATCH_BUDGET_MS = 20000;
const RATE_LIMIT_MAX = 10;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_RETENTION_MS = 2 * RATE_LIMIT_WINDOW_MS;
const MAX_RATE_LIMIT_KEYS = 2000;
const STATE_CAS_MAX_ATTEMPTS = 5;
const STATE_CAS_RETRY_DELAY_MS = 15;
const P256DH_BYTES = 65;
const AUTH_BYTES = 16;
const REMINDER_TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const BASE64URL_RE = /^[A-Za-z0-9_-]+={0,2}$/;
const ID_RE = /^[a-f0-9]{64}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;
const SCOPE_RE = /^[a-z]+$/;
const ALLOWED_PUSH_HOSTS = new Set([
    'fcm.googleapis.com',
    'updates.push.services.mozilla.com',
    'web.push.apple.com'
]);
const ALLOWED_PUSH_HOST_SUFFIXES = ['.notify.windows.com', '.push.apple.com'];

const PUSH_PAYLOAD = JSON.stringify({
    title: 'SalaryHub',
    body: 'วันนี้คุณทำโอทีหรือไม่? แตะเพื่อบันทึก',
    url: './',
    tag: 'salaryhub-ot-reminder'
});

function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function sendJson(res, status, payload, headers = {}) {
    if (res && typeof res === 'object') {
        res.statusCode = status;
    }
    if (typeof res.status === 'function' && typeof res.json === 'function') {
        res.status(status);
        for (const [key, value] of Object.entries(headers)) {
            if (typeof res.setHeader === 'function') res.setHeader(key, value);
        }
        if (typeof res.setHeader === 'function') res.setHeader('Cache-Control', 'no-store');
        return res.json(payload);
    }
    if (typeof res.setHeader === 'function') {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        for (const [key, value] of Object.entries(headers)) res.setHeader(key, value);
    }
    if (typeof res.end === 'function') res.end(JSON.stringify(payload));
    else if (typeof res.json === 'function') res.json(payload);
}

function isPlainObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
}

function getMethod(req) {
    return String((req && req.method) || 'GET').toUpperCase();
}

function readRequestBody(req) {
    if (!req || typeof req.on !== 'function') return Promise.resolve({ ok: false });
    if (req.destroyed || req.readableEnded) return Promise.resolve({ ok: false });
    return new Promise((resolve) => {
        const chunks = [];
        let total = 0;
        let done = false;
        const cleanup = () => {
            try {
                if (typeof req.removeListener === 'function') {
                    req.removeListener('data', onData);
                    req.removeListener('end', onEnd);
                    req.removeListener('error', onError);
                    req.removeListener('aborted', onAborted);
                    req.removeListener('close', onClose);
                }
            } catch {
                // best effort listener cleanup
            }
        };
        const finish = (result) => {
            if (done) return;
            done = true;
            cleanup();
            if (!result.ok && typeof req.resume === 'function') {
                try { req.resume(); } catch { /* drain best effort */ }
            }
            resolve(result);
        };
        const onData = (chunk) => {
            if (done) return;
            let buf;
            if (Buffer.isBuffer(chunk)) buf = chunk;
            else if (typeof chunk === 'string') buf = Buffer.from(chunk, 'utf8');
            else if (chunk instanceof Uint8Array) buf = Buffer.from(chunk);
            else {
                finish({ ok: false });
                return;
            }
            total += buf.length;
            if (total > MAX_BODY_LENGTH) {
                chunks.length = 0;
                finish({ ok: false });
                return;
            }
            chunks.push(buf);
        };
        const onEnd = () => {
            if (done) return;
            finish({ ok: true, text: Buffer.concat(chunks).toString('utf8') });
        };
        const onError = () => finish({ ok: false });
        const onAborted = () => finish({ ok: false });
        const onClose = () => {
            if (!done && !req.complete) finish({ ok: false });
        };
        req.on('data', onData);
        req.on('end', onEnd);
        req.on('error', onError);
        req.on('aborted', onAborted);
        req.on('close', onClose);
    });
}

function hasJsonContentType(req) {
    const raw = getHeader(req && req.headers, 'content-type');
    if (!raw) return true;
    const mediaType = raw.split(';')[0].trim().toLowerCase();
    return mediaType === 'application/json' || (mediaType.startsWith('application/') && mediaType.endsWith('+json'));
}

async function parseJsonBody(req) {
    if (!req) return { ok: false };
    if (!hasJsonContentType(req)) return { ok: false };
    let raw;
    try {
        raw = req.body;
        if (raw && typeof raw.then === 'function') raw = await raw;
    } catch {
        return { ok: false };
    }
    if (raw === undefined) {
        const streamed = await readRequestBody(req);
        if (!streamed.ok) return { ok: false };
        raw = streamed.text;
    }
    if (Buffer.isBuffer(raw)) raw = raw.toString('utf8');
    if (isPlainObject(raw)) {
        try {
            if (JSON.stringify(raw).length > MAX_BODY_LENGTH) return { ok: false };
        } catch {
            return { ok: false };
        }
        return { ok: true, value: raw };
    }
    if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_BODY_LENGTH) return { ok: false };
    try {
        return { ok: true, value: JSON.parse(raw) };
    } catch {
        return { ok: false };
    }
}

function decodeBase64UrlKey(value) {
    if (typeof value !== 'string' || value.length === 0 || value.length > MAX_KEY_LENGTH) return null;
    if (!BASE64URL_RE.test(value)) return null;
    try {
        return Buffer.from(value, 'base64url');
    } catch {
        return null;
    }
}

function isValidKey(value) {
    const buf = decodeBase64UrlKey(value);
    return !!buf && buf.length === P256DH_BYTES && buf[0] === 0x04;
}

function isValidAuthKey(value) {
    const buf = decodeBase64UrlKey(value);
    return !!buf && buf.length === AUTH_BYTES;
}

function isValidEndpoint(endpoint) {
    if (typeof endpoint !== 'string' || endpoint.length === 0 || endpoint.length > MAX_ENDPOINT_LENGTH) return false;
    if (endpoint !== endpoint.trim()) return false;
    let parsed;
    try {
        parsed = new URL(endpoint);
    } catch {
        return false;
    }
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== '443') return false;
    const host = parsed.hostname.toLowerCase();
    if (!host) return false;
    if (host.startsWith('[') || host.includes(':')) return false;
    if (net.isIP(host) !== 0) return false;
    const allowed = ALLOWED_PUSH_HOSTS.has(host) ||
        ALLOWED_PUSH_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix) && host.length > suffix.length);
    return allowed;
}

function isValidReminderTime(value) {
    return typeof value === 'string' && REMINDER_TIME_RE.test(value);
}

function isValidTimezone(value) {
    if (typeof value !== 'string' || value.length === 0 || value.length > MAX_TIMEZONE_LENGTH) return false;
    try {
        new Intl.DateTimeFormat('en-US', { timeZone: value }).format(new Date());
        return true;
    } catch {
        return false;
    }
}

function validateSubscriptionObject(subscription, nowMs) {
    if (!isPlainObject(subscription)) return null;
    if (!isValidEndpoint(subscription.endpoint)) return null;
    if (!isPlainObject(subscription.keys)) return null;
    const p256dh = subscription.keys.p256dh;
    const auth = subscription.keys.auth;
    if (!isValidKey(p256dh) || !isValidAuthKey(auth)) return null;
    let expirationTime = null;
    if (subscription.expirationTime !== undefined && subscription.expirationTime !== null) {
        if (typeof subscription.expirationTime !== 'number' || !Number.isFinite(subscription.expirationTime)) return null;
        if (subscription.expirationTime <= nowMs) return null;
        expirationTime = subscription.expirationTime;
    }
    return { endpoint: subscription.endpoint, expirationTime, keys: { p256dh, auth } };
}

function validateSubscribePayload(body, now = new Date()) {
    if (!isPlainObject(body)) return { ok: false };
    if (body.enabled !== undefined && body.enabled !== true) return { ok: false };
    if (!isValidReminderTime(body.reminderTime) || !isValidTimezone(body.timezone)) return { ok: false };
    const nowMs = now instanceof Date ? now.getTime() : Date.now();
    const subscription = validateSubscriptionObject(body.subscription, nowMs);
    if (!subscription) return { ok: false };
    return {
        ok: true,
        value: {
            subscription,
            reminderTime: body.reminderTime,
            timezone: body.timezone,
            enabled: true
        }
    };
}

function validateResubscribePayload(body, now = new Date()) {
    if (!isPlainObject(body) || !isValidEndpoint(body.oldEndpoint)) return { ok: false };
    const nowMs = now instanceof Date ? now.getTime() : Date.now();
    const subscription = validateSubscriptionObject(body.subscription, nowMs);
    if (!subscription) return { ok: false };
    return { ok: true, value: { oldEndpoint: body.oldEndpoint, subscription } };
}

function validateEndpointPayload(body) {
    if (!isPlainObject(body) || !isValidEndpoint(body.endpoint)) return { ok: false };
    return { ok: true, value: { endpoint: body.endpoint } };
}

function parseReminderMinutes(value) {
    if (!isValidReminderTime(value)) return null;
    const [hours, minutes] = value.split(':').map(Number);
    return hours * 60 + minutes;
}

function getLocalDateTime(date, timeZone) {
    const formatter = new Intl.DateTimeFormat('en-US', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23'
    });
    const parts = {};
    for (const part of formatter.formatToParts(date)) parts[part.type] = part.value;
    const year = parts.year;
    const month = parts.month;
    const day = parts.day;
    const hour = Number(parts.hour) % 24;
    const minute = Number(parts.minute);
    return {
        date: `${year}-${month}-${day}`,
        minutes: hour * 60 + minute,
        time: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
    };
}

function getNow(now) {
    if (typeof now === 'function') {
        const value = now();
        return value instanceof Date ? new Date(value.getTime()) : new Date(value);
    }
    if (now instanceof Date) return new Date(now.getTime());
    if (typeof now === 'number') return new Date(now);
    return new Date();
}

function getHeader(headers, name) {
    if (!headers || typeof headers !== 'object') return '';
    const target = name.toLowerCase();
    for (const [key, value] of Object.entries(headers)) {
        if (key.toLowerCase() === target) {
            if (Array.isArray(value)) return typeof value[0] === 'string' ? value[0] : '';
            return typeof value === 'string' ? value : '';
        }
    }
    return '';
}

function getClientIp(req) {
    const forwarded = getHeader(req && req.headers, 'x-forwarded-for');
    if (forwarded) {
        const first = forwarded.split(',')[0].trim();
        if (first) return first.slice(0, 64);
    }
    const realIp = getHeader(req && req.headers, 'x-real-ip').trim();
    if (realIp) return realIp.slice(0, 64);
    const remote = (req && req.socket && req.socket.remoteAddress) ||
        (req && req.connection && req.connection.remoteAddress) || '';
    return typeof remote === 'string' && remote ? remote.slice(0, 64) : 'unknown';
}

function hashText(value) {
    return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function hashEndpoint(endpoint) {
    return hashText(endpoint);
}

function timingSafeEqualText(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string') return false;
    const left = Buffer.from(a, 'utf8');
    const right = Buffer.from(b, 'utf8');
    if (left.length !== right.length) return false;
    return crypto.timingSafeEqual(left, right);
}

function errorConstructorName(err) {
    return err && err.constructor && typeof err.constructor.name === 'string' ? err.constructor.name : '';
}

function isBlobNotFoundError(err) {
    if (!err) return false;
    const ctor = errorConstructorName(err);
    return err.name === 'BlobNotFoundError' ||
        ctor === 'BlobNotFoundError' ||
        err.statusCode === 404 ||
        err.status === 404 ||
        /requested blob does not exist|\bnot found\b|\b404\b/i.test(String(err.message || ''));
}

function isBlobPreconditionFailedError(err) {
    if (!err) return false;
    const ctor = errorConstructorName(err);
    return err.name === 'BlobPreconditionFailedError' ||
        ctor === 'BlobPreconditionFailedError' ||
        err.statusCode === 412 ||
        err.status === 412 ||
        /precondition failed|etag mismatch/i.test(String(err.message || ''));
}

function isBlobAlreadyExistsError(err) {
    if (!err) return false;
    const ctor = errorConstructorName(err);
    return err.name === 'BlobAlreadyExistsError' ||
        ctor === 'BlobAlreadyExistsError' ||
        isBlobPreconditionFailedError(err) ||
        err.statusCode === 409 ||
        err.status === 409 ||
        /already exists|already_exists|blob_already_exists|conflict/i.test(String(err.message || ''));
}

function isStateWriteConflict(err) {
    return isBlobPreconditionFailedError(err) || isBlobAlreadyExistsError(err);
}

function isValidIsoTimestamp(value) {
    return typeof value === 'string' && ISO_TIMESTAMP_RE.test(value) && Number.isFinite(Date.parse(value));
}

// ------------------------------------------------------------------
// Single private Blob state: { version:1, subs, tombstones, lineage, rateLimits }
// ------------------------------------------------------------------

function createEmptyState() {
    return { version: STATE_VERSION, subs: {}, tombstones: {}, lineage: {}, rateLimits: {} };
}

function normalizeState(raw) {
    if (raw === null || raw === undefined) return createEmptyState();
    if (!isPlainObject(raw) || raw.version !== STATE_VERSION) {
        throw Object.assign(new Error('invalid_state'), { code: 'state_corrupt' });
    }
    const state = createEmptyState();
    for (const key of ['subs', 'tombstones', 'lineage', 'rateLimits']) {
        if (raw[key] !== undefined) {
            if (!isPlainObject(raw[key])) {
                throw Object.assign(new Error('invalid_state'), { code: 'state_corrupt' });
            }
            state[key] = raw[key];
        }
    }
    return state;
}

function extractEtag(result) {
    const fromBlob = result && result.blob && typeof result.blob.etag === 'string' ? result.blob.etag : '';
    if (fromBlob) return fromBlob;
    const headers = result && result.headers;
    if (headers && typeof headers.get === 'function') {
        const value = headers.get('etag');
        if (typeof value === 'string' && value) return value;
    }
    return '';
}

function normalizeStrongEtag(etag) {
    if (typeof etag !== 'string') return '';
    return etag.trim().replace(/^W\//i, '').trim();
}

async function readState(blob, token) {
    let result;
    try {
        result = await blob.get(STATE_BLOB_PATH, { access: 'private', useCache: false, token });
    } catch (err) {
        if (isBlobNotFoundError(err)) return { state: createEmptyState(), etag: null };
        throw err;
    }
    if (result === null || result === undefined) return { state: createEmptyState(), etag: null };
    const etag = extractEtag(result);
    if (!normalizeStrongEtag(etag)) {
        throw Object.assign(new Error('missing_state_etag'), { code: 'state_etag_missing' });
    }
    let text;
    if (result.stream && typeof result.stream.getReader === 'function') {
        text = await new Response(result.stream).text();
    } else if (typeof result.text === 'function') {
        text = await result.text();
    } else {
        throw Object.assign(new Error('missing_state_body'), { code: 'state_corrupt' });
    }
    let parsed;
    try {
        parsed = JSON.parse(text);
    } catch {
        throw Object.assign(new Error('invalid_state_json'), { code: 'state_corrupt' });
    }
    return { state: normalizeState(parsed), etag };
}

async function writeState(blob, token, state, etag) {
    const body = JSON.stringify(state);
    const baseOptions = {
        access: 'private',
        addRandomSuffix: false,
        contentType: 'application/json',
        token
    };
    if (!etag) {
        return blob.put(STATE_BLOB_PATH, body, { ...baseOptions, allowOverwrite: false });
    }
    // Vercel Blob GET returns a weak ETag (W/"...") but If-Match conditional writes require
    // the strong form ("..."), so strip the weak prefix before sending ifMatch.
    const strongEtag = normalizeStrongEtag(etag);
    if (!strongEtag) {
        throw Object.assign(new Error('missing_state_etag'), { code: 'state_etag_missing' });
    }
    return blob.put(STATE_BLOB_PATH, body, { ...baseOptions, allowOverwrite: true, ifMatch: strongEtag });
}

function pruneExpiredState(state, nowMs) {
    let changed = false;
    if (isPlainObject(state.tombstones)) {
        for (const [id, revokedAt] of Object.entries(state.tombstones)) {
            const ms = isValidIsoTimestamp(revokedAt) ? Date.parse(revokedAt) : NaN;
            if (!Number.isFinite(ms) || nowMs - ms >= TOMBSTONE_TTL_MS) {
                delete state.tombstones[id];
                changed = true;
            }
        }
    }
    if (isPlainObject(state.lineage)) {
        for (const [oldId, edge] of Object.entries(state.lineage)) {
            const valid = isPlainObject(edge) && typeof edge.newHash === 'string' && ID_RE.test(edge.newHash) &&
                isValidIsoTimestamp(edge.createdAt);
            if (!valid || nowMs - Date.parse(edge.createdAt) >= LINEAGE_TTL_MS) {
                delete state.lineage[oldId];
                changed = true;
            }
        }
    }
    if (isPlainObject(state.rateLimits)) {
        const active = [];
        for (const [key, rec] of Object.entries(state.rateLimits)) {
            const valid = isPlainObject(rec) && typeof rec.windowStart === 'number' && Number.isFinite(rec.windowStart) &&
                typeof rec.count === 'number' && Number.isFinite(rec.count);
            if (!valid || nowMs - rec.windowStart >= RATE_LIMIT_RETENTION_MS) {
                delete state.rateLimits[key];
                changed = true;
            } else {
                active.push([key, rec.windowStart]);
            }
        }
        if (active.length > MAX_RATE_LIMIT_KEYS) {
            active.sort((a, b) => a[1] - b[1]);
            const toRemove = active.length - MAX_RATE_LIMIT_KEYS;
            for (let i = 0; i < toRemove; i++) {
                delete state.rateLimits[active[i][0]];
                changed = true;
            }
        }
    }
    return changed;
}

function computeStateRetryDelayMs(attempt, baseMs) {
    if (!(baseMs > 0)) return 0;
    const backoff = Math.min(200, baseMs * Math.pow(2, attempt));
    const jitter = Math.random() * 20;
    return Math.round(backoff + jitter);
}

async function mutateState(blob, token, mutator, options = {}) {
    const maxAttempts = typeof options.maxAttempts === 'number' && options.maxAttempts > 0
        ? options.maxAttempts
        : STATE_CAS_MAX_ATTEMPTS;
    const retryDelayMs = typeof options.retryDelayMs === 'number' && options.retryDelayMs >= 0
        ? options.retryDelayMs
        : STATE_CAS_RETRY_DELAY_MS;
    const nowMs = typeof options.nowMs === 'number' && Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
    const shouldContinue = typeof options.shouldContinue === 'function' ? options.shouldContinue : null;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
        if (attempt > 0 && shouldContinue && !shouldContinue()) {
            throw Object.assign(new Error('budget_exhausted'), { code: 'budget_exhausted' });
        }
        const current = await readState(blob, token);
        const draft = structuredClone(current.state);
        pruneExpiredState(draft, nowMs);
        const outcome = mutator(draft) || {};
        if (!outcome.write) return outcome.result;
        const nextState = outcome.nextState !== undefined ? outcome.nextState : draft;
        try {
            await writeState(blob, token, nextState, current.etag);
            return outcome.result;
        } catch (err) {
            if (isStateWriteConflict(err)) {
                if (attempt < maxAttempts - 1) {
                    if (shouldContinue && !shouldContinue()) {
                        throw Object.assign(new Error('budget_exhausted'), { code: 'budget_exhausted' });
                    }
                    const waitMs = computeStateRetryDelayMs(attempt, retryDelayMs);
                    if (waitMs > 0) await delay(waitMs);
                    continue;
                }
                throw Object.assign(new Error('state_conflict'), { code: 'state_conflict' });
            }
            throw err;
        }
    }
    throw Object.assign(new Error('state_conflict'), { code: 'state_conflict' });
}

function resolveBlob(options, env) {
    const token = env && env.BLOB_READ_WRITE_TOKEN;
    if (typeof token !== 'string' || !token) return null;
    const blob = options.blob || require('@vercel/blob');
    if (!blob || typeof blob.get !== 'function' || typeof blob.put !== 'function') return null;
    return { blob, token };
}

function sendStateFailure(res, err) {
    if (err && err.code === 'state_conflict') {
        sendJson(res, 503, { ok: false, error: 'busy' }, { 'Retry-After': '1' });
        return;
    }
    sendJson(res, 503, { ok: false, error: 'state_unavailable' });
}

// ------------------------------------------------------------------
// Shared per-IP rate limit stored atomically in the single state blob
// ------------------------------------------------------------------

async function enforceSharedRateLimit(blob, token, scope, req, now, res) {
    if (typeof scope !== 'string' || !SCOPE_RE.test(scope)) {
        sendJson(res, 500, { ok: false, error: 'internal_error' });
        return false;
    }
    const key = `${scope}:${hashText(getClientIp(req))}`;
    const nowMs = now.getTime();
    let outcome;
    try {
        outcome = await mutateState(blob, token, (state) => {
            const rec = state.rateLimits[key];
            let windowStart = isPlainObject(rec) && Number.isFinite(rec.windowStart) ? rec.windowStart : nowMs;
            let count = isPlainObject(rec) && Number.isFinite(rec.count) && rec.count >= 0 ? rec.count : 0;
            if (!isPlainObject(rec) || nowMs < windowStart || nowMs >= windowStart + RATE_LIMIT_WINDOW_MS) {
                windowStart = nowMs;
                count = 0;
            }
            if (count >= RATE_LIMIT_MAX) {
                const retryAfter = Math.max(1, Math.ceil((windowStart + RATE_LIMIT_WINDOW_MS - nowMs) / 1000));
                return { write: false, result: { allowed: false, retryAfter } };
            }
            if (!isPlainObject(rec)) {
                const keys = Object.keys(state.rateLimits);
                if (keys.length >= MAX_RATE_LIMIT_KEYS) {
                    const sorted = keys
                        .map((k) => [k, (isPlainObject(state.rateLimits[k]) && Number.isFinite(state.rateLimits[k].windowStart)) ? state.rateLimits[k].windowStart : 0])
                        .sort((a, b) => a[1] - b[1]);
                    const toRemove = keys.length - MAX_RATE_LIMIT_KEYS + 1;
                    for (let i = 0; i < toRemove; i++) delete state.rateLimits[sorted[i][0]];
                }
            }
            state.rateLimits[key] = { windowStart, count: count + 1 };
            return { write: true, result: { allowed: true } };
        }, { nowMs });
    } catch (err) {
        if (err && (err.code === 'state_corrupt' || err.code === 'state_etag_missing' || err.code === 'state_conflict')) {
            sendStateFailure(res, err);
        } else {
            sendJson(res, 503, { ok: false, error: 'rate_limit_unavailable' });
        }
        return false;
    }
    if (!outcome || !outcome.allowed) {
        const retryAfter = outcome && Number.isFinite(outcome.retryAfter) ? Math.max(1, Math.ceil(outcome.retryAfter)) : 1;
        sendJson(res, 429, { ok: false, error: 'rate_limited' }, { 'Retry-After': String(retryAfter) });
        return false;
    }
    return true;
}

// ------------------------------------------------------------------
// Web Push send helpers
// ------------------------------------------------------------------

function isValidVapidSubject(value) {
    if (typeof value !== 'string') return false;
    const trimmed = value.trim();
    if (!trimmed) return false;
    if (/^mailto:[^\s@]+@[^\s@]+$/i.test(trimmed)) return true;
    try {
        const parsed = new URL(trimmed);
        return parsed.protocol === 'https:' && !!parsed.hostname;
    } catch {
        return false;
    }
}

function getVapidConfig(env) {
    const publicKey = env && env.VAPID_PUBLIC_KEY;
    const privateKey = env && env.VAPID_PRIVATE_KEY;
    const rawSubject = env && env.VAPID_SUBJECT;
    if (typeof publicKey !== 'string' || !publicKey.trim()) return null;
    if (typeof privateKey !== 'string' || !privateKey.trim()) return null;
    if (!isValidVapidSubject(rawSubject)) return null;
    return { subject: rawSubject.trim(), publicKey: publicKey.trim(), privateKey: privateKey.trim() };
}

function withTimeout(promise, timeoutMs, message = 'timeout') {
    let timer;
    const timeoutPromise = new Promise((_, reject) => {
        timer = setTimeout(() => {
            const err = new Error(message);
            err.code = 'ETIMEDOUT';
            reject(err);
        }, timeoutMs);
    });
    return Promise.race([promise, timeoutPromise]).finally(() => clearTimeout(timer));
}

async function loadWebPush(options = {}) {
    if (options && options.webpush) return options.webpush;
    const loader = options && typeof options.loadWebPush === 'function'
        ? options.loadWebPush
        : () => import('web-push');
    const mod = await loader();
    const candidate = mod && typeof mod.sendNotification === 'function'
        ? mod
        : (mod && mod.default) || mod;
    if (!candidate || typeof candidate.sendNotification !== 'function') {
        throw new Error('webpush_unavailable');
    }
    return candidate;
}

async function sendPushNotification(webpush, vapid, record, timeoutMs = PUSH_SEND_TIMEOUT_MS) {
    const subscription = {
        endpoint: record.endpoint,
        keys: { p256dh: record.keys.p256dh, auth: record.keys.auth }
    };
    if (record.expirationTime !== null && record.expirationTime !== undefined) {
        subscription.expirationTime = record.expirationTime;
    }
    const sendPromise = Promise.resolve().then(() => webpush.sendNotification(
        subscription,
        PUSH_PAYLOAD,
        {
            TTL: PUSH_TTL_SECONDS,
            timeout: timeoutMs,
            vapidDetails: {
                subject: vapid.subject,
                publicKey: vapid.publicKey,
                privateKey: vapid.privateKey
            }
        }
    ));
    await withTimeout(sendPromise, timeoutMs, 'push_send_timeout');
}

// ------------------------------------------------------------------
// Handler factories
// ------------------------------------------------------------------

function createPublicKeyHandler(options = {}) {
    const env = options.env || process.env;
    const handler = async (req, res) => {
        try {
            if (getMethod(req) !== 'GET') {
                sendJson(res, 405, { ok: false, error: 'method_not_allowed' }, { Allow: 'GET' });
                return;
            }
            const publicKey = env.VAPID_PUBLIC_KEY;
            if (typeof publicKey !== 'string' || !publicKey.trim()) {
                sendJson(res, 503, { ok: false, error: 'not_configured' });
                return;
            }
            sendJson(res, 200, { ok: true, publicKey: publicKey.trim() });
        } catch {
            sendJson(res, 500, { ok: false, error: 'internal_error' });
        }
    };
    return handler;
}

function createSubscribeHandler(options = {}) {
    const env = options.env || process.env;
    const handler = async (req, res) => {
        try {
            if (getMethod(req) !== 'POST') {
                sendJson(res, 405, { ok: false, error: 'method_not_allowed' }, { Allow: 'POST' });
                return;
            }
            const resolved = resolveBlob(options, env);
            if (!resolved) {
                sendJson(res, 503, { ok: false, error: 'not_configured' });
                return;
            }
            const now = getNow(options.now);
            if (!(await enforceSharedRateLimit(resolved.blob, resolved.token, 'subscribe', req, now, res))) return;
            const parsed = await parseJsonBody(req);
            if (!parsed.ok) {
                sendJson(res, 400, { ok: false, error: 'invalid_body' });
                return;
            }
            const validated = validateSubscribePayload(parsed.value, now);
            if (!validated.ok) {
                sendJson(res, 400, { ok: false, error: 'invalid_subscription' });
                return;
            }
            const payload = validated.value;
            const id = hashEndpoint(payload.subscription.endpoint);
            const timestamp = now.toISOString();
            const local = getLocalDateTime(now, payload.timezone);
            const reminderMinutes = parseReminderMinutes(payload.reminderTime);
            const dueNow = reminderMinutes !== null && local.minutes >= reminderMinutes;
            let outcome;
            try {
                outcome = await mutateState(resolved.blob, resolved.token, (state) => {
                    const existing = isPlainObject(state.subs[id]) ? state.subs[id] : null;
                    if (!existing) {
                        let count = Object.keys(state.subs).length;
                        if (count >= MAX_SUBSCRIPTIONS) {
                            const cutoffMs = now.getTime() - SUBSCRIPTION_TTL_MS;
                            for (const [candidateId, candidate] of Object.entries(state.subs)) {
                                if (candidateId === id) continue;
                                const updatedAt = isPlainObject(candidate) && typeof candidate.updatedAt === 'string'
                                    ? candidate.updatedAt
                                    : '';
                                const updatedMs = isValidIsoTimestamp(updatedAt) ? Date.parse(updatedAt) : NaN;
                                if (!Number.isFinite(updatedMs) || updatedMs >= cutoffMs) continue;
                                delete state.subs[candidateId];
                                delete state.tombstones[candidateId];
                                for (const [oldHash, edge] of Object.entries(state.lineage)) {
                                    if (oldHash === candidateId || (isPlainObject(edge) && edge.newHash === candidateId)) {
                                        delete state.lineage[oldHash];
                                    }
                                }
                                count -= 1;
                            }
                        }
                        if (count >= MAX_SUBSCRIPTIONS) {
                            return { write: false, result: { status: 429, body: { ok: false, error: 'limit_reached' } } };
                        }
                    }
                    let lastClaimDate = existing && typeof existing.lastClaimDate === 'string' &&
                        DATE_RE.test(existing.lastClaimDate) ? existing.lastClaimDate : null;
                    if (dueNow && lastClaimDate !== local.date) lastClaimDate = local.date;
                    state.subs[id] = {
                        endpoint: payload.subscription.endpoint,
                        expirationTime: payload.subscription.expirationTime,
                        keys: { p256dh: payload.subscription.keys.p256dh, auth: payload.subscription.keys.auth },
                        reminderTime: payload.reminderTime,
                        timezone: payload.timezone,
                        enabled: true,
                        createdAt: existing && typeof existing.createdAt === 'string' ? existing.createdAt : timestamp,
                        updatedAt: timestamp,
                        lastClaimDate
                    };
                    delete state.tombstones[id];
                    for (const [oldHash, edge] of Object.entries(state.lineage)) {
                        if (oldHash === id || (isPlainObject(edge) && edge.newHash === id)) {
                            delete state.lineage[oldHash];
                        }
                    }
                    return { write: true, result: { status: 200, body: { ok: true } } };
                }, { nowMs: now.getTime() });
            } catch (err) {
                sendStateFailure(res, err);
                return;
            }
            sendJson(res, outcome.status, outcome.body);
        } catch {
            sendJson(res, 500, { ok: false, error: 'internal_error' });
        }
    };
    return handler;
}

function collectRevokedHashes(state, id) {
    const revoked = new Set([id]);
    const queue = [id];
    while (queue.length > 0) {
        const current = queue.shift();
        for (const [oldHash, edge] of Object.entries(state.lineage)) {
            if (oldHash !== current || !isPlainObject(edge)) continue;
            const next = edge.newHash;
            if (typeof next !== 'string' || !ID_RE.test(next) || revoked.has(next)) continue;
            revoked.add(next);
            queue.push(next);
        }
    }
    return revoked;
}

function createUnsubscribeHandler(options = {}) {
    const env = options.env || process.env;
    const handler = async (req, res) => {
        try {
            if (getMethod(req) !== 'POST') {
                sendJson(res, 405, { ok: false, error: 'method_not_allowed' }, { Allow: 'POST' });
                return;
            }
            const resolved = resolveBlob(options, env);
            if (!resolved) {
                sendJson(res, 503, { ok: false, error: 'not_configured' });
                return;
            }
            const now = getNow(options.now);
            if (!(await enforceSharedRateLimit(resolved.blob, resolved.token, 'unsubscribe', req, now, res))) return;
            const parsed = await parseJsonBody(req);
            if (!parsed.ok) {
                sendJson(res, 400, { ok: false, error: 'invalid_body' });
                return;
            }
            const validated = validateEndpointPayload(parsed.value);
            if (!validated.ok) {
                sendJson(res, 400, { ok: false, error: 'invalid_endpoint' });
                return;
            }
            const id = hashEndpoint(validated.value.endpoint);
            const timestamp = now.toISOString();
            let outcome;
            try {
                outcome = await mutateState(resolved.blob, resolved.token, (state) => {
                    const revoked = collectRevokedHashes(state, id);
                    let anyRecord = false;
                    for (const hash of revoked) {
                        if (isPlainObject(state.subs[hash]) || state.subs[hash] !== undefined) {
                            anyRecord = true;
                            break;
                        }
                    }
                    if (!anyRecord) {
                        return { write: false, result: { status: 200, body: { ok: true } } };
                    }
                    for (const hash of revoked) {
                        if (state.subs[hash] !== undefined) delete state.subs[hash];
                        state.tombstones[hash] = timestamp;
                    }
                    for (const [oldHash, edge] of Object.entries(state.lineage)) {
                        if (revoked.has(oldHash) || (isPlainObject(edge) && revoked.has(edge.newHash))) {
                            delete state.lineage[oldHash];
                        }
                    }
                    return { write: true, result: { status: 200, body: { ok: true } } };
                }, { nowMs: now.getTime() });
            } catch (err) {
                sendStateFailure(res, err);
                return;
            }
            sendJson(res, outcome.status, outcome.body);
        } catch {
            sendJson(res, 500, { ok: false, error: 'internal_error' });
        }
    };
    return handler;
}

function createResubscribeHandler(options = {}) {
    const env = options.env || process.env;
    const handler = async (req, res) => {
        try {
            if (getMethod(req) !== 'POST') {
                sendJson(res, 405, { ok: false, error: 'method_not_allowed' }, { Allow: 'POST' });
                return;
            }
            const resolved = resolveBlob(options, env);
            if (!resolved) {
                sendJson(res, 503, { ok: false, error: 'not_configured' });
                return;
            }
            const now = getNow(options.now);
            if (!(await enforceSharedRateLimit(resolved.blob, resolved.token, 'resubscribe', req, now, res))) return;
            const parsed = await parseJsonBody(req);
            if (!parsed.ok) {
                sendJson(res, 400, { ok: false, error: 'invalid_body' });
                return;
            }
            const validated = validateResubscribePayload(parsed.value, now);
            if (!validated.ok) {
                sendJson(res, 400, { ok: false, error: 'invalid_resubscribe' });
                return;
            }
            const { oldEndpoint, subscription } = validated.value;
            const oldId = hashEndpoint(oldEndpoint);
            const newId = hashEndpoint(subscription.endpoint);
            const timestamp = now.toISOString();
            let outcome;
            try {
                outcome = await mutateState(resolved.blob, resolved.token, (state) => {
                    if (state.tombstones[newId] !== undefined) {
                        return { write: false, result: { status: 410, body: { ok: false, error: 'unsubscribed' } } };
                    }
                    const oldRecord = state.subs[oldId];
                    if (!isPlainObject(oldRecord) || oldRecord.endpoint !== oldEndpoint || oldRecord.enabled !== true) {
                        if (state.tombstones[oldId] !== undefined) {
                            return { write: false, result: { status: 410, body: { ok: false, error: 'unsubscribed' } } };
                        }
                        return { write: false, result: { status: 404, body: { ok: false, error: 'not_found' } } };
                    }
                    if (!isValidReminderTime(oldRecord.reminderTime) || !isValidTimezone(oldRecord.timezone)) {
                        return { write: false, result: { status: 404, body: { ok: false, error: 'not_found' } } };
                    }
                    if (newId !== oldId && state.subs[newId] !== undefined) {
                        return { write: false, result: { status: 409, body: { ok: false, error: 'conflict' } } };
                    }
                    const local = getLocalDateTime(now, oldRecord.timezone);
                    const reminderMinutes = parseReminderMinutes(oldRecord.reminderTime);
                    let lastClaimDate = typeof oldRecord.lastClaimDate === 'string' && DATE_RE.test(oldRecord.lastClaimDate)
                        ? oldRecord.lastClaimDate
                        : null;
                    if (reminderMinutes !== null && local.minutes >= reminderMinutes && lastClaimDate !== local.date) {
                        lastClaimDate = local.date;
                    }
                    const newRecord = {
                        endpoint: subscription.endpoint,
                        expirationTime: subscription.expirationTime,
                        keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth },
                        reminderTime: oldRecord.reminderTime,
                        timezone: oldRecord.timezone,
                        enabled: true,
                        createdAt: typeof oldRecord.createdAt === 'string' ? oldRecord.createdAt : timestamp,
                        updatedAt: timestamp,
                        lastClaimDate
                    };
                    state.subs[newId] = newRecord;
                    if (newId !== oldId) {
                        delete state.subs[oldId];
                        state.lineage[oldId] = { newHash: newId, createdAt: timestamp };
                        state.tombstones[oldId] = timestamp;
                    }
                    return { write: true, result: { status: 200, body: { ok: true } } };
                }, { nowMs: now.getTime() });
            } catch (err) {
                sendStateFailure(res, err);
                return;
            }
            sendJson(res, outcome.status, outcome.body);
        } catch {
            sendJson(res, 500, { ok: false, error: 'internal_error' });
        }
    };
    return handler;
}

function createTestNotificationHandler(options = {}) {
    const env = options.env || process.env;
    const sendTimeoutMs = typeof options.sendTimeoutMs === 'number' && options.sendTimeoutMs > 0
        ? options.sendTimeoutMs
        : PUSH_SEND_TIMEOUT_MS;
    const handler = async (req, res) => {
        try {
            if (getMethod(req) !== 'POST') {
                sendJson(res, 405, { ok: false, error: 'method_not_allowed' }, { Allow: 'POST' });
                return;
            }
            const resolved = resolveBlob(options, env);
            const vapid = getVapidConfig(env);
            if (!resolved || !vapid) {
                sendJson(res, 503, { ok: false, error: 'not_configured' });
                return;
            }
            const now = getNow(options.now);
            if (!(await enforceSharedRateLimit(resolved.blob, resolved.token, 'test', req, now, res))) return;
            const parsed = await parseJsonBody(req);
            if (!parsed.ok) {
                sendJson(res, 400, { ok: false, error: 'invalid_body' });
                return;
            }
            const validated = validateEndpointPayload(parsed.value);
            if (!validated.ok) {
                sendJson(res, 400, { ok: false, error: 'invalid_endpoint' });
                return;
            }
            const endpoint = validated.value.endpoint;
            const id = hashEndpoint(endpoint);
            let state;
            try {
                const read = await readState(resolved.blob, resolved.token);
                state = read.state;
            } catch (err) {
                sendStateFailure(res, err);
                return;
            }
            const record = state.subs[id];
            if (!isPlainObject(record) || record.endpoint !== endpoint || record.enabled !== true ||
                state.tombstones[id] !== undefined) {
                sendJson(res, 404, { ok: false, error: 'not_found' });
                return;
            }
            try {
                const webpush = await loadWebPush(options);
                await sendPushNotification(webpush, vapid, record, sendTimeoutMs);
            } catch {
                sendJson(res, 502, { ok: false, error: 'push_failed' });
                return;
            }
            sendJson(res, 200, { ok: true, sent: 1 });
        } catch {
            sendJson(res, 500, { ok: false, error: 'internal_error' });
        }
    };
    return handler;
}

function createDispatchHandler(options = {}) {
    const env = options.env || process.env;
    const budgetMs = typeof options.budgetMs === 'number' ? options.budgetMs : DISPATCH_BUDGET_MS;
    const sendTimeoutMs = typeof options.sendTimeoutMs === 'number' && options.sendTimeoutMs > 0
        ? options.sendTimeoutMs
        : PUSH_SEND_TIMEOUT_MS;
    const monotonicNow = typeof options.monotonicNow === 'function' ? options.monotonicNow : () => Date.now();
    const handler = async (req, res) => {
        try {
            if (getMethod(req) !== 'POST') {
                sendJson(res, 405, { ok: false, error: 'method_not_allowed' }, { Allow: 'POST' });
                return;
            }
            const secret = env.PUSH_DISPATCH_SECRET;
            if (typeof secret !== 'string' || !secret) {
                sendJson(res, 503, { ok: false, error: 'not_configured' });
                return;
            }
            const authHeader = getHeader(req && req.headers, 'authorization');
            if (!authHeader || !timingSafeEqualText(authHeader, `Bearer ${secret}`)) {
                sendJson(res, 401, { ok: false, error: 'unauthorized' });
                return;
            }
            const resolved = resolveBlob(options, env);
            const vapid = getVapidConfig(env);
            if (!resolved || !vapid) {
                sendJson(res, 503, { ok: false, error: 'not_configured' });
                return;
            }
            let webpush;
            try {
                webpush = await loadWebPush(options);
            } catch {
                sendJson(res, 500, { ok: false, error: 'internal_error' });
                return;
            }
            const now = getNow(options.now);
            const startedAt = monotonicNow();
            let snapshot;
            try {
                snapshot = await readState(resolved.blob, resolved.token);
            } catch (err) {
                sendStateFailure(res, err);
                return;
            }
            const ids = Object.keys(snapshot.state.subs);
            const remainingMs = () => budgetMs - (monotonicNow() - startedAt);
            let checked = 0;
            let sent = 0;
            let removed = 0;
            let failed = 0;
            let processed = 0;
            let remaining = 0;

            for (let i = 0; i < ids.length; i++) {
                if (remainingMs() <= 0) {
                    remaining = ids.length - i;
                    break;
                }
                const id = ids[i];
                processed += 1;
                if (snapshot.state.tombstones[id] !== undefined) continue;
                const record = snapshot.state.subs[id];
                if (!isPlainObject(record) || record.enabled !== true) continue;
                checked += 1;
                if (!isValidEndpoint(record.endpoint) || hashEndpoint(record.endpoint) !== id) continue;
                if (!isPlainObject(record.keys) || !isValidKey(record.keys.p256dh) || !isValidAuthKey(record.keys.auth)) continue;
                const reminderMinutes = parseReminderMinutes(record.reminderTime);
                if (reminderMinutes === null || !isValidTimezone(record.timezone)) continue;
                let local;
                try {
                    local = getLocalDateTime(now, record.timezone);
                } catch {
                    continue;
                }
                if (local.minutes < reminderMinutes) continue;
                if (record.lastClaimDate === local.date) continue;
                if (remainingMs() <= 0) {
                    processed -= 1;
                    remaining = ids.length - i;
                    break;
                }

                let claimOutcome;
                try {
                    claimOutcome = await mutateState(resolved.blob, resolved.token, (state) => {
                        if (state.tombstones[id] !== undefined) {
                            return { write: false, result: { claimed: false } };
                        }
                        const current = state.subs[id];
                        if (!isPlainObject(current) || current.enabled !== true) {
                            return { write: false, result: { claimed: false } };
                        }
                        if (!isValidEndpoint(current.endpoint) || hashEndpoint(current.endpoint) !== id) {
                            return { write: false, result: { claimed: false } };
                        }
                        if (!isPlainObject(current.keys) || !isValidKey(current.keys.p256dh) || !isValidAuthKey(current.keys.auth)) {
                            return { write: false, result: { claimed: false } };
                        }
                        const currentReminderMinutes = parseReminderMinutes(current.reminderTime);
                        if (currentReminderMinutes === null || !isValidTimezone(current.timezone)) {
                            return { write: false, result: { claimed: false } };
                        }
                        let currentLocal;
                        try {
                            currentLocal = getLocalDateTime(now, current.timezone);
                        } catch {
                            return { write: false, result: { claimed: false } };
                        }
                        if (currentLocal.minutes < currentReminderMinutes) {
                            return { write: false, result: { claimed: false } };
                        }
                        if (current.lastClaimDate === currentLocal.date) {
                            return { write: false, result: { claimed: false } };
                        }
                        const previousLastClaimDate = typeof current.lastClaimDate === 'string' ? current.lastClaimDate : null;
                        current.lastClaimDate = currentLocal.date;
                        return {
                            write: true,
                            result: { claimed: true, record: current, previousLastClaimDate, claimedDate: currentLocal.date }
                        };
                    }, { nowMs: now.getTime(), shouldContinue: () => remainingMs() > 0 });
                } catch (err) {
                    if (err && err.code === 'budget_exhausted') {
                        processed -= 1;
                        remaining = ids.length - i;
                        break;
                    }
                    failed += 1;
                    continue;
                }
                if (!claimOutcome || !claimOutcome.claimed) continue;

                // Re-check the remaining budget after the claim write and clamp the send timeout.
                const remainingBeforeSend = remainingMs();
                if (remainingBeforeSend <= 0) {
                    try {
                        await mutateState(resolved.blob, resolved.token, (state) => {
                            const current = state.subs[id];
                            if (!isPlainObject(current) || current.lastClaimDate !== claimOutcome.claimedDate) {
                                return { write: false, result: false };
                            }
                            current.lastClaimDate = claimOutcome.previousLastClaimDate;
                            return { write: true, result: true };
                        }, { nowMs: now.getTime(), maxAttempts: 1 });
                    } catch {
                        // best effort; worst case the record is treated as claimed for today
                    }
                    processed -= 1;
                    remaining = ids.length - i;
                    break;
                }
                const effectiveSendTimeoutMs = Math.max(1, Math.min(sendTimeoutMs, remainingBeforeSend));
                const sendRecord = claimOutcome.record || record;
                try {
                    await sendPushNotification(webpush, vapid, sendRecord, effectiveSendTimeoutMs);
                    sent += 1;
                } catch (err) {
                    const statusCode = err && (err.statusCode || err.status);
                    if (statusCode === 404 || statusCode === 410) {
                        if (remainingMs() <= 0) {
                            failed += 1;
                            remaining = ids.length - (i + 1);
                            break;
                        }
                        try {
                            const delOutcome = await mutateState(resolved.blob, resolved.token, (state) => {
                                if (state.subs[id] === undefined) {
                                    return { write: false, result: { removed: false } };
                                }
                                delete state.subs[id];
                                return { write: true, result: { removed: true } };
                            }, { nowMs: now.getTime(), shouldContinue: () => remainingMs() > 0 });
                            if (delOutcome && delOutcome.removed) removed += 1;
                            else failed += 1;
                        } catch (err) {
                            if (err && err.code === 'budget_exhausted') {
                                failed += 1;
                                remaining = ids.length - (i + 1);
                                break;
                            }
                            failed += 1;
                        }
                    } else {
                        failed += 1;
                    }
                }
            }

            sendJson(res, 200, {
                ok: true,
                checked,
                sent,
                removed,
                failed,
                processed,
                remaining
            });
        } catch {
            sendJson(res, 500, { ok: false, error: 'internal_error' });
        }
    };
    return handler;
}

module.exports = {
    STATE_BLOB_PATH,
    STATE_VERSION,
    MAX_SUBSCRIPTIONS,
    SUBSCRIPTION_TTL_DAYS,
    SUBSCRIPTION_TTL_MS,
    TOMBSTONE_TTL_DAYS,
    TOMBSTONE_TTL_MS,
    LINEAGE_TTL_DAYS,
    LINEAGE_TTL_MS,
    PUSH_TTL_SECONDS,
    PUSH_SEND_TIMEOUT_MS,
    DISPATCH_BUDGET_MS,
    RATE_LIMIT_MAX,
    RATE_LIMIT_WINDOW_MS,
    RATE_LIMIT_RETENTION_MS,
    STATE_CAS_MAX_ATTEMPTS,
    STATE_CAS_RETRY_DELAY_MS,
    PUSH_PAYLOAD,
    isValidEndpoint,
    isValidKey,
    isValidAuthKey,
    isValidReminderTime,
    isValidTimezone,
    validateSubscribePayload,
    validateResubscribePayload,
    validateEndpointPayload,
    hashText,
    hashEndpoint,
    parseReminderMinutes,
    getLocalDateTime,
    getNow,
    isBlobNotFoundError,
    isBlobPreconditionFailedError,
    isBlobAlreadyExistsError,
    createEmptyState,
    normalizeState,
    readState,
    writeState,
    normalizeStrongEtag,
    mutateState,
    pruneExpiredState,
    withTimeout,
    loadWebPush,
    sendPushNotification,
    createPublicKeyHandler,
    createSubscribeHandler,
    createUnsubscribeHandler,
    createResubscribeHandler,
    createTestNotificationHandler,
    createDispatchHandler
};
