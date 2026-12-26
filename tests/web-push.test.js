const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const push = require(path.join(ROOT, 'lib/push.js'));
const vercelBlob = require('@vercel/blob');

console.log('--- Starting Web Push Test Suite (single CAS state blob, rate limits, tombstones/lineage, dispatch, SW, client flows & privacy) ---');

const ENDPOINT_A = 'https://fcm.googleapis.com/fcm/send/sub-a';
const ENDPOINT_B = 'https://updates.push.services.mozilla.com/wpush/v2/sub-b';
const ENDPOINT_C = 'https://web.push.apple.com/sub-c';
const ENDPOINT_D = 'https://wns2-am3p.notify.windows.com/w/?token=sub-d';
const ENDPOINT_E = 'https://fcm.googleapis.com/fcm/send/sub-e';
const VALID_EXPIRATION = Date.parse('2027-06-01T00:00:00.000Z');
const VAPID_ENV = {
    VAPID_PUBLIC_KEY: 'unit-test-vapid-public-key',
    VAPID_PRIVATE_KEY: 'unit-test-vapid-private-key',
    VAPID_SUBJECT: 'mailto:unit-test@example.test',
    PUSH_DISPATCH_SECRET: 'unit-test-dispatch-secret',
    BLOB_READ_WRITE_TOKEN: 'unit-test-blob-token'
};
const AUTH_HEADER = { Authorization: `Bearer ${VAPID_ENV.PUSH_DISPATCH_SECRET}` };
const NOW = new Date('2026-12-16T10:00:00.000Z'); // 17:00 Asia/Bangkok, 05:00 America/New_York

function makeP256dh(seed = 7) {
    const buf = Buffer.alloc(65);
    buf[0] = 0x04;
    buf[1] = seed;
    for (let i = 2; i < buf.length; i++) buf[i] = (seed + i) % 256;
    return buf.toString('base64url');
}

function makeAuth(seed = 9) {
    const buf = Buffer.alloc(16);
    for (let i = 0; i < buf.length; i++) buf[i] = (seed + i) % 256;
    return buf.toString('base64url');
}

function makeSubscription(endpoint = ENDPOINT_A, overrides = {}) {
    return {
        endpoint,
        expirationTime: null,
        keys: { p256dh: makeP256dh(), auth: makeAuth() },
        ...overrides
    };
}

function makeSubscribeBody(endpoint = ENDPOINT_A, overrides = {}) {
    return {
        subscription: makeSubscription(endpoint),
        reminderTime: '17:00',
        timezone: 'Asia/Bangkok',
        enabled: true,
        ...overrides
    };
}

function makeRecord(endpoint = ENDPOINT_A, overrides = {}) {
    const sub = makeSubscription(endpoint);
    return {
        endpoint,
        expirationTime: null,
        keys: sub.keys,
        reminderTime: '17:00',
        timezone: 'Asia/Bangkok',
        enabled: true,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
        lastClaimDate: null,
        ...overrides
    };
}

function freshEnv(overrides = {}) {
    return { ...VAPID_ENV, ...overrides };
}

function fullState(partial = {}) {
    return { version: 1, subs: {}, tombstones: {}, lineage: {}, rateLimits: {}, ...partial };
}

function stateFromRecords(...records) {
    const subs = {};
    for (const record of records) subs[push.hashEndpoint(record.endpoint)] = record;
    return fullState({ subs });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Fake @vercel/blob SDK matching the real 2.9.0 surface + production observations used by lib/push.js:
// get() returns null on missing, otherwise { statusCode, stream, headers, blob: { etag, ... } } where the ETag is
//   the WEAK content-hash form W/"<sha256(body)>" (both headers.etag and blob.etag);
// put() returns a STRONG ETag "<sha256(body)>", accepts ifMatch only in strong form (weak W/... throws the real
//   BlobPreconditionFailedError like Vercel Blob's 412), supports allowOverwrite/addRandomSuffix and throws real SDK
//   error classes; del() throws real BlobNotFoundError when missing.
function strongEtagForBody(body) {
    return `"${crypto.createHash('sha256').update(String(body)).digest('hex')}"`;
}

function weakEtagForStrong(strongEtag) {
    return `W/${String(strongEtag).replace(/^W\//i, '')}`;
}

function isWeakEtag(value) {
    return /^W\//i.test(String(value || ''));
}

function createFakeSdkBlob() {
    const files = new Map();
    const calls = { get: [], put: [], del: [] };
    const hooks = {};

    function makeFile(body, etag) {
        const text = String(body);
        return {
            body: text,
            etag: etag ? String(etag).replace(/^W\//i, '') : strongEtagForBody(text),
            access: 'private',
            contentType: 'application/json'
        };
    }

    function seedRaw(body, etag) {
        const file = makeFile(body, etag);
        files.set(push.STATE_BLOB_PATH, file);
        return file.etag;
    }

    const api = {
        async get(pathname, options = {}) {
            calls.get.push({ pathname, options });
            if (options.access !== 'private') throw new Error('fake get requires private access in tests');
            const file = files.get(pathname);
            let result = null;
            if (file) {
                const weakEtag = weakEtagForStrong(file.etag);
                result = {
                    statusCode: 200,
                    stream: new Response(file.body).body,
                    headers: new Headers({ etag: weakEtag, 'content-type': file.contentType }),
                    blob: {
                        url: `https://fake.private.blob.vercel-storage.com/${pathname}`,
                        downloadUrl: `https://fake.private.blob.vercel-storage.com/${pathname}?download=1`,
                        pathname,
                        contentType: file.contentType,
                        contentDisposition: 'inline',
                        cacheControl: 'private, max-age=0',
                        size: file.body.length,
                        uploadedAt: new Date('2026-12-16T00:00:00.000Z'),
                        etag: weakEtag
                    }
                };
            }
            if (hooks.get) {
                const override = await hooks.get(pathname, options, result, files);
                if (override !== undefined) return override;
            }
            return result;
        },
        async put(pathname, body, options = {}) {
            calls.put.push({ pathname, body, options: { ...options } });
            if (hooks.put) {
                const override = await hooks.put(pathname, body, options, files);
                if (override !== undefined) return override;
            }
            if (options.access !== 'private') throw new Error('fake put requires private access in tests');
            const text = typeof body === 'string' ? body : String(body);
            const existing = files.get(pathname);
            if (options.ifMatch !== undefined) {
                if (options.allowOverwrite === false) {
                    throw new vercelBlob.BlobError('ifMatch and allowOverwrite: false are contradictory. ifMatch is used for conditional overwrites, which requires allowOverwrite to be true.');
                }
                // Real Vercel Blob: If-Match requires a strong ETag; weak W/"..." yields 412 precondition_failed.
                if (isWeakEtag(options.ifMatch) || !existing || existing.etag !== options.ifMatch) {
                    throw new vercelBlob.BlobPreconditionFailedError();
                }
            } else if (existing && options.allowOverwrite !== true) {
                throw new vercelBlob.BlobError('Vercel Blob: This blob already exists, use allowOverwrite: true to overwrite it.');
            }
            const etag = strongEtagForBody(text);
            files.set(pathname, {
                body: text,
                etag,
                access: options.access,
                contentType: options.contentType || 'application/octet-stream'
            });
            return {
                url: `https://fake.private.blob.vercel-storage.com/${pathname}`,
                downloadUrl: `https://fake.private.blob.vercel-storage.com/${pathname}?download=1`,
                pathname,
                contentType: options.contentType || 'application/octet-stream',
                contentDisposition: 'inline',
                etag
            };
        },
        async del(pathname, options = {}) {
            calls.del.push({ pathname, options });
            if (hooks.del) {
                const override = await hooks.del(pathname, options, files);
                if (override !== undefined) return override;
            }
            const existing = files.get(pathname);
            if (!existing) throw new vercelBlob.BlobNotFoundError();
            if (options.ifMatch !== undefined) {
                if (isWeakEtag(options.ifMatch) || existing.etag !== options.ifMatch) {
                    throw new vercelBlob.BlobPreconditionFailedError();
                }
            }
            files.delete(pathname);
        }
    };

    return {
        api,
        files,
        calls,
        hooks,
        seedState(state) {
            return seedRaw(JSON.stringify(state));
        },
        seedRaw,
        readState() {
            const file = files.get(push.STATE_BLOB_PATH);
            return file ? JSON.parse(file.body) : null;
        },
        readRaw() {
            const file = files.get(push.STATE_BLOB_PATH);
            return file ? file.body : null;
        },
        getEtag() {
            const file = files.get(push.STATE_BLOB_PATH);
            return file ? file.etag : null;
        },
        getWeakEtag() {
            const file = files.get(push.STATE_BLOB_PATH);
            return file ? weakEtagForStrong(file.etag) : null;
        },
        stateWrites() {
            return calls.put.filter((call) => call.pathname === push.STATE_BLOB_PATH);
        }
    };
}

function makeFake(initialState) {
    const fake = createFakeSdkBlob();
    if (initialState) fake.seedState(initialState);
    return fake;
}

function handlerArgs(fake, extra = {}) {
    return { blob: fake.api, env: freshEnv(), now: () => NOW, ...extra };
}

function makeWebpush(behavior = {}) {
    const calls = [];
    const sendNotification = async (subscription, payload, options) => {
        calls.push({ subscription, payload, options });
        if (behavior.hang) return new Promise(() => {});
        if (behavior.handler) return behavior.handler(subscription, payload, options, calls.length);
        if (behavior.error) throw behavior.error;
    };
    return { calls, sendNotification };
}

function makePushError(statusCode) {
    const err = new Error(`push failed ${statusCode}`);
    err.statusCode = statusCode;
    return err;
}

function createResponse() {
    const res = { statusCode: 200, headers: {}, body: '' };
    res.setHeader = (key, value) => { res.headers[key.toLowerCase()] = value; };
    res.status = (code) => { res.statusCode = code; return res; };
    res.json = (payload) => { res.body = JSON.stringify(payload); return res; };
    res.end = (chunk) => { if (chunk !== undefined) res.body = String(chunk); return res; };
    return res;
}

let __testIpCounter = 0;
function nextTestIp() {
    __testIpCounter += 1;
    return '198.18.' + (Math.floor(__testIpCounter / 250) % 250) + '.' + (__testIpCounter % 250);
}

async function invoke(handler, req = {}) {
    const res = createResponse();
    const headers = Object.assign({}, req.headers || {});
    const hasExplicitIp = Object.keys(headers).some((key) => {
        const lower = key.toLowerCase();
        return lower === 'x-forwarded-for' || lower === 'x-real-ip';
    });
    if (!hasExplicitIp && !req.noDefaultIp) {
        headers['x-forwarded-for'] = nextTestIp();
    }
    const input = {
        method: req.method || 'POST',
        headers,
        body: req.body,
        socket: req.socket
    };
    await handler(input, res);
    let json = null;
    try { json = JSON.parse(res.body); } catch (err) { json = null; }
    return { status: res.statusCode, headers: res.headers, body: res.body, json };
}

async function runMain() {
    // ------------------------------------------------------------------
    // 1. Validation, SSRF allowlist, key bytes, expiration, reminder/timezone
    // ------------------------------------------------------------------
    {
        const valid = push.validateSubscribePayload(makeSubscribeBody(ENDPOINT_A), NOW);
        assert.equal(valid.ok, true);
        assert.equal(valid.value.subscription.endpoint, ENDPOINT_A);
        assert.equal(valid.value.subscription.expirationTime, null);
        assert.equal(valid.value.enabled, true);

        const validNoEnabled = makeSubscribeBody(ENDPOINT_B);
        delete validNoEnabled.enabled;
        assert.equal(push.validateSubscribePayload(validNoEnabled, NOW).ok, true);

        const validFutureExpiration = makeSubscribeBody(ENDPOINT_C, {
            subscription: makeSubscription(ENDPOINT_C, { expirationTime: VALID_EXPIRATION })
        });
        assert.equal(push.validateSubscribePayload(validFutureExpiration, NOW).ok, true);
        assert.equal(push.validateSubscribePayload(validFutureExpiration, NOW).value.subscription.expirationTime, VALID_EXPIRATION);

        const allowed = [
            ENDPOINT_A,
            ENDPOINT_B,
            ENDPOINT_C,
            ENDPOINT_D,
            'https://wns2-bl2p.notify.windows.com/w/?token=x',
            'https://fcm.googleapis.com:443/fcm/send/x',
            'https://x.push.apple.com/sub-x',
            'https://web.push.apple.com/sub-web'
        ];
        for (const endpoint of allowed) {
            assert.equal(push.isValidEndpoint(endpoint), true, `allowlisted endpoint must pass: ${endpoint}`);
        }
        const rejected = [
            'http://fcm.googleapis.com/fcm/send/x',
            'https://user:pass@fcm.googleapis.com/fcm/send/x',
            'https://user@fcm.googleapis.com/fcm/send/x',
            'https://fcm.googleapis.com:8443/fcm/send/x',
            'https://evil.example/fcm/send/x',
            'https://fcm.googleapis.com.evil.example/x',
            'https://fcm.googleapis.com@evil.example/x',
            'https://127.0.0.1/x',
            'https://[::1]/x',
            'https://169.254.169.254/latest/meta-data/',
            'https://10.0.0.5/x',
            'https://localhost/x',
            'https://notify.windows.com/x',
            'https://evil.notify.windows.com.attacker.example/x',
            'https://web.push.apple.com.evil.example/x',
            'https://push.apple.com.evil.example/x',
            'https://evilpush.apple.com/x',
            'https://notpush.apple.com/x',
            'https://push.apple.com/x',
            'https://.push.apple.com/x',
            ' https://fcm.googleapis.com/x',
            'https://fcm.googleapis.com/x ',
            '',
            'not-a-url'
        ];
        for (const endpoint of rejected) {
            assert.equal(push.isValidEndpoint(endpoint), false, `endpoint must be rejected: ${endpoint}`);
            assert.equal(push.validateSubscribePayload(makeSubscribeBody(ENDPOINT_A, { subscription: makeSubscription(endpoint) }), NOW).ok, false);
        }

        const validKeys = { p256dh: makeP256dh(), auth: makeAuth() };
        assert.equal(push.isValidKey(validKeys.p256dh), true);
        assert.equal(push.isValidAuthKey(validKeys.auth), true);
        const wrongPrefix = Buffer.alloc(65, 1); wrongPrefix[0] = 0x02;
        const shortKey = Buffer.alloc(64); shortKey[0] = 0x04;
        const longKey = Buffer.alloc(66); longKey[0] = 0x04;
        for (const p256dh of [wrongPrefix.toString('base64url'), shortKey.toString('base64url'), longKey.toString('base64url'), 'not base64!', '', null, 'a'.repeat(600)]) {
            assert.equal(push.isValidKey(p256dh), false);
            const body = makeSubscribeBody(ENDPOINT_A, { subscription: { endpoint: ENDPOINT_A, expirationTime: null, keys: { ...validKeys, p256dh } } });
            assert.equal(push.validateSubscribePayload(body, NOW).ok, false, 'invalid p256dh must be rejected');
        }
        for (const auth of [Buffer.alloc(15).toString('base64url'), Buffer.alloc(17).toString('base64url'), 'bad base64!', '', null]) {
            assert.equal(push.isValidAuthKey(auth), false);
            const body = makeSubscribeBody(ENDPOINT_A, { subscription: { endpoint: ENDPOINT_A, expirationTime: null, keys: { ...validKeys, auth } } });
            assert.equal(push.validateSubscribePayload(body, NOW).ok, false, 'invalid auth must be rejected');
        }
        for (const keys of [null, undefined, {}, { p256dh: validKeys.p256dh }, { auth: validKeys.auth }]) {
            const body = { subscription: { endpoint: ENDPOINT_A, expirationTime: null, keys } };
            assert.equal(push.validateSubscribePayload(body, NOW).ok, false, `invalid key material must be rejected`);
        }

        for (const enabled of [false, null, 'true', 1, 0]) {
            const body = makeSubscribeBody(ENDPOINT_A, { enabled });
            assert.equal(push.validateSubscribePayload(body, NOW).ok, false, `enabled=${String(enabled)} must be rejected`);
        }

        for (const expirationTime of [NOW.getTime() - 1, NOW.getTime(), 0, -1, 'soon', {}, true]) {
            const body = makeSubscribeBody(ENDPOINT_A, { subscription: { endpoint: ENDPOINT_A, expirationTime, keys: validKeys } });
            assert.equal(push.validateSubscribePayload(body, NOW).ok, false, `expirationTime=${String(expirationTime)} must be rejected`);
        }
        assert.equal(push.validateSubscribePayload(makeSubscribeBody(ENDPOINT_A, { subscription: { endpoint: ENDPOINT_A, keys: validKeys } }), NOW).ok, true);

        for (const reminderTime of ['24:00', '9:00', '09:60', '', 'ab:cd', null, 900, '09:00:00']) {
            assert.equal(push.validateSubscribePayload(makeSubscribeBody(ENDPOINT_A, { reminderTime }), NOW).ok, false);
        }
        for (const timezone of ['', 'Not/AZone', null, 7, 'A'.repeat(120)]) {
            assert.equal(push.validateSubscribePayload(makeSubscribeBody(ENDPOINT_A, { timezone }), NOW).ok, false);
        }
        assert.equal(push.validateResubscribePayload({ oldEndpoint: ENDPOINT_A, subscription: makeSubscription(ENDPOINT_B) }, NOW).ok, true);
        assert.equal(push.validateResubscribePayload({ oldEndpoint: 'https://127.0.0.1/x', subscription: makeSubscription(ENDPOINT_B) }, NOW).ok, false);
        assert.equal(push.validateResubscribePayload({ oldEndpoint: ENDPOINT_A, subscription: makeSubscription('https://evil.example/x') }, NOW).ok, false);
        assert.equal(push.validateResubscribePayload(null, NOW).ok, false);
        assert.equal(push.validateEndpointPayload({ endpoint: ENDPOINT_A }).ok, true);
        assert.equal(push.validateEndpointPayload({ endpoint: 'javascript:alert(1)' }).ok, false);
        console.log('OK endpoint SSRF allowlist, key byte validation, expiration, enabled flag and reminder/timezone validation verified');
    }

    // ------------------------------------------------------------------
    // 2. Public key handler
    // ------------------------------------------------------------------
    {
        const ok = await invoke(push.createPublicKeyHandler({ env: freshEnv() }), { method: 'GET' });
        assert.equal(ok.status, 200);
        assert.deepEqual(ok.json, { ok: true, publicKey: VAPID_ENV.VAPID_PUBLIC_KEY });
        const missing = await invoke(push.createPublicKeyHandler({ env: freshEnv({ VAPID_PUBLIC_KEY: '' }) }), { method: 'GET' });
        assert.equal(missing.status, 503);
        assert.deepEqual(missing.json, { ok: false, error: 'not_configured' });
        const wrong = await invoke(push.createPublicKeyHandler({ env: freshEnv() }), { method: 'POST' });
        assert.equal(wrong.status, 405);
        assert.equal(wrong.headers.allow, 'GET');
        console.log('OK public-key handler (GET 200, missing env 503, wrong method 405) verified');
    }

    // ------------------------------------------------------------------
    // 2b. Real Node http.ServerResponse (raw statusCode/setHeader/end, no status()/json())
    //     Every handler must transmit the real HTTP status, JSON body and Allow/Retry-After headers.
    // ------------------------------------------------------------------
    {
        const idA = push.hashEndpoint(ENDPOINT_A);
        const idB = push.hashEndpoint(ENDPOINT_B);
        const rawFake = makeFake(fullState({
            subs: { [idA]: makeRecord(ENDPOINT_A), [idB]: makeRecord(ENDPOINT_B) },
            tombstones: { [push.hashEndpoint(ENDPOINT_C)]: '2026-12-10T00:00:00.000Z' }
        }));
        const rawHandlerOptions = { blob: rawFake.api, env: freshEnv(), now: () => NOW };
        const rawWebpush = makeWebpush();
        const routes = {
            '/api/push/public-key': push.createPublicKeyHandler({ env: freshEnv() }),
            '/api/push/dispatch': push.createDispatchHandler({ ...rawHandlerOptions, webpush: rawWebpush }),
            '/api/push/dispatch-noconfig': push.createDispatchHandler({
                ...rawHandlerOptions, webpush: rawWebpush, env: freshEnv({ PUSH_DISPATCH_SECRET: '' })
            }),
            '/api/push/subscribe': push.createSubscribeHandler(rawHandlerOptions),
            '/api/push/unsubscribe': push.createUnsubscribeHandler(rawHandlerOptions),
            '/api/push/resubscribe': push.createResubscribeHandler(rawHandlerOptions),
            '/api/push/test': push.createTestNotificationHandler({ ...rawHandlerOptions, webpush: rawWebpush })
        };
        const server = http.createServer((req, res) => {
            // Pass the raw Node IncomingMessage/ServerResponse straight to the handler
            // (no req.body helper, no pre-collected body) to mirror Vercel's raw Node runtime.
            const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
            const handler = routes[pathname];
            if (!handler) {
                res.statusCode = 404;
                res.end('not found');
                return;
            }
            Promise.resolve(handler(req, res)).catch(() => {
                if (!res.headersSent) res.statusCode = 500;
                res.end();
            });
        });
        const rawRequest = (port, method, pathname, options = {}) => new Promise((resolve, reject) => {
            const payload = options.body === undefined ? null
                : (typeof options.body === 'string' ? options.body : JSON.stringify(options.body));
            const headers = { ...(options.headers || {}) };
            if (payload !== null) {
                headers['content-type'] = 'application/json';
                headers['content-length'] = String(Buffer.byteLength(payload));
            }
            const req = http.request({ host: '127.0.0.1', port, method, path: pathname, headers }, (res) => {
                let data = '';
                res.setEncoding('utf8');
                res.on('data', (chunk) => { data += chunk; });
                res.on('end', () => {
                    let json = null;
                    try { json = JSON.parse(data); } catch { json = null; }
                    resolve({ status: res.statusCode, headers: res.headers, body: data, json });
                });
            });
            req.on('error', reject);
            if (payload !== null) req.write(payload);
            req.end();
        });
        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
        const port = server.address().port;
        try {
            const pkGet = await rawRequest(port, 'GET', '/api/push/public-key');
            assert.equal(pkGet.status, 200);
            assert.deepEqual(pkGet.json, { ok: true, publicKey: VAPID_ENV.VAPID_PUBLIC_KEY });
            assert.match(pkGet.headers['content-type'], /application\/json/);

            // Raw ServerResponse on public-key POST: must be HTTP 405 with Allow: GET (not 200).
            const pkPost = await rawRequest(port, 'POST', '/api/push/public-key');
            assert.equal(pkPost.status, 405, 'raw http.ServerResponse must transmit 405, not default 200');
            assert.equal(pkPost.headers.allow, 'GET');
            assert.equal(pkPost.headers['cache-control'], 'no-store');
            assert.deepEqual(pkPost.json, { ok: false, error: 'method_not_allowed' });

            // Raw ServerResponse on dispatch wrong/missing Bearer: must be HTTP 401 (not 200).
            const noAuth = await rawRequest(port, 'POST', '/api/push/dispatch');
            assert.equal(noAuth.status, 401);
            assert.deepEqual(noAuth.json, { ok: false, error: 'unauthorized' });
            const badAuth = await rawRequest(port, 'POST', '/api/push/dispatch', { headers: { Authorization: 'Bearer wrong' } });
            assert.equal(badAuth.status, 401);
            assert.deepEqual(badAuth.json, { ok: false, error: 'unauthorized' });
            const goodAuth = await rawRequest(port, 'POST', '/api/push/dispatch', { headers: AUTH_HEADER });
            assert.equal(goodAuth.status, 200);
            assert.deepEqual(goodAuth.json, { ok: true, checked: 2, sent: 2, removed: 0, failed: 0, processed: 2, remaining: 0 });

            const dispatchNoConfig = await rawRequest(port, 'POST', '/api/push/dispatch-noconfig', { headers: AUTH_HEADER });
            assert.equal(dispatchNoConfig.status, 503);
            assert.deepEqual(dispatchNoConfig.json, { ok: false, error: 'not_configured' });

            const invalidBody = await rawRequest(port, 'POST', '/api/push/subscribe', { body: 'x' });
            assert.equal(invalidBody.status, 400);
            assert.deepEqual(invalidBody.json, { ok: false, error: 'invalid_body' });
            const invalidSub = await rawRequest(port, 'POST', '/api/push/subscribe', {
                body: makeSubscribeBody(ENDPOINT_E, { enabled: false })
            });
            assert.equal(invalidSub.status, 400);
            assert.deepEqual(invalidSub.json, { ok: false, error: 'invalid_subscription' });

            // Raw IncomingMessage (req.body undefined) with valid/invalid/oversized/empty bodies for every JSON endpoint.
            const noBody = await rawRequest(port, 'POST', '/api/push/subscribe');
            assert.equal(noBody.status, 400, 'raw request without body must be 400 invalid_body');
            assert.deepEqual(noBody.json, { ok: false, error: 'invalid_body' });
            const tooLarge = await rawRequest(port, 'POST', '/api/push/subscribe', { body: 'x'.repeat(9000) });
            assert.equal(tooLarge.status, 400, 'raw oversized body must stop reading and return 400');
            assert.deepEqual(tooLarge.json, { ok: false, error: 'invalid_body' });
            const rawNewEndpoint = 'https://fcm.googleapis.com/fcm/send/raw-new';
            const validRawSubscribe = await rawRequest(port, 'POST', '/api/push/subscribe', {
                body: makeSubscribeBody(rawNewEndpoint, { reminderTime: '09:00', timezone: 'Asia/Bangkok' })
            });
            assert.equal(validRawSubscribe.status, 200, 'raw IncomingMessage JSON subscribe must work without req.body helper');
            assert.deepEqual(validRawSubscribe.json, { ok: true });
            assert.ok(rawFake.readState().subs[push.hashEndpoint(rawNewEndpoint)], 'raw subscribe must persist record');

            // req.body lazy getter that throws (malformed JSON helper) must become 400 invalid_body, not 500.
            let getterTouched = 0;
            const throwingReq = {
                method: 'POST',
                headers: { 'x-forwarded-for': '198.51.100.77' },
                get body() {
                    getterTouched += 1;
                    throw new SyntaxError('Unexpected token in JSON');
                }
            };
            const throwingRes = createResponse();
            await push.createSubscribeHandler(rawHandlerOptions)(throwingReq, throwingRes);
            assert.equal(getterTouched, 1);
            assert.equal(throwingRes.statusCode, 400, 'req.body getter throw must be 400, not 500');
            assert.deepEqual(JSON.parse(throwingRes.body), { ok: false, error: 'invalid_body' });

            // Aborted/errored request stream must resolve 400 quickly without hanging.
            for (const eventName of ['aborted', 'error']) {
                const streamReq = new EventEmitter();
                streamReq.method = 'POST';
                streamReq.headers = { 'x-forwarded-for': `198.51.100.${eventName === 'aborted' ? 78 : 79}` };
                streamReq.resume = () => {};
                streamReq.destroyed = false;
                streamReq.readableEnded = false;
                const streamRes = createResponse();
                const pending = push.createSubscribeHandler(rawHandlerOptions)(streamReq, streamRes);
                setTimeout(() => streamReq.emit(eventName, new Error('stream failed')), 5);
                await Promise.race([
                    pending,
                    new Promise((_, reject) => setTimeout(() => reject(new Error(`handler hung on stream ${eventName}`)), 500))
                ]);
                assert.equal(streamRes.statusCode, 400, `stream ${eventName} must map to 400 invalid_body`);
                assert.deepEqual(JSON.parse(streamRes.body), { ok: false, error: 'invalid_body' });
            }

            const testMissing = await rawRequest(port, 'POST', '/api/push/test', { body: { endpoint: ENDPOINT_E } });
            assert.equal(testMissing.status, 404);
            assert.deepEqual(testMissing.json, { ok: false, error: 'not_found' });

            const conflict = await rawRequest(port, 'POST', '/api/push/resubscribe', {
                body: { oldEndpoint: ENDPOINT_A, subscription: makeSubscription(ENDPOINT_B) }
            });
            assert.equal(conflict.status, 409);
            assert.deepEqual(conflict.json, { ok: false, error: 'conflict' });

            const tombstoned = await rawRequest(port, 'POST', '/api/push/resubscribe', {
                body: { oldEndpoint: ENDPOINT_C, subscription: makeSubscription(ENDPOINT_D) }
            });
            assert.equal(tombstoned.status, 410);
            assert.deepEqual(tombstoned.json, { ok: false, error: 'unsubscribed' });

            const rateHeaders = { 'x-forwarded-for': '198.51.100.9' };
            for (let i = 0; i < 10; i++) {
                const okUnsub = await rawRequest(port, 'POST', '/api/push/unsubscribe', {
                    headers: rateHeaders, body: { endpoint: ENDPOINT_A }
                });
                assert.equal(okUnsub.status, 200);
                assert.deepEqual(okUnsub.json, { ok: true });
            }
            const limited = await rawRequest(port, 'POST', '/api/push/unsubscribe', {
                headers: rateHeaders, body: { endpoint: ENDPOINT_A }
            });
            assert.equal(limited.status, 429, 'raw http.ServerResponse must transmit 429');
            assert.equal(limited.headers['retry-after'], '60');
            assert.deepEqual(limited.json, { ok: false, error: 'rate_limited' });
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
        console.log('OK raw Node http.ServerResponse statuses 200/400/401/404/405/409/410/429/503 + raw IncomingMessage JSON parsing (subscribe/unsubscribe/resubscribe/test, malformed, getter-throw, empty, oversized, aborted/errored stream) + JSON bodies/Allow/Retry-After verified through real HTTP server');
    }

    // ------------------------------------------------------------------
    // 3. Single-state read/write/CAS (real @vercel/blob shapes + error classes)
    // ------------------------------------------------------------------
    {
        // Real SDK error classes have name "Error" and real messages.
        const pErr = new vercelBlob.BlobPreconditionFailedError();
        const nErr = new vercelBlob.BlobNotFoundError();
        assert.equal(pErr.name, 'Error');
        assert.match(pErr.message, /precondition failed|etag mismatch/i);
        assert.equal(nErr.name, 'Error');
        assert.match(nErr.message, /requested blob does not exist/i);
        assert.equal(push.isBlobPreconditionFailedError(pErr), true);
        assert.equal(push.isBlobNotFoundError(nErr), true);
        const already = new vercelBlob.BlobError('Vercel Blob: This blob already exists, use allowOverwrite: true to overwrite it.');
        assert.equal(push.isBlobAlreadyExistsError(already), true);

        // Missing blob returns null from real get() -> empty state, no etag.
        const fake = makeFake();
        const empty = await push.readState(fake.api, VAPID_ENV.BLOB_READ_WRITE_TOKEN);
        assert.deepEqual(empty.state, push.createEmptyState());
        assert.equal(empty.etag, null);
        assert.equal(fake.files.size, 0);

        // BlobNotFoundError thrown by get also maps to empty state.
        fake.hooks.get = () => { throw new vercelBlob.BlobNotFoundError(); };
        const notFoundRead = await push.readState(fake.api, VAPID_ENV.BLOB_READ_WRITE_TOKEN);
        assert.equal(notFoundRead.etag, null);
        delete fake.hooks.get;

        // First mutation creates with allowOverwrite:false + addRandomSuffix:false + private, no ifMatch.
        const first = await push.mutateState(fake.api, VAPID_ENV.BLOB_READ_WRITE_TOKEN, (state) => {
            state.subs[push.hashEndpoint(ENDPOINT_A)] = makeRecord(ENDPOINT_A);
            return { write: true, result: 'created' };
        }, { nowMs: NOW.getTime() });
        assert.equal(first, 'created');
        const put1 = fake.stateWrites()[0];
        assert.equal(put1.options.ifMatch, undefined);
        assert.equal(put1.options.allowOverwrite, false);
        assert.equal(put1.options.addRandomSuffix, false);
        assert.equal(put1.options.access, 'private');
        assert.equal(put1.options.token, VAPID_ENV.BLOB_READ_WRITE_TOKEN);
        const etag1 = fake.getEtag();
        assert.ok(etag1 && etag1.length > 0);
        assert.ok(fake.calls.get.every((c) => c.pathname === push.STATE_BLOB_PATH));

        // Second mutation sends ifMatch with previous etag and rotates etag.
        await push.mutateState(fake.api, VAPID_ENV.BLOB_READ_WRITE_TOKEN, (state) => {
            state.subs[push.hashEndpoint(ENDPOINT_A)].reminderTime = '18:00';
            return { write: true, result: true };
        }, { nowMs: NOW.getTime() });
        const put2 = fake.stateWrites()[1];
        assert.equal(put2.options.ifMatch, etag1);
        assert.equal(/^W\//i.test(put2.options.ifMatch), false, 'ifMatch must be sent as strong ETag, not weak W/ form');
        assert.equal(put2.options.allowOverwrite, true);
        assert.notEqual(fake.getEtag(), etag1);
        assert.equal(fake.readState().subs[push.hashEndpoint(ENDPOINT_A)].reminderTime, '18:00');

        // ETag must come from result.blob.etag (headers may be empty); missing etag fails closed.
        fake.hooks.get = () => ({
            statusCode: 200,
            stream: new Response(JSON.stringify(fullState())).body,
            headers: new Headers(),
            blob: { etag: '"from-blob-etag"' }
        });
        const fromBlob = await push.readState(fake.api, VAPID_ENV.BLOB_READ_WRITE_TOKEN);
        assert.equal(fromBlob.etag, '"from-blob-etag"');
        fake.hooks.get = () => ({
            statusCode: 200,
            stream: new Response(JSON.stringify(fullState())).body,
            headers: new Headers(),
            blob: {}
        });
        await assert.rejects(() => push.readState(fake.api, VAPID_ENV.BLOB_READ_WRITE_TOKEN), /missing_state_etag|missing_state_body|invalid/);
        const putCountBefore = fake.stateWrites().length;
        let failOutcome;
        try {
            await push.mutateState(fake.api, VAPID_ENV.BLOB_READ_WRITE_TOKEN, (state) => {
                state.tombstones.test = NOW.toISOString();
                return { write: true, result: 1 };
            }, { nowMs: NOW.getTime() });
        } catch (err) {
            failOutcome = err;
        }
        assert.ok(failOutcome, 'mutate must fail closed when existing blob has no etag');
        assert.equal(fake.stateWrites().length, putCountBefore, 'no unconditional write when etag missing');
        delete fake.hooks.get;

        // CAS conflict from stale etag or already-exists (fresh create race) retries with fresh etag.
        const fakeCas = makeFake(fullState());
        let conflictOnce = true;
        let mutatorRuns = 0;
        fakeCas.hooks.put = async (pathname, body, opts, files) => {
            if (pathname === push.STATE_BLOB_PATH && conflictOnce) {
                conflictOnce = false;
                const file = files.get(pathname);
                file.etag = '"winner-etag"';
                file.body = JSON.stringify(fullState({ subs: { [push.hashEndpoint(ENDPOINT_E)]: makeRecord(ENDPOINT_E) } }));
                throw new vercelBlob.BlobPreconditionFailedError();
            }
            return undefined;
        };
        const casResult = await push.mutateState(fakeCas.api, VAPID_ENV.BLOB_READ_WRITE_TOKEN, (state) => {
            mutatorRuns += 1;
            state.subs[push.hashEndpoint(ENDPOINT_A)] = makeRecord(ENDPOINT_A);
            return { write: true, result: mutatorRuns };
        }, { nowMs: NOW.getTime(), retryDelayMs: 0 });
        assert.equal(casResult, 2, 'mutator must rerun on fresh state after CAS conflict');
        assert.equal(fakeCas.stateWrites()[1].options.ifMatch, '"winner-etag"');
        assert.ok(fakeCas.readState().subs[push.hashEndpoint(ENDPOINT_A)]);
        assert.ok(fakeCas.readState().subs[push.hashEndpoint(ENDPOINT_E)], 'winning state must be preserved');

        // Fresh-create race: state absent for both create attempts; loser gets already-exists and retries with ifMatch.
        const fakeRace = makeFake();
        let raceOnce = true;
        let raceRuns = 0;
        fakeRace.hooks.put = async (pathname, body, opts, files) => {
            if (pathname === push.STATE_BLOB_PATH && raceOnce) {
                raceOnce = false;
                files.set(pathname, {
                    body: JSON.stringify(fullState({ subs: { [push.hashEndpoint(ENDPOINT_E)]: makeRecord(ENDPOINT_E) } })),
                    etag: '"race-winner"',
                    access: 'private',
                    contentType: 'application/json'
                });
                throw new vercelBlob.BlobError('Vercel Blob: This blob already exists, use allowOverwrite: true to overwrite it.');
            }
            return undefined;
        };
        const raceResult = await push.mutateState(fakeRace.api, VAPID_ENV.BLOB_READ_WRITE_TOKEN, (state) => {
            raceRuns += 1;
            state.subs[push.hashEndpoint(ENDPOINT_A)] = makeRecord(ENDPOINT_A);
            return { write: true, result: raceRuns };
        }, { nowMs: NOW.getTime(), retryDelayMs: 0 });
        assert.equal(raceResult, 2);
        const raceWrites = fakeRace.stateWrites();
        assert.equal(raceWrites[0].options.ifMatch, undefined);
        assert.equal(raceWrites[1].options.ifMatch, '"race-winner"');
        assert.ok(fakeRace.readState().subs[push.hashEndpoint(ENDPOINT_E)]);

        // Default retry delay uses short exponential backoff + jitter and still succeeds.
        const jitterFake = makeFake(fullState());
        let jitterConflictOnce = true;
        jitterFake.hooks.put = async () => {
            if (jitterConflictOnce) {
                jitterConflictOnce = false;
                throw new vercelBlob.BlobPreconditionFailedError();
            }
            return undefined;
        };
        const jitterStart = Date.now();
        const jitterResult = await push.mutateState(jitterFake.api, VAPID_ENV.BLOB_READ_WRITE_TOKEN, (state) => {
            state.tombstones.jitter = NOW.toISOString();
            return { write: true, result: 'jitter-ok' };
        }, { nowMs: NOW.getTime() });
        const jitterElapsed = Date.now() - jitterStart;
        assert.equal(jitterResult, 'jitter-ok');
        assert.ok(jitterElapsed >= 10 && jitterElapsed < 1500, `default retry backoff must wait briefly (elapsed ${jitterElapsed}ms)`);

        // Exhausted conflicts -> state_conflict (handlers return 503 busy).
        const fakeBusy = makeFake(stateFromRecords(makeRecord(ENDPOINT_A)));
        fakeBusy.hooks.put = () => { throw new vercelBlob.BlobPreconditionFailedError(); };
        await assert.rejects(
            () => push.mutateState(fakeBusy.api, VAPID_ENV.BLOB_READ_WRITE_TOKEN, (state) => {
                state.tombstones.x = NOW.toISOString();
                return { write: true, result: 1 };
            }, { nowMs: NOW.getTime(), retryDelayMs: 0 }),
            (err) => err && err.code === 'state_conflict'
        );
        assert.equal(fakeBusy.stateWrites().length, push.STATE_CAS_MAX_ATTEMPTS, 'bounded 5 CAS attempts');
        // Let the rate-limit mutation write succeed, then conflict every opt-out mutation attempt.
        let busyPuts = 0;
        fakeBusy.hooks.put = () => {
            busyPuts += 1;
            if (busyPuts === 1) return undefined;
            throw new vercelBlob.BlobPreconditionFailedError();
        };
        const busyRes = await invoke(push.createUnsubscribeHandler(handlerArgs(fakeBusy)), { body: { endpoint: ENDPOINT_A } });
        assert.equal(busyRes.status, 503);
        assert.deepEqual(busyRes.json, { ok: false, error: 'busy' });
        assert.equal(busyRes.headers['retry-after'], '1');
        assert.equal(busyPuts, 1 + push.STATE_CAS_MAX_ATTEMPTS, 'operation retried bounded 5 CAS attempts after rate limit');

        // Corrupt or unknown-version state fails closed (503 state_unavailable), never overwritten.
        for (const bad of ['{not json', JSON.stringify({ version: 2, subs: {} }), JSON.stringify([1, 2])]) {
            const fakeBad = makeFake();
            fakeBad.seedRaw(bad);
            const res = await invoke(push.createUnsubscribeHandler(handlerArgs(fakeBad)), { body: { endpoint: ENDPOINT_A } });
            assert.equal(res.status, 503);
            assert.deepEqual(res.json, { ok: false, error: 'state_unavailable' });
            assert.equal(fakeBad.readRaw(), bad, 'corrupt state must not be overwritten');
        }
        console.log('OK single-state read/write/CAS: real SDK shapes/etag source, fail-closed missing etag/corrupt, ifMatch retry, already-exists race, bounded conflict 503 verified');
    }

    // ------------------------------------------------------------------
    // 3b. Production weak-ETag regression (Vercel Blob GET W/"hash" vs PUT ifMatch strong "hash")
    // ------------------------------------------------------------------
    {
        const fake = makeFake();
        const weakFake = makeFake();
        weakFake.seedState(fullState());
        const weak0 = weakFake.getWeakEtag();
        const strong0 = weakFake.getEtag();
        assert.match(weak0, /^W\/".+"$/, 'real Vercel Blob GET ETag is weak W/"<hash>"');
        assert.equal(/^W\//i.test(strong0), false, 'real Vercel Blob PUT ETag is strong "<hash>"');
        const rawGet = await weakFake.api.get(push.STATE_BLOB_PATH, { access: 'private', useCache: false, token: VAPID_ENV.BLOB_READ_WRITE_TOKEN });
        assert.equal(rawGet.blob.etag, weak0, 'SDK puts the weak GET ETag in result.blob.etag');
        assert.equal(rawGet.headers.get('etag'), weak0, 'GET header ETag is weak too');
        const readWeak = await push.readState(weakFake.api, VAPID_ENV.BLOB_READ_WRITE_TOKEN);
        assert.equal(readWeak.etag, weak0);
        assert.equal(push.normalizeStrongEtag(weak0), strong0, 'normalizeStrongEtag strips leading W/');
        assert.equal(push.normalizeStrongEtag('"already-strong"'), '"already-strong"');
        assert.equal(push.normalizeStrongEtag('w/"lower"'), '"lower"');

        // Fake matches production: raw weak ifMatch is rejected 412; strong same body succeeds with identical content-hash ETag.
        const body0 = weakFake.readRaw();
        await assert.rejects(
            () => weakFake.api.put(push.STATE_BLOB_PATH, body0, {
                access: 'private', allowOverwrite: true, ifMatch: weak0, addRandomSuffix: false,
                contentType: 'application/json', token: VAPID_ENV.BLOB_READ_WRITE_TOKEN
            }),
            (err) => err && err.constructor && err.constructor.name === 'BlobPreconditionFailedError'
        );
        const sameBodyPut = await weakFake.api.put(push.STATE_BLOB_PATH, body0, {
            access: 'private', allowOverwrite: true, ifMatch: strong0, addRandomSuffix: false,
            contentType: 'application/json', token: VAPID_ENV.BLOB_READ_WRITE_TOKEN
        });
        assert.equal(sameBodyPut.etag, strong0, 'content-hash ETag is unchanged for identical body');

        // Real production flow: create state once, then every later write (update/subscribe/resubscribe/test/unsubscribe) is 200, never 503 busy.
        const handlerOptsEarly = handlerArgs(fake, { now: () => new Date('2026-12-16T09:00:00.000Z') });
        const subscribeHandler = push.createSubscribeHandler(handlerOptsEarly);
        const s1 = await invoke(subscribeHandler, { body: makeSubscribeBody(ENDPOINT_A) });
        assert.equal(s1.status, 200, 'first subscribe creates state with allowOverwrite:false');
        assert.equal(fake.stateWrites()[0].options.ifMatch, undefined, 'create uses allowOverwrite:false, no ifMatch');
        assert.equal(fake.stateWrites()[0].options.allowOverwrite, false);
        assert.equal(/^W\//i.test(String(fake.stateWrites()[1].options.ifMatch)), false);
        assert.match(fake.stateWrites()[1].options.ifMatch, /^".*"$/, 'record write after rate-limit create uses strong ifMatch');
        const weakAfterCreate = fake.getWeakEtag();
        assert.match(weakAfterCreate, /^W\/".+"$/);
        const beforeS2 = fake.stateWrites().length;
        const s2 = await invoke(subscribeHandler, {
            body: makeSubscribeBody(ENDPOINT_A, { reminderTime: '17:30', timezone: 'Asia/Bangkok' })
        });
        assert.equal(s2.status, 200, 'second subscribe must normalize weak GET ETag to strong ifMatch and succeed (not 503 busy)');
        assert.deepEqual(s2.json, { ok: true });
        const s2Writes = fake.stateWrites().slice(beforeS2);
        assert.ok(s2Writes.length >= 2, 'second subscribe performs conditional rate-limit and record writes');
        assert.equal(s2Writes[0].options.ifMatch, push.normalizeStrongEtag(weakAfterCreate));
        for (const write of s2Writes) {
            assert.equal(/^W\//i.test(write.options.ifMatch), false, 'ifMatch sent to put is strong');
            assert.match(write.options.ifMatch, /^".*"$/);
        }

        const s3 = await invoke(subscribeHandler, { body: makeSubscribeBody(ENDPOINT_A) });
        assert.equal(s3.status, 200, 'third subscribe updates existing state via conditional write');
        const resub = await invoke(push.createResubscribeHandler(handlerArgs(fake, { now: () => NOW })), {
            body: { oldEndpoint: ENDPOINT_A, subscription: makeSubscription(ENDPOINT_B) }
        });
        assert.equal(resub.status, 200, 'resubscribe after existing state must be 200');
        const webpush = makeWebpush();
        const testRes = await invoke(push.createTestNotificationHandler(handlerArgs(fake, { webpush })), {
            body: { endpoint: ENDPOINT_B }
        });
        assert.equal(testRes.status, 200, 'test after existing state writes rate-limit CAS and returns 200');
        assert.deepEqual(testRes.json, { ok: true, sent: 1 });
        assert.equal(webpush.calls.length, 1);
        assert.equal(webpush.calls[0].subscription.endpoint, ENDPOINT_B);
        const unsub = await invoke(push.createUnsubscribeHandler(handlerArgs(fake)), {
            body: { endpoint: ENDPOINT_B }
        });
        assert.equal(unsub.status, 200, 'unsubscribe after existing state must be 200');
        assert.equal(fake.readState().subs[push.hashEndpoint(ENDPOINT_B)], undefined);
        assert.ok(fake.readState().tombstones[push.hashEndpoint(ENDPOINT_B)]);

        const laterWrites = fake.stateWrites().slice(1);
        assert.ok(laterWrites.length >= 5, 'sequential flow performs several conditional overwrites');
        for (const write of laterWrites) {
            assert.equal(/^W\//i.test(String(write.options.ifMatch)), false, 'every overwrite ifMatch is strong (no W/ prefix)');
            assert.match(write.options.ifMatch, /^".*"$/);
            assert.equal(write.options.allowOverwrite, true);
        }
        console.log('OK production weak-ETag regression: fake GET weak W/"hash" / PUT strong "hash", weak ifMatch 412, normalized strong writes, sequential subscribe/update/resubscribe/test/unsubscribe all 200 (no 503 busy) verified');
    }

    // ------------------------------------------------------------------
    // 4. Shared per-IP rate limit in single state (all four scopes)
    // ------------------------------------------------------------------
    {
        const fake = makeFake(fullState());
        const ip = '203.0.113.77';
        const headers = { 'x-forwarded-for': `${ip}, 10.0.0.1` };
        const handler1 = push.createSubscribeHandler(handlerArgs(fake));
        const handler2 = push.createSubscribeHandler(handlerArgs(fake));
        for (let i = 0; i < 10; i++) {
            const res = await invoke(i % 2 === 0 ? handler1 : handler2, { headers, body: makeSubscribeBody(ENDPOINT_A) });
            assert.equal(res.status, 200, `call ${i + 1} within limit must succeed`);
        }
        const keys = Object.keys(fake.readState().rateLimits);
        assert.equal(keys.length, 1);
        assert.equal(keys[0], `subscribe:${push.hashText(ip)}`, 'raw IP must never be stored, only sha256 hash');
        assert.equal(fake.readRaw().includes(ip), false, 'state blob must not contain raw IP');
        assert.deepEqual(fake.readState().rateLimits[keys[0]], { windowStart: NOW.getTime(), count: 10 });

        const writesBefore = fake.stateWrites().length;
        const limited = await invoke(handler1, { headers, body: makeSubscribeBody(ENDPOINT_B) });
        assert.equal(limited.status, 429);
        assert.deepEqual(limited.json, { ok: false, error: 'rate_limited' });
        assert.equal(limited.headers['retry-after'], '60');
        assert.equal(fake.stateWrites().length, writesBefore, 'denied request must not write');
        assert.equal(fake.readState().subs[push.hashEndpoint(ENDPOINT_B)], undefined);

        // Different IP still allowed; window reset allows again.
        const otherIp = await invoke(handler2, { headers: { 'x-forwarded-for': '203.0.113.78' }, body: makeSubscribeBody(ENDPOINT_B) });
        assert.equal(otherIp.status, 200);
        const later = new Date(NOW.getTime() + 60000);
        const afterWindow = await invoke(push.createSubscribeHandler(handlerArgs(fake, { now: () => later })), {
            headers, body: makeSubscribeBody(ENDPOINT_C)
        });
        assert.equal(afterWindow.status, 200);
        assert.equal(fake.readState().rateLimits[keys[0]].count, 1, 'window reset resets count');

        // All four scopes enforced and independent.
        for (const scope of ['resubscribe', 'unsubscribe', 'test']) {
            const f = makeFake(stateFromRecords(makeRecord(ENDPOINT_A), makeRecord(ENDPOINT_B)));
            const before = await invoke(push.createSubscribeHandler(handlerArgs(f)), { body: makeSubscribeBody(ENDPOINT_C) });
            assert.equal(before.status, 200, 'other scope must not consume this scope limit');
            let createHandler;
            let body;
            if (scope === 'resubscribe') {
                createHandler = () => push.createResubscribeHandler(handlerArgs(f));
                body = { oldEndpoint: ENDPOINT_A, subscription: makeSubscription(ENDPOINT_B) };
            } else if (scope === 'unsubscribe') {
                createHandler = () => push.createUnsubscribeHandler(handlerArgs(f));
                body = { endpoint: ENDPOINT_A };
            } else {
                createHandler = () => push.createTestNotificationHandler(handlerArgs(f, { webpush: makeWebpush() }));
                body = { endpoint: ENDPOINT_A };
            }
            // Each handler builds the rate-limit usage from one rateLimit entry; use one handler instance for this scope.
            const h = createHandler();
            let firstDenied = null;
            for (let i = 0; i < 11; i++) {
                const r = await invoke(h, { headers: { 'x-forwarded-for': `${ip}-${scope}` }, body });
                if (r.status === 429) firstDenied = { r, i };
            }
            assert.ok(firstDenied, `${scope} must rate limit`);
            assert.equal(firstDenied.i, 10, `${scope} must allow exactly 10 per minute`);
            assert.equal(firstDenied.r.headers['retry-after'], '60');
            assert.ok(Object.keys(f.readState().rateLimits).some((k) => k.startsWith(`${scope}:${push.hashText(`${ip}-${scope}`)}`)));
        }

        // Concurrent shared rate limit: count 9, 5 simultaneous calls -> exactly one allowed, 4 get 429.
        const concurrentFake = makeFake(fullState());
        const ipHash = push.hashText('203.0.113.90');
        const seeded = fullState({ rateLimits: { [`subscribe:${ipHash}`]: { windowStart: NOW.getTime(), count: 9 } } });
        concurrentFake.seedState(seeded);
        concurrentFake.hooks.get = async (pathname, options, result, files) => {
            const snapshot = files.get(pathname);
            await sleep(5);
            // Return a delayed snapshot captured before awaiting, forcing all callers to read count 9.
            return {
                statusCode: 200,
                stream: new Response(snapshot.body).body,
                headers: new Headers({ etag: snapshot.etag }),
                blob: { etag: snapshot.etag }
            };
        };
        const results = await Promise.all([ENDPOINT_A, ENDPOINT_B, ENDPOINT_C, ENDPOINT_D, ENDPOINT_E].map((endpoint) =>
            invoke(push.createSubscribeHandler(handlerArgs(concurrentFake)), {
                headers: { 'x-forwarded-for': '203.0.113.90' },
                body: makeSubscribeBody(endpoint)
            })
        ));
        assert.equal(results.filter((r) => r.status === 200).length, 1, 'exactly one concurrent request allowed at count 9');
        assert.equal(results.filter((r) => r.status === 429).length, 4, 'rest denied with 429');
        assert.equal(concurrentFake.readState().rateLimits[`subscribe:${ipHash}`].count, 10);
        assert.equal(Object.keys(concurrentFake.readState().subs).length, 1, 'only the allowed request stored a subscription');
        delete concurrentFake.hooks.get;

        // Store error during rate limit fails closed 503 rate_limit_unavailable.
        const failFake = makeFake(fullState());
        failFake.hooks.put = () => { throw new Error('blob unavailable'); };
        const failRes = await invoke(push.createSubscribeHandler(handlerArgs(failFake)), { body: makeSubscribeBody(ENDPOINT_A) });
        assert.equal(failRes.status, 503);
        assert.deepEqual(failRes.json, { ok: false, error: 'rate_limit_unavailable' });

        // Old rate limit entries (>= 2 windows) pruned on mutation.
        const pruneFake = makeFake(fullState({
            rateLimits: {
                [`subscribe:${push.hashText('stale')}`]: { windowStart: NOW.getTime() - 2 * push.RATE_LIMIT_WINDOW_MS, count: 5 },
                [`subscribe:${push.hashText('fresh')}`]: { windowStart: NOW.getTime() - push.RATE_LIMIT_WINDOW_MS, count: 5 }
            }
        }));
        const pruneRes = await invoke(push.createSubscribeHandler(handlerArgs(pruneFake)), { body: makeSubscribeBody(ENDPOINT_A) });
        assert.equal(pruneRes.status, 200);
        const rl = pruneFake.readState().rateLimits;
        assert.equal(rl[`subscribe:${push.hashText('stale')}`], undefined, 'rate limit entries older than 2 windows must be removed');
        assert.ok(rl[`subscribe:${push.hashText('fresh')}`], 'entries within 2 windows remain');
        console.log('OK shared single-state per-IP rate limiting (10/min across instances, hashed IP keys, 429 + Retry-After, window reset, concurrent CAS, fail-closed 503, 2-window prune) verified for subscribe/resubscribe/unsubscribe/test');
    }

    // ------------------------------------------------------------------
    // 5. Subscribe handler: record shape, claim guard, cap 500 + 180d prune, tombstones/lineage clear
    // ------------------------------------------------------------------
    {
        const fake = makeFake();
        const handler = push.createSubscribeHandler(handlerArgs(fake, { now: () => new Date('2026-12-16T09:00:00.000Z') })); // 16:00 Bangkok before 17:00
        const res = await invoke(handler, { body: makeSubscribeBody(ENDPOINT_A) });
        assert.equal(res.status, 200);
        assert.deepEqual(res.json, { ok: true });
        assert.equal(res.body.includes('endpoint'), false, 'response must not echo endpoint');
        assert.equal(res.body.includes('fcm.googleapis.com'), false, 'response must not leak endpoint');
        const state = fake.readState();
        const idA = push.hashEndpoint(ENDPOINT_A);
        assert.deepEqual(Object.keys(state), ['version', 'subs', 'tombstones', 'lineage', 'rateLimits'], 'all state lives in the single state blob');
        assert.deepEqual(fake.files.keys().next().value, push.STATE_BLOB_PATH);
        assert.equal(fake.files.size, 1, 'no per-endpoint/claim/lock/rate-limit blobs');
        const record = state.subs[idA];
        assert.deepEqual(Object.keys(record).sort(), ['createdAt', 'enabled', 'endpoint', 'expirationTime', 'keys', 'lastClaimDate', 'reminderTime', 'timezone', 'updatedAt'].sort());
        assert.equal(record.endpoint, ENDPOINT_A);
        assert.equal(record.expirationTime, null);
        assert.equal(record.enabled, true);
        assert.equal(record.reminderTime, '17:00');
        assert.equal(record.timezone, 'Asia/Bangkok');
        assert.equal(record.createdAt, '2026-12-16T09:00:00.000Z');
        assert.equal(record.updatedAt, '2026-12-16T09:00:00.000Z');
        assert.equal(record.lastClaimDate, null, 'before reminder time a new record gets no claim for today');
        assert.equal(record.lastNotifiedDate, undefined);
        assert.equal(fake.readRaw().includes('lastNotifiedDate'), false);

        // Updating existing record preserves createdAt, updates fields/updatedAt; future expiration stored.
        const sub = makeSubscription(ENDPOINT_A, { expirationTime: VALID_EXPIRATION });
        const updateBody = makeSubscribeBody(ENDPOINT_A, { reminderTime: '18:00', timezone: 'Asia/Bangkok', subscription: sub });
        const earlier = await invoke(push.createSubscribeHandler(handlerArgs(fake, { now: () => new Date('2026-12-16T09:05:00.000Z') })), { body: updateBody });
        assert.equal(earlier.status, 200);
        const updated = fake.readState().subs[idA];
        assert.equal(updated.createdAt, '2026-12-16T09:00:00.000Z', 'createdAt preserved on update');
        assert.equal(updated.updatedAt, '2026-12-16T09:05:00.000Z');
        assert.equal(updated.reminderTime, '18:00');
        assert.equal(updated.expirationTime, VALID_EXPIRATION);
        assert.equal(updated.lastClaimDate, null);

        // At/after reminder time: new record gets lastClaimDate = local date; later updates keep existing claim; time moved later keeps today's claim.
        const dueNow = new Date('2026-12-16T10:00:00.000Z'); // 17:00 Bangkok
        const dueFake = makeFake();
        const dueSub = await invoke(push.createSubscribeHandler(handlerArgs(dueFake, { now: () => dueNow })), {
            body: makeSubscribeBody(ENDPOINT_B, { reminderTime: '17:00', timezone: 'Asia/Bangkok' })
        });
        assert.equal(dueSub.status, 200);
        assert.equal(dueFake.readState().subs[push.hashEndpoint(ENDPOINT_B)].lastClaimDate, '2026-12-16', 'subscribe at/after reminder time must prevent immediate same-day send');
        const secondDue = await invoke(push.createSubscribeHandler(handlerArgs(dueFake, { now: () => new Date('2026-12-16T10:05:00.000Z') })), {
            body: makeSubscribeBody(ENDPOINT_B, { reminderTime: '18:00', timezone: 'Asia/Bangkok' })
        });
        assert.equal(secondDue.status, 200);
        assert.equal(dueFake.readState().subs[push.hashEndpoint(ENDPOINT_B)].lastClaimDate, '2026-12-16', 'existing same-day claim preserved even if reminder moved later');
        const nextDayUpdate = await invoke(push.createSubscribeHandler(handlerArgs(dueFake, { now: () => new Date('2026-12-17T09:00:00.000Z') })), {
            body: makeSubscribeBody(ENDPOINT_B, { reminderTime: '18:00', timezone: 'Asia/Bangkok' })
        });
        assert.equal(nextDayUpdate.status, 200);
        assert.equal(dueFake.readState().subs[push.hashEndpoint(ENDPOINT_B)].lastClaimDate, '2026-12-16', 'old lastClaimDate preserved before due time');

        // enabled !== true rejected and never stored.
        const missingFake = makeFake();
        for (const enabled of [false, null, 'true', 0]) {
            const bad = await invoke(push.createSubscribeHandler(handlerArgs(missingFake)), { body: makeSubscribeBody(ENDPOINT_A, { enabled }) });
            assert.equal(bad.status, 400);
            assert.deepEqual(bad.json, { ok: false, error: 'invalid_subscription' });
        }
        assert.deepEqual(missingFake.readState().subs, {});

        // Bad JSON / method / not configured.
        const noToken = await invoke(push.createSubscribeHandler({ env: freshEnv({ BLOB_READ_WRITE_TOKEN: '' }), blob: missingFake.api }), { body: makeSubscribeBody(ENDPOINT_A) });
        assert.equal(noToken.status, 503);
        assert.deepEqual(noToken.json, { ok: false, error: 'not_configured' });
        const wrongMethod = await invoke(push.createSubscribeHandler(handlerArgs(missingFake)), { method: 'GET', body: makeSubscribeBody(ENDPOINT_A) });
        assert.equal(wrongMethod.status, 405);
        assert.equal(wrongMethod.headers.allow, 'POST');
        const badJson = await invoke(push.createSubscribeHandler(handlerArgs(missingFake)), { body: '{oops' });
        assert.equal(badJson.status, 400);
        assert.deepEqual(badJson.json, { ok: false, error: 'invalid_body' });
        const emptyBody = await invoke(push.createSubscribeHandler(handlerArgs(missingFake)), { body: '' });
        assert.equal(emptyBody.status, 400);
        assert.deepEqual(emptyBody.json, { ok: false, error: 'invalid_body' });

        // Cap 500: full state rejects a new endpoint with 429 limit_reached, existing endpoint can still update.
        const fullFake = makeFake();
        const fullSubs = {};
        for (let i = 0; i < push.MAX_SUBSCRIPTIONS; i++) {
            const endpoint = `https://fcm.googleapis.com/fcm/send/full-${i}`;
            fullSubs[push.hashEndpoint(endpoint)] = makeRecord(endpoint, { updatedAt: '2026-12-01T00:00:00.000Z' });
        }
        const fullEndpoint = 'https://fcm.googleapis.com/fcm/send/full-0';
        fullFake.seedState(fullState({ subs: fullSubs }));
        const fullHandler = push.createSubscribeHandler(handlerArgs(fullFake, { now: () => new Date('2026-12-16T09:00:00.000Z') }));
        const writesBefore = fullFake.stateWrites().length;
        const fullRes = await invoke(fullHandler, { body: makeSubscribeBody(ENDPOINT_E) });
        assert.equal(fullRes.status, 429);
        assert.deepEqual(fullRes.json, { ok: false, error: 'limit_reached' });
        assert.equal(fullFake.stateWrites().length, writesBefore + 1, 'full cap rejection must only perform the rate-limit write');
        assert.equal(Object.keys(fullFake.readState().subs).length, 500);
        assert.equal(fullFake.readState().subs[push.hashEndpoint(ENDPOINT_E)], undefined);
        const existingRes = await invoke(fullHandler, { body: makeSubscribeBody(fullEndpoint, { reminderTime: '09:30' }) });
        assert.equal(existingRes.status, 200, 'existing subscription can still update when cap is full');
        assert.equal(fullFake.readState().subs[push.hashEndpoint(fullEndpoint)].reminderTime, '09:30');
        assert.equal(Object.keys(fullFake.readState().subs).length, 500);

        // Cap full + old records (>180d by updatedAt): prune old ones (and their tombstones/lineage) to free slots.
        const pruneFake = makeFake();
        const pruneSubs = {};
        const oldUpdatedAt = '2026-06-01T00:00:00.000Z'; // > 180 days before 2026-12-16
        const recentUpdatedAt = '2026-12-01T00:00:00.000Z';
        const oldIds = [];
        for (let i = 0; i < 500; i++) {
            const endpoint = `https://fcm.googleapis.com/fcm/send/prune-${i}`;
            const id = push.hashEndpoint(endpoint);
            if (i < 3) oldIds.push(id);
            pruneSubs[id] = makeRecord(endpoint, { updatedAt: i < 3 ? oldUpdatedAt : recentUpdatedAt });
        }
        const old0Endpoint = 'https://fcm.googleapis.com/fcm/send/prune-0';
        const oldEdgeOld = push.hashText('old-edge-source');
        pruneFake.seedState(fullState({
            subs: pruneSubs,
            tombstones: { [oldIds[0]]: '2026-12-01T00:00:00.000Z', [push.hashText(ENDPOINT_E)]: '2026-12-01T00:00:00.000Z' },
            lineage: { [oldIds[1]]: { newHash: push.hashText(ENDPOINT_E), createdAt: '2026-12-01T00:00:00.000Z' }, [oldEdgeOld]: { newHash: oldIds[2], createdAt: '2026-12-01T00:00:00.000Z' } }
        }));
        const pruneHandler = push.createSubscribeHandler(handlerArgs(pruneFake, { now: () => new Date('2026-12-16T09:00:00.000Z') }));
        const pruneRes = await invoke(pruneHandler, { body: makeSubscribeBody(ENDPOINT_E) });
        assert.equal(pruneRes.status, 200);
        const afterPrune = pruneFake.readState();
        assert.equal(Object.keys(afterPrune.subs).length, 498, '3 old records pruned, new record added');
        for (const id of oldIds) assert.equal(afterPrune.subs[id], undefined, 'records with updatedAt older than 180 days pruned');
        assert.equal(afterPrune.subs[push.hashEndpoint(ENDPOINT_E)].endpoint, ENDPOINT_E);
        assert.equal(afterPrune.tombstones[oldIds[0]], undefined, 'pruned record tombstone removed');
        assert.equal(afterPrune.tombstones[push.hashEndpoint(ENDPOINT_E)], undefined, 'new endpoint own tombstone cleared');
        assert.equal(afterPrune.lineage[oldIds[1]], undefined, 'lineage involving pruned record removed');
        assert.equal(afterPrune.lineage[oldEdgeOld], undefined, 'lineage pointing to pruned record removed');
        assert.equal(afterPrune.subs[push.hashEndpoint('https://fcm.googleapis.com/fcm/send/prune-499')].endpoint, 'https://fcm.googleapis.com/fcm/send/prune-499');
        assert.equal(old0Endpoint.includes('prune-0'), true);

        // Old-but-not-expired records (updatedAt within 180d) are not pruned -> still limit_reached.
        const capFake = makeFake();
        const capSubs = {};
        for (let i = 0; i < 500; i++) {
            const endpoint = `https://fcm.googleapis.com/fcm/send/cap-${i}`;
            capSubs[push.hashEndpoint(endpoint)] = makeRecord(endpoint, { updatedAt: i < 10 ? '2026-10-01T00:00:00.000Z' : recentUpdatedAt });
        }
        capFake.seedState(fullState({ subs: capSubs }));
        const capRes = await invoke(push.createSubscribeHandler(handlerArgs(capFake, { now: () => new Date('2026-12-16T09:00:00.000Z') })), { body: makeSubscribeBody(ENDPOINT_E) });
        assert.equal(capRes.status, 429);
        assert.deepEqual(capRes.json, { ok: false, error: 'limit_reached' });
        assert.equal(Object.keys(capFake.readState().subs).length, 500, 'records within 180 days are never pruned');

        // Concurrent subscribe at 499/500: exactly one succeeds, other gets 429 limit_reached.
        const raceFake = makeFake();
        const raceSubs = {};
        for (let i = 0; i < 499; i++) {
            const endpoint = `https://fcm.googleapis.com/fcm/send/race-${i}`;
            raceSubs[push.hashEndpoint(endpoint)] = makeRecord(endpoint, { updatedAt: recentUpdatedAt });
        }
        raceFake.seedState(fullState({ subs: raceSubs }));
        raceFake.hooks.get = async (pathname, options, result, files) => {
            const snapshot = files.get(pathname);
            await sleep(5);
            return {
                statusCode: 200,
                stream: new Response(snapshot.body).body,
                headers: new Headers({ etag: snapshot.etag }),
                blob: { etag: snapshot.etag }
            };
        };
        const raceResponses = await Promise.all([
            invoke(push.createSubscribeHandler(handlerArgs(raceFake, { now: () => new Date('2026-12-16T09:00:00.000Z') })), { body: makeSubscribeBody(ENDPOINT_D) }),
            invoke(push.createSubscribeHandler(handlerArgs(raceFake, { now: () => new Date('2026-12-16T09:00:00.000Z') })), { body: makeSubscribeBody(ENDPOINT_E) })
        ]);
        assert.deepEqual(raceResponses.map((r) => r.status).sort(), [200, 429], 'one concurrent subscribe wins the last slot, the other is limit_reached');
        const raceState = raceFake.readState();
        assert.equal(Object.keys(raceState.subs).length, 500);
        assert.equal(raceResponses.find((r) => r.status === 429).json.error, 'limit_reached');
        assert.equal(
            [raceState.subs[push.hashEndpoint(ENDPOINT_D)], raceState.subs[push.hashEndpoint(ENDPOINT_E)]].filter(Boolean).length,
            1,
            'exactly one new record stored'
        );
        delete raceFake.hooks.get;

        // Direct subscribe clears own tombstone and lineage edges (incoming and outgoing).
        const clearFake = makeFake(fullState({
            subs: { [push.hashEndpoint(ENDPOINT_B)]: makeRecord(ENDPOINT_B, { updatedAt: recentUpdatedAt }) },
            tombstones: { [push.hashEndpoint(ENDPOINT_A)]: '2026-12-10T00:00:00.000Z', [push.hashEndpoint(ENDPOINT_C)]: '2026-12-10T00:00:00.000Z' },
            lineage: {
                [push.hashEndpoint(ENDPOINT_A)]: { newHash: push.hashEndpoint(ENDPOINT_B), createdAt: '2026-12-10T00:00:00.000Z' },
                [push.hashEndpoint(ENDPOINT_C)]: { newHash: push.hashEndpoint(ENDPOINT_A), createdAt: '2026-12-10T00:00:00.000Z' }
            }
        }));
        const clearRes = await invoke(push.createSubscribeHandler(handlerArgs(clearFake, { now: () => new Date('2026-12-16T09:00:00.000Z') })), { body: makeSubscribeBody(ENDPOINT_A) });
        assert.equal(clearRes.status, 200);
        const cleared = clearFake.readState();
        assert.equal(cleared.tombstones[push.hashEndpoint(ENDPOINT_A)], undefined, 'own tombstone cleared on direct subscribe');
        assert.equal(cleared.lineage[push.hashEndpoint(ENDPOINT_A)], undefined, 'own outgoing lineage cleared');
        assert.equal(cleared.lineage[push.hashEndpoint(ENDPOINT_C)], undefined, 'lineage pointing into re-subscribed endpoint cleared');
        assert.ok(cleared.subs[push.hashEndpoint(ENDPOINT_B)], 'other endpoint untouched');
        assert.equal(cleared.tombstones[push.hashEndpoint(ENDPOINT_C)], '2026-12-10T00:00:00.000Z', 'unrelated tombstone untouched');
        console.log('OK subscribe handler (single-state record shape, update preserve, due-time lastClaimDate guard, enabled rejection, cap 500 + 180d prune, concurrent last-slot CAS, tombstone/lineage clear) verified');
    }

    // ------------------------------------------------------------------
    // 6. Unsubscribe handler: tombstone, lineage descendants, idempotency
    // ------------------------------------------------------------------
    {
        const idA = push.hashEndpoint(ENDPOINT_A);
        const idB = push.hashEndpoint(ENDPOINT_B);
        const fake = makeFake(stateFromRecords(makeRecord(ENDPOINT_A), makeRecord(ENDPOINT_B)));
        const res = await invoke(push.createUnsubscribeHandler(handlerArgs(fake)), { body: { endpoint: ENDPOINT_A } });
        assert.equal(res.status, 200);
        assert.deepEqual(res.json, { ok: true });
        let state = fake.readState();
        assert.equal(state.subs[idA], undefined);
        assert.ok(state.subs[idB], 'other endpoint untouched');
        assert.equal(state.tombstones[idA], NOW.toISOString());
        assert.equal(state.tombstones[idB], undefined);
        assert.equal(fake.stateWrites().length, 2, 'one conditional write for rate limit, one for opt-out');

        // Duplicate unsubscribe is idempotent 200 and does not write opt-out state again (rate limit write only).
        const beforeState = fake.readState();
        const beforeCount = fake.stateWrites().length;
        const dup = await invoke(push.createUnsubscribeHandler(handlerArgs(fake)), { body: { endpoint: ENDPOINT_A } });
        assert.equal(dup.status, 200);
        assert.deepEqual(dup.json, { ok: true });
        const afterDup = fake.readState();
        assert.deepEqual(afterDup.subs, beforeState.subs, 'duplicate unsubscribe must not change subs');
        assert.deepEqual(afterDup.tombstones, beforeState.tombstones, 'duplicate unsubscribe must not change tombstones');
        assert.deepEqual(afterDup.lineage, beforeState.lineage, 'duplicate unsubscribe must not change lineage');
        assert.equal(fake.stateWrites().length, beforeCount + 1, 'only the rate-limit mutation writes');
        assert.equal(fake.readState().tombstones[idA], NOW.toISOString(), 'existing tombstone timestamp preserved');

        // Unknown endpoint: no record -> 200 and no tombstone created.
        const unknown = await invoke(push.createUnsubscribeHandler(handlerArgs(fake)), { body: { endpoint: ENDPOINT_C } });
        assert.equal(unknown.status, 200);
        assert.equal(fake.readState().tombstones[push.hashEndpoint(ENDPOINT_C)], undefined, 'unknown endpoint must not create a tombstone');

        // Lineage: unsubscribe(old A) revokes new B through lineage chain (A -> B).
        const lineageFake = makeFake(fullState({
            subs: { [idB]: makeRecord(ENDPOINT_B), [push.hashEndpoint(ENDPOINT_C)]: makeRecord(ENDPOINT_C) },
            lineage: { [idA]: { newHash: idB, createdAt: '2026-12-10T00:00:00.000Z' } }
        }));
        const cascade = await invoke(push.createUnsubscribeHandler(handlerArgs(lineageFake)), { body: { endpoint: ENDPOINT_A } });
        assert.equal(cascade.status, 200);
        const cascaded = lineageFake.readState();
        assert.equal(cascaded.subs[idB], undefined, 'unsubscribe(old) must revoke rotated new endpoint via lineage');
        assert.ok(cascaded.subs[push.hashEndpoint(ENDPOINT_C)], 'unrelated record untouched');
        assert.equal(cascaded.tombstones[idA], NOW.toISOString());
        assert.equal(cascaded.tombstones[idB], NOW.toISOString());
        assert.equal(cascaded.lineage[idA], undefined, 'consumed lineage removed');

        // Chain A -> B -> C revokes all descendants.
        const chainFake = makeFake(fullState({
            subs: { [push.hashEndpoint(ENDPOINT_C)]: makeRecord(ENDPOINT_C) },
            tombstones: { [idA]: '2026-12-15T00:00:00.000Z', [idB]: '2026-12-15T00:00:00.000Z' },
            lineage: {
                [idA]: { newHash: idB, createdAt: '2026-12-15T00:00:00.000Z' },
                [idB]: { newHash: push.hashEndpoint(ENDPOINT_C), createdAt: '2026-12-15T00:00:00.000Z' }
            }
        }));
        const chainRes = await invoke(push.createUnsubscribeHandler(handlerArgs(chainFake)), { body: { endpoint: ENDPOINT_A } });
        assert.equal(chainRes.status, 200);
        const chainState = chainFake.readState();
        assert.deepEqual(chainState.subs, {});
        assert.equal(chainState.tombstones[idA], NOW.toISOString());
        assert.equal(chainState.tombstones[idB], NOW.toISOString());
        assert.equal(chainState.tombstones[push.hashEndpoint(ENDPOINT_C)], NOW.toISOString());
        assert.deepEqual(chainState.lineage, {});

        // Unsubscribe current endpoint B directly removes B and its own descendants only.
        const directFake = makeFake(fullState({
            subs: { [idB]: makeRecord(ENDPOINT_B), [push.hashEndpoint(ENDPOINT_C)]: makeRecord(ENDPOINT_C) },
            lineage: { [idB]: { newHash: push.hashEndpoint(ENDPOINT_C), createdAt: '2026-12-15T00:00:00.000Z' } }
        }));
        const directRes = await invoke(push.createUnsubscribeHandler(handlerArgs(directFake)), { body: { endpoint: ENDPOINT_B } });
        assert.equal(directRes.status, 200);
        assert.deepEqual(directFake.readState().subs, {}, 'unsubscribe(new) revokes self and descendants');

        // Validation/method/config.
        const bad = await invoke(push.createUnsubscribeHandler(handlerArgs(fake)), { body: { endpoint: 'https://evil.example/x' } });
        assert.equal(bad.status, 400);
        assert.deepEqual(bad.json, { ok: false, error: 'invalid_endpoint' });
        const badBody = await invoke(push.createUnsubscribeHandler(handlerArgs(fake)), { body: 'nope' });
        assert.equal(badBody.status, 400);
        assert.deepEqual(badBody.json, { ok: false, error: 'invalid_body' });
        const wrongMethod = await invoke(push.createUnsubscribeHandler(handlerArgs(fake)), { method: 'GET', body: { endpoint: ENDPOINT_A } });
        assert.equal(wrongMethod.status, 405);
        assert.equal(wrongMethod.headers.allow, 'POST');
        const noToken = await invoke(push.createUnsubscribeHandler({ env: freshEnv({ BLOB_READ_WRITE_TOKEN: '' }), blob: fake.api }), { body: { endpoint: ENDPOINT_A } });
        assert.equal(noToken.status, 503);
        assert.deepEqual(noToken.json, { ok: false, error: 'not_configured' });
        console.log('OK unsubscribe handler (tombstone, lineage cascade A->B->C, direct current unsubscribe, idempotent no-write, unknown endpoint no tombstone, validation 400/405/503) verified');
    }

    // ------------------------------------------------------------------
    // 7. Resubscribe handler: rotate record, lineage/tombstone, guards, cleanup
    // ------------------------------------------------------------------
    {
        const idA = push.hashEndpoint(ENDPOINT_A);
        const idB = push.hashEndpoint(ENDPOINT_B);
        const oldRecord = makeRecord(ENDPOINT_A, { reminderTime: '08:30', timezone: 'Asia/Bangkok', createdAt: '2026-12-01T00:00:00.000Z', lastClaimDate: '2026-12-15' });
        const beforeDueNow = new Date('2026-12-16T00:00:00.000Z'); // 07:00 Bangkok before 08:30
        const fake = makeFake(stateFromRecords(oldRecord));
        const newSub = makeSubscription(ENDPOINT_B, { expirationTime: VALID_EXPIRATION });
        const resub = await invoke(push.createResubscribeHandler(handlerArgs(fake, { now: () => beforeDueNow })), {
            body: { oldEndpoint: ENDPOINT_A, subscription: newSub }
        });
        assert.equal(resub.status, 200);
        assert.deepEqual(resub.json, { ok: true });
        const state = fake.readState();
        assert.equal(state.subs[idA], undefined, 'old record removed');
        assert.ok(state.subs[idB], 'new keyed record created');
        assert.deepEqual(state.lineage[idA], { newHash: idB, createdAt: beforeDueNow.toISOString() });
        assert.equal(state.tombstones[idA], beforeDueNow.toISOString(), 'old endpoint tombstoned');
        const created = state.subs[idB];
        assert.equal(created.endpoint, ENDPOINT_B);
        assert.equal(created.enabled, true);
        assert.equal(created.expirationTime, VALID_EXPIRATION);
        assert.deepEqual(created.keys, newSub.keys);
        assert.equal(created.reminderTime, '08:30', 'reminderTime preserved');
        assert.equal(created.timezone, 'Asia/Bangkok', 'timezone preserved');
        assert.equal(created.createdAt, '2026-12-01T00:00:00.000Z', 'createdAt preserved');
        assert.equal(created.updatedAt, beforeDueNow.toISOString(), 'updatedAt refreshed');
        assert.equal(created.lastClaimDate, '2026-12-15', 'lastClaimDate carried');
        assert.deepEqual(fake.files.keys().next().value, push.STATE_BLOB_PATH, 'single state blob only');

        // Due-time claim guard on resubscribe.
        const dueFake = makeFake(stateFromRecords(makeRecord(ENDPOINT_A, { reminderTime: '08:30', timezone: 'Asia/Bangkok', lastClaimDate: '2026-12-15' })));
        const dueNow = new Date('2026-12-16T10:00:00.000Z'); // 17:00 Bangkok
        const dueResub = await invoke(push.createResubscribeHandler(handlerArgs(dueFake, { now: () => dueNow })), {
            body: { oldEndpoint: ENDPOINT_A, subscription: makeSubscription(ENDPOINT_B) }
        });
        assert.equal(dueResub.status, 200);
        assert.equal(dueFake.readState().subs[idB].lastClaimDate, '2026-12-16', 'resubscribe at/after reminder time must claim today for new endpoint');
        const claimedFake = makeFake(stateFromRecords(makeRecord(ENDPOINT_A, { reminderTime: '08:30', timezone: 'Asia/Bangkok', lastClaimDate: '2026-12-16' })));
        const claimedResub = await invoke(push.createResubscribeHandler(handlerArgs(claimedFake, { now: () => dueNow })), {
            body: { oldEndpoint: ENDPOINT_A, subscription: makeSubscription(ENDPOINT_B) }
        });
        assert.equal(claimedResub.status, 200);
        assert.equal(claimedFake.readState().subs[idB].lastClaimDate, '2026-12-16');

        // Tombstone on new endpoint -> 410, no new record, old untouched.
        const tombFake = makeFake(fullState({
            subs: { [idA]: makeRecord(ENDPOINT_A) },
            tombstones: { [idB]: '2026-12-15T00:00:00.000Z' }
        }));
        const tombRaw = tombFake.readRaw();
        const tombRes = await invoke(push.createResubscribeHandler(handlerArgs(tombFake)), {
            body: { oldEndpoint: ENDPOINT_A, subscription: makeSubscription(ENDPOINT_B) }
        });
        assert.equal(tombRes.status, 410);
        assert.deepEqual(tombRes.json, { ok: false, error: 'unsubscribed' });
        assert.equal(tombFake.readState().subs[idB], undefined, 'tombstoned new endpoint must not be created');
        assert.ok(tombFake.readState().subs[idA], 'old record untouched');
        assert.equal(tombFake.stateWrites().length, 1, 'only rate-limit write on 410');

        // Old missing with/without tombstone, disabled old.
        const missingFake = makeFake(fullState());
        const notFound = await invoke(push.createResubscribeHandler(handlerArgs(missingFake)), {
            body: { oldEndpoint: ENDPOINT_C, subscription: makeSubscription(ENDPOINT_D) }
        });
        assert.equal(notFound.status, 404);
        assert.deepEqual(notFound.json, { ok: false, error: 'not_found' });
        assert.equal(missingFake.readState().subs[push.hashEndpoint(ENDPOINT_D)], undefined, 'missing old record must not create new record');
        const tombOldFake = makeFake(fullState({ tombstones: { [push.hashEndpoint(ENDPOINT_C)]: '2026-12-15T00:00:00.000Z' } }));
        const gone = await invoke(push.createResubscribeHandler(handlerArgs(tombOldFake)), {
            body: { oldEndpoint: ENDPOINT_C, subscription: makeSubscription(ENDPOINT_D) }
        });
        assert.equal(gone.status, 410);
        assert.deepEqual(gone.json, { ok: false, error: 'unsubscribed' });
        const disabledOldFake = makeFake(stateFromRecords(makeRecord(ENDPOINT_A, { enabled: false })));
        const disabledOld = await invoke(push.createResubscribeHandler(handlerArgs(disabledOldFake)), {
            body: { oldEndpoint: ENDPOINT_A, subscription: makeSubscription(ENDPOINT_B) }
        });
        assert.equal(disabledOld.status, 404);
        const badTzFake = makeFake(stateFromRecords(makeRecord(ENDPOINT_A, { timezone: 'Bad/Zone' })));
        const badTz = await invoke(push.createResubscribeHandler(handlerArgs(badTzFake)), {
            body: { oldEndpoint: ENDPOINT_A, subscription: makeSubscription(ENDPOINT_B) }
        });
        assert.equal(badTz.status, 404);

        // New endpoint already has an active record -> 409 conflict, no overwrite.
        const conflictOld = makeRecord(ENDPOINT_A);
        const conflictNew = makeRecord(ENDPOINT_B, { reminderTime: '09:15', createdAt: '2026-12-05T00:00:00.000Z' });
        const conflictFake = makeFake(stateFromRecords(conflictOld, conflictNew));
        const conflictRaw = conflictFake.readRaw();
        const conflictRes = await invoke(push.createResubscribeHandler(handlerArgs(conflictFake)), {
            body: { oldEndpoint: ENDPOINT_A, subscription: makeSubscription(ENDPOINT_B) }
        });
        assert.equal(conflictRes.status, 409);
        assert.deepEqual(conflictRes.json, { ok: false, error: 'conflict' });
        assert.deepEqual(conflictFake.readState().subs[idB], conflictNew, 'existing new endpoint record must not be overwritten');
        assert.ok(conflictFake.readState().subs[idA], 'old record kept on conflict');
        assert.equal(conflictFake.stateWrites().length, 1, 'only rate-limit write on 409');

        // Same endpoint resubscribe updates record in place without tombstone/lineage.
        const sameFake = makeFake(stateFromRecords(makeRecord(ENDPOINT_A, { reminderTime: '09:00', lastClaimDate: '2026-12-15' })));
        const rotatedKeys = makeSubscription(ENDPOINT_A, {
            keys: { p256dh: makeP256dh(77), auth: makeAuth(88) },
            expirationTime: VALID_EXPIRATION
        });
        const sameRes = await invoke(push.createResubscribeHandler(handlerArgs(sameFake, { now: () => beforeDueNow })), {
            body: { oldEndpoint: ENDPOINT_A, subscription: rotatedKeys }
        });
        assert.equal(sameRes.status, 200);
        const sameState = sameFake.readState();
        assert.deepEqual(sameState.lineage, {});
        assert.deepEqual(sameState.tombstones, {});
        assert.equal(sameState.subs[idA].expirationTime, VALID_EXPIRATION);
        assert.deepEqual(sameState.subs[idA].keys, rotatedKeys.keys);
        assert.equal(sameState.subs[idA].createdAt, '2026-12-01T00:00:00.000Z');
        assert.equal(sameState.subs[idA].updatedAt, beforeDueNow.toISOString());

        // Tombstones/lineage older than 7 days pruned on mutation; fresh ones retained.
        const old = new Date(NOW.getTime() - 8 * 24 * 60 * 60 * 1000).toISOString();
        const fresh = new Date(NOW.getTime() - 6 * 24 * 60 * 60 * 1000).toISOString();
        const ttlFake = makeFake(fullState({
            subs: { [idA]: makeRecord(ENDPOINT_A) },
            tombstones: {
                [push.hashText('old-tomb')]: old,
                [push.hashText('fresh-tomb')]: fresh,
                [push.hashText('bad-tomb')]: 'not-a-timestamp'
            },
            lineage: {
                [push.hashText('old-lin')]: { newHash: idB, createdAt: old },
                [push.hashText('fresh-lin')]: { newHash: idB, createdAt: fresh },
                [push.hashText('bad-lin')]: { newHash: idB, createdAt: 'nope' }
            }
        }));
        const ttlRes = await invoke(push.createResubscribeHandler(handlerArgs(ttlFake)), {
            body: { oldEndpoint: ENDPOINT_A, subscription: makeSubscription(ENDPOINT_B) }
        });
        assert.equal(ttlRes.status, 200);
        const ttlState = ttlFake.readState();
        assert.equal(ttlState.tombstones[push.hashText('old-tomb')], undefined, 'tombstone older than 7 days removed');
        assert.equal(ttlState.tombstones[push.hashText('bad-tomb')], undefined, 'invalid tombstone timestamp removed');
        assert.equal(ttlState.tombstones[push.hashText('fresh-tomb')], fresh, 'fresh tombstone kept');
        assert.equal(ttlState.lineage[push.hashText('old-lin')], undefined, 'lineage older than 7 days removed');
        assert.equal(ttlState.lineage[push.hashText('bad-lin')], undefined, 'invalid lineage removed');
        assert.equal(ttlState.lineage[push.hashText('fresh-lin')].newHash, idB, 'fresh lineage kept');
        assert.ok(ttlState.lineage[idA], 'new lineage from this resubscribe kept');

        // Chain A->B->C then unsubscribe(A) revokes all; unsubscribe(B) after A->B removes B.
        const chainFake = makeFake(stateFromRecords(makeRecord(ENDPOINT_A)));
        assert.equal((await invoke(push.createResubscribeHandler(handlerArgs(chainFake)), {
            body: { oldEndpoint: ENDPOINT_A, subscription: makeSubscription(ENDPOINT_B) }
        })).status, 200);
        assert.equal((await invoke(push.createResubscribeHandler(handlerArgs(chainFake)), {
            body: { oldEndpoint: ENDPOINT_B, subscription: makeSubscription(ENDPOINT_C) }
        })).status, 200);
        assert.ok(chainFake.readState().subs[push.hashEndpoint(ENDPOINT_C)]);
        const chainUnsub = await invoke(push.createUnsubscribeHandler(handlerArgs(chainFake)), { body: { endpoint: ENDPOINT_A } });
        assert.equal(chainUnsub.status, 200);
        assert.deepEqual(chainFake.readState().subs, {}, 'unsubscribe(old A) revokes rotated B/C via lineage chain');

        // Race/order 1: resubscribe(A->B) completes first, then unsubscribe(A) later revokes B via lineage.
        const order1Fake = makeFake(stateFromRecords(makeRecord(ENDPOINT_A)));
        assert.equal((await invoke(push.createResubscribeHandler(handlerArgs(order1Fake)), {
            body: { oldEndpoint: ENDPOINT_A, subscription: makeSubscription(ENDPOINT_B) }
        })).status, 200);
        assert.ok(order1Fake.readState().subs[idB]);
        assert.equal((await invoke(push.createUnsubscribeHandler(handlerArgs(order1Fake)), {
            body: { endpoint: ENDPOINT_A }
        })).status, 200);
        assert.equal(order1Fake.readState().subs[idB], undefined, 'later unsubscribe(A) revokes new B through lineage');
        assert.equal(order1Fake.readState().tombstones[idA], NOW.toISOString());
        assert.equal(order1Fake.readState().tombstones[idB], NOW.toISOString());

        // Race/order 2: unsubscribe(A) first (tombstone A, record A gone), then resubscribe(A->B) -> 410, no B.
        const order2Fake = makeFake(stateFromRecords(makeRecord(ENDPOINT_A)));
        assert.equal((await invoke(push.createUnsubscribeHandler(handlerArgs(order2Fake)), {
            body: { endpoint: ENDPOINT_A }
        })).status, 200);
        const lateResub = await invoke(push.createResubscribeHandler(handlerArgs(order2Fake)), {
            body: { oldEndpoint: ENDPOINT_A, subscription: makeSubscription(ENDPOINT_B) }
        });
        assert.equal(lateResub.status, 410);
        assert.equal(order2Fake.readState().subs[idB], undefined, 'resubscribe after unsubscribe(A) must not create B');
        assert.deepEqual(order2Fake.readState().subs, {});

        // Concurrent unsubscribe(A) vs resubscribe(A->B): whichever wins, no active record remains.
        for (const delayFirst of [true, false]) {
            const raceFake = makeFake(stateFromRecords(makeRecord(ENDPOINT_A)));
            if (delayFirst) {
                raceFake.hooks.get = async (pathname, options, result, files) => {
                    const snapshot = files.get(pathname);
                    await sleep(5);
                    return {
                        statusCode: 200,
                        stream: new Response(snapshot.body).body,
                        headers: new Headers({ etag: snapshot.etag }),
                        blob: { etag: snapshot.etag }
                    };
                };
            }
            const [unsubRes, resubRaceRes] = await Promise.all([
                invoke(push.createUnsubscribeHandler(handlerArgs(raceFake)), { body: { endpoint: ENDPOINT_A } }),
                invoke(push.createResubscribeHandler(handlerArgs(raceFake)), { body: { oldEndpoint: ENDPOINT_A, subscription: makeSubscription(ENDPOINT_B) } })
            ]);
            assert.equal(unsubRes.status, 200);
            assert.ok([200, 404, 410].includes(resubRaceRes.status), `unexpected resubscribe race status ${resubRaceRes.status}`);
            assert.deepEqual(raceFake.readState().subs, {}, 'concurrent unsubscribe/resubscribe must leave no active record');
            assert.ok(raceFake.readState().tombstones[idA], 'A tombstoned');
            delete raceFake.hooks.get;
        }

        // Validation / method / config.
        const invalid = await invoke(push.createResubscribeHandler(handlerArgs(fake)), {
            body: { oldEndpoint: ENDPOINT_A, subscription: makeSubscription('https://evil.example/x') }
        });
        assert.equal(invalid.status, 400);
        assert.deepEqual(invalid.json, { ok: false, error: 'invalid_resubscribe' });
        const badBody = await invoke(push.createResubscribeHandler(handlerArgs(fake)), { body: '' });
        assert.equal(badBody.status, 400);
        assert.deepEqual(badBody.json, { ok: false, error: 'invalid_body' });
        const wrongMethod = await invoke(push.createResubscribeHandler(handlerArgs(fake)), { method: 'GET' });
        assert.equal(wrongMethod.status, 405);
        assert.equal(wrongMethod.headers.allow, 'POST');
        assert.equal((await invoke(push.createResubscribeHandler({ env: freshEnv({ BLOB_READ_WRITE_TOKEN: '' }), blob: fake.api }), {
            body: { oldEndpoint: ENDPOINT_A, subscription: makeSubscription(ENDPOINT_B) }
        })).status, 503);
        console.log('OK resubscribe handler (rotate record/preserve schedule, due-time claim guard, tombstone 410, missing 404, conflict 409, same-endpoint update, 7-day cleanup, lineage cascade, both race orders, validation) verified');
    }

    // ------------------------------------------------------------------
    // 8. Test notification handler
    // ------------------------------------------------------------------
    {
        const idA = push.hashEndpoint(ENDPOINT_A);
        const fake = makeFake(fullState({
            subs: {
                [idA]: makeRecord(ENDPOINT_A),
                [push.hashEndpoint(ENDPOINT_B)]: makeRecord(ENDPOINT_B, { enabled: false })
            }
        }));
        const recordBefore = fake.readState().subs[idA];
        const webpush = makeWebpush();
        const handler = push.createTestNotificationHandler(handlerArgs(fake, { webpush }));
        const ok = await invoke(handler, { body: { endpoint: ENDPOINT_A } });
        assert.equal(ok.status, 200);
        assert.deepEqual(ok.json, { ok: true, sent: 1 });
        assert.equal(webpush.calls.length, 1);
        assert.equal(webpush.calls[0].subscription.endpoint, ENDPOINT_A);
        assert.deepEqual(webpush.calls[0].subscription.keys, { p256dh: makeRecord(ENDPOINT_A).keys.p256dh, auth: makeRecord(ENDPOINT_A).keys.auth });
        assert.equal(webpush.calls[0].options.vapidDetails.publicKey, VAPID_ENV.VAPID_PUBLIC_KEY);
        assert.equal(webpush.calls[0].options.vapidDetails.privateKey, VAPID_ENV.VAPID_PRIVATE_KEY);
        assert.equal(webpush.calls[0].options.vapidDetails.subject, VAPID_ENV.VAPID_SUBJECT);
        assert.equal(webpush.calls[0].options.TTL, push.PUSH_TTL_SECONDS);
        assert.deepEqual(fake.readState().subs[idA], recordBefore, 'test notification must not modify subscription record');

        const disabledRes = await invoke(handler, { body: { endpoint: ENDPOINT_B } });
        assert.equal(disabledRes.status, 404);
        assert.deepEqual(disabledRes.json, { ok: false, error: 'not_found' });
        const unknown = await invoke(handler, { body: { endpoint: ENDPOINT_C } });
        assert.equal(unknown.status, 404);
        assert.equal(webpush.calls.length, 1);

        const tombFake = makeFake(fullState({
            subs: { [idA]: makeRecord(ENDPOINT_A) },
            tombstones: { [idA]: NOW.toISOString() }
        }));
        const tomb = await invoke(push.createTestNotificationHandler(handlerArgs(tombFake, { webpush })), { body: { endpoint: ENDPOINT_A } });
        assert.equal(tomb.status, 404, 'tombstoned record must not receive test push');

        // Failed send -> 502 and record kept.
        const failingFake = makeFake(stateFromRecords(makeRecord(ENDPOINT_A)));
        const failing = await invoke(push.createTestNotificationHandler(handlerArgs(failingFake, { webpush: makeWebpush({ error: makePushError(500) }) })), {
            body: { endpoint: ENDPOINT_A }
        });
        assert.equal(failing.status, 502);
        assert.deepEqual(failing.json, { ok: false, error: 'push_failed' });
        assert.ok(failingFake.readState().subs[idA], 'failed test push must keep stored record');

        // Hanging send is bounded by sendTimeoutMs.
        const hangFake = makeFake(stateFromRecords(makeRecord(ENDPOINT_A)));
        const start = Date.now();
        const hang = await invoke(push.createTestNotificationHandler(handlerArgs(hangFake, { webpush: makeWebpush({ hang: true }), sendTimeoutMs: 25 })), {
            body: { endpoint: ENDPOINT_A }
        });
        assert.equal(hang.status, 502);
        assert.ok(Date.now() - start < 2000, 'test send timeout must bound the wait');

        // Validation/method/config.
        const bad = await invoke(handler, { body: { endpoint: 'https://evil.example/x' } });
        assert.equal(bad.status, 400);
        assert.deepEqual(bad.json, { ok: false, error: 'invalid_endpoint' });
        const badBody = await invoke(handler, { body: '{bad' });
        assert.equal(badBody.status, 400);
        assert.deepEqual(badBody.json, { ok: false, error: 'invalid_body' });
        const wrongMethod = await invoke(handler, { method: 'GET', body: { endpoint: ENDPOINT_A } });
        assert.equal(wrongMethod.status, 405);
        assert.equal(wrongMethod.headers.allow, 'POST');
        assert.equal((await invoke(push.createTestNotificationHandler({ env: freshEnv({ BLOB_READ_WRITE_TOKEN: '' }), now: () => NOW }), {
            body: { endpoint: ENDPOINT_A }
        })).status, 503);
        assert.equal((await invoke(push.createTestNotificationHandler(handlerArgs(fake, { env: freshEnv({ VAPID_PRIVATE_KEY: '' }), webpush })), {
            body: { endpoint: ENDPOINT_A }
        })).status, 503);

        // Rate limit increments happen in single state and test does not store data beyond state blob.
        assert.equal(fake.files.size, 1);
        console.log('OK test notification handler (enabled-only 404, tombstone 404, success payload, 502 failure keeps record, bounded timeout, validation, 405/503) verified');

        // web-push 4.x is ESM ("type":"module"); require('web-push') fails on Vercel Node 26, so handlers load it via dynamic import().
        const fakeWebpush = makeWebpush();
        assert.equal(await push.loadWebPush({ webpush: fakeWebpush }), fakeWebpush, 'injected options.webpush returned as-is');
        const realWebpush = await push.loadWebPush({});
        assert.equal(typeof realWebpush.sendNotification, 'function', 'real dynamic import("web-push") exposes sendNotification');
        assert.equal(typeof realWebpush.generateRequestDetails, 'function', 'real dynamic import("web-push") exposes named ESM exports');
        await assert.rejects(() => push.loadWebPush({ loadWebPush: async () => ({}) }), /webpush_unavailable/, 'module without sendNotification must fail');
        await assert.rejects(() => push.loadWebPush({ loadWebPush: async () => { throw new Error('esm load failed'); } }), /esm load failed/);
        const defaultShim = { sendNotification: async () => {} };
        assert.equal(await push.loadWebPush({ loadWebPush: async () => ({ default: defaultShim }) }), defaultShim, 'default export fallback supported');

        const loadedWebpush = makeWebpush();
        const loaderFake = makeFake(stateFromRecords(makeRecord(ENDPOINT_A)));
        const viaLoader = await invoke(push.createTestNotificationHandler(handlerArgs(loaderFake, {
            loadWebPush: async () => loadedWebpush
        })), { body: { endpoint: ENDPOINT_A } });
        assert.equal(viaLoader.status, 200);
        assert.deepEqual(viaLoader.json, { ok: true, sent: 1 });
        assert.equal(loadedWebpush.calls.length, 1);
        assert.equal(loadedWebpush.calls[0].subscription.endpoint, ENDPOINT_A);

        const loaderFailFake = makeFake(stateFromRecords(makeRecord(ENDPOINT_A)));
        const loaderFail = await invoke(push.createTestNotificationHandler(handlerArgs(loaderFailFake, {
            loadWebPush: async () => { throw new Error('cannot import web-push'); }
        })), { body: { endpoint: ENDPOINT_A } });
        assert.equal(loaderFail.status, 502);
        assert.deepEqual(loaderFail.json, { ok: false, error: 'push_failed' });
        assert.ok(loaderFailFake.readState().subs[push.hashEndpoint(ENDPOINT_A)], 'loader failure keeps stored record');

        const emptyDispatchFake = makeFake();
        const defaultLoaderRes = await invoke(push.createDispatchHandler({
            blob: emptyDispatchFake.api, env: freshEnv(), now: () => NOW
        }), { method: 'POST', headers: AUTH_HEADER });
        assert.equal(defaultLoaderRes.status, 200, 'dispatch with default dynamic import loader must not throw');
        assert.deepEqual(defaultLoaderRes.json, { ok: true, checked: 0, sent: 0, removed: 0, failed: 0, processed: 0, remaining: 0 });

        let loadCalls = 0;
        const failingLoader = async () => {
            loadCalls += 1;
            throw new Error('ESM load failed');
        };
        const guardedDispatch = push.createDispatchHandler({
            blob: emptyDispatchFake.api, env: freshEnv(), loadWebPush: failingLoader
        });
        assert.equal((await invoke(guardedDispatch, { method: 'GET', headers: AUTH_HEADER })).status, 405);
        assert.equal((await invoke(guardedDispatch, { method: 'POST' })).status, 401);
        assert.equal((await invoke(guardedDispatch, { method: 'POST', headers: { Authorization: 'Bearer wrong' } })).status, 401);
        assert.equal(loadCalls, 0, 'dispatch must not load web-push before method/auth checks pass');
        const loadFailDispatch = await invoke(guardedDispatch, { method: 'POST', headers: AUTH_HEADER });
        assert.equal(loadFailDispatch.status, 500);
        assert.deepEqual(loadFailDispatch.json, { ok: false, error: 'internal_error' });
        assert.equal(loadCalls, 1);
        const noConfigDispatch = push.createDispatchHandler({
            blob: emptyDispatchFake.api, env: freshEnv({ BLOB_READ_WRITE_TOKEN: '' }), loadWebPush: failingLoader
        });
        assert.equal((await invoke(noConfigDispatch, { method: 'POST', headers: AUTH_HEADER })).status, 503);
        assert.equal(loadCalls, 1, 'dispatch config 503 must happen before loading web-push');
        console.log('OK web-push ESM dynamic import loader: injected option, real import() resolves sendNotification, default fallback, test loader-fail 502, dispatch loader-fail 500 after auth/config verified');
    }

    // ------------------------------------------------------------------
    // 9. Dispatch handler: auth, timezone/due, atomic claim, removal, isolation, budget/timeout
    // ------------------------------------------------------------------
    {
        function dispatchOptions(fake, webpush, extra = {}) {
            return { blob: fake.api, webpush, env: freshEnv(), now: () => NOW, ...extra };
        }

        // POST-only, timing-safe Bearer auth, missing config 503, empty state.
        const emptyFake = makeFake();
        const webpush = makeWebpush();
        const helper = push.createDispatchHandler(dispatchOptions(emptyFake, webpush));
        assert.equal((await invoke(helper, { method: 'GET', headers: AUTH_HEADER })).status, 405);
        const wrong = await invoke(helper, { method: 'GET', headers: AUTH_HEADER });
        assert.equal(wrong.headers.allow, 'POST');
        assert.equal((await invoke(helper, { method: 'POST' })).status, 401);
        const badAuth = await invoke(helper, { method: 'POST', headers: { Authorization: 'Bearer wrong-secret' } });
        assert.equal(badAuth.status, 401);
        assert.deepEqual(badAuth.json, { ok: false, error: 'unauthorized' });
        const lowerCaseHeader = await invoke(helper, { method: 'POST', headers: { authorization: `Bearer ${VAPID_ENV.PUSH_DISPATCH_SECRET}` } });
        assert.equal(lowerCaseHeader.status, 200);
        assert.equal((await invoke(push.createDispatchHandler({ blob: emptyFake.api, env: freshEnv({ PUSH_DISPATCH_SECRET: '' }), webpush }), {
            method: 'POST', headers: AUTH_HEADER
        })).status, 503);
        assert.equal((await invoke(push.createDispatchHandler({ blob: emptyFake.api, env: freshEnv({ VAPID_PRIVATE_KEY: '' }), webpush }), {
            method: 'POST', headers: AUTH_HEADER
        })).status, 503);
        assert.equal((await invoke(push.createDispatchHandler({ blob: emptyFake.api, env: freshEnv({ BLOB_READ_WRITE_TOKEN: '' }), webpush }), {
            method: 'POST', headers: AUTH_HEADER
        })).status, 503);
        assert.deepEqual(lowerCaseHeader.json, { ok: true, checked: 0, sent: 0, removed: 0, failed: 0, processed: 0, remaining: 0 });
        console.log('OK dispatch POST-only, timing-safe Bearer auth, missing env 503, and empty state verified');

        // Timezone/due/once-per-day/next-day.
        const bangkok = makeRecord(ENDPOINT_A, { timezone: 'Asia/Bangkok', reminderTime: '17:00' });
        const newYork = makeRecord(ENDPOINT_B, { timezone: 'America/New_York', reminderTime: '17:00' });
        const dispatchFake = makeFake(stateFromRecords(bangkok, newYork));
        const dWebpush = makeWebpush();
        const idA = push.hashEndpoint(ENDPOINT_A);
        const idB = push.hashEndpoint(ENDPOINT_B);
        const beforeDue = await invoke(push.createDispatchHandler(dispatchOptions(dispatchFake, dWebpush, {
            now: () => new Date('2026-12-16T09:00:00.000Z') // 16:00 Bangkok, 04:00 NY
        })), { method: 'POST', headers: AUTH_HEADER });
        assert.deepEqual(beforeDue.json, { ok: true, checked: 2, sent: 0, removed: 0, failed: 0, processed: 2, remaining: 0 });
        assert.equal(dWebpush.calls.length, 0);
        assert.equal(dispatchFake.readState().subs[idA].lastClaimDate, null);

        const ivBefore = dispatchFake.stateWrites().length;
        const bangkokDue = await invoke(push.createDispatchHandler(dispatchOptions(dispatchFake, dWebpush, { now: () => NOW })), {
            method: 'POST', headers: AUTH_HEADER
        });
        assert.deepEqual(bangkokDue.json, { ok: true, checked: 2, sent: 1, removed: 0, failed: 0, processed: 2, remaining: 0 });
        assert.equal(dWebpush.calls.length, 1);
        assert.equal(dWebpush.calls[0].subscription.endpoint, ENDPOINT_A);
        assert.equal(dWebpush.calls[0].payload, push.PUSH_PAYLOAD);
        assert.equal(dWebpush.calls[0].options.TTL, push.PUSH_TTL_SECONDS);
        assert.equal(dWebpush.calls[0].options.vapidDetails.privateKey, VAPID_ENV.VAPID_PRIVATE_KEY);
        const claimPut = dispatchFake.stateWrites().slice(ivBefore);
        assert.equal(claimPut.length, 1, 'one atomic claim write for one due record');
        assert.ok(claimPut[0].options.ifMatch, 'claim uses conditional ifMatch write');
        assert.equal(claimPut[0].options.allowOverwrite, true);
        const afterClaim = dispatchFake.readState();
        assert.equal(afterClaim.subs[idA].lastClaimDate, '2026-12-16');
        assert.equal(afterClaim.subs[idA].updatedAt, bangkok.updatedAt, 'dispatch must not modify updatedAt');
        assert.equal(afterClaim.subs[idA].reminderTime, bangkok.reminderTime);
        assert.equal(afterClaim.subs[idB].lastClaimDate, null, 'not-due record untouched');

        // Same day duplicate: no send, no state write beyond rate? (dispatch has no rate limit writes).
        const writesAfterClaim = dispatchFake.stateWrites().length;
        const duplicate = await invoke(push.createDispatchHandler(dispatchOptions(dispatchFake, dWebpush, { now: () => NOW })), {
            method: 'POST', headers: AUTH_HEADER
        });
        assert.deepEqual(duplicate.json, { ok: true, checked: 2, sent: 0, removed: 0, failed: 0, processed: 2, remaining: 0 });
        assert.equal(dWebpush.calls.length, 1, 'claimed record must not send twice same day');
        assert.equal(dispatchFake.stateWrites().length, writesAfterClaim, 'no claim write when already claimed/not due');

        // New York due later same UTC day (22:00 UTC = 17:00 EST).
        const nyDue = await invoke(push.createDispatchHandler(dispatchOptions(dispatchFake, dWebpush, {
            now: () => new Date('2026-12-16T22:00:00.000Z')
        })), { method: 'POST', headers: AUTH_HEADER });
        assert.deepEqual(nyDue.json, { ok: true, checked: 2, sent: 1, removed: 0, failed: 0, processed: 2, remaining: 0 });
        assert.equal(dWebpush.calls.length, 2);
        assert.equal(dWebpush.calls[1].subscription.endpoint, ENDPOINT_B);
        assert.equal(dispatchFake.readState().subs[idB].lastClaimDate, '2026-12-16');
        assert.equal(dispatchFake.readState().subs[idA].lastClaimDate, '2026-12-16');

        // Next local day resends Bangkok record.
        const nextDay = await invoke(push.createDispatchHandler(dispatchOptions(dispatchFake, dWebpush, {
            now: () => new Date('2026-12-17T10:00:00.000Z')
        })), { method: 'POST', headers: AUTH_HEADER });
        assert.deepEqual(nextDay.json, { ok: true, checked: 2, sent: 1, removed: 0, failed: 0, processed: 2, remaining: 0 });
        assert.equal(dWebpush.calls.length, 3);
        assert.equal(dWebpush.calls[2].subscription.endpoint, ENDPOINT_A);
        assert.equal(dispatchFake.readState().subs[idA].lastClaimDate, '2026-12-17');
        assert.equal(dispatchFake.readState().subs[idA].endpoint, ENDPOINT_A);

        // Boundary reminderTime 00:00 sends at local 00:00.
        const boundaryFake = makeFake(stateFromRecords(
            makeRecord(ENDPOINT_C, { timezone: 'Asia/Bangkok', reminderTime: '00:00' }),
            makeRecord(ENDPOINT_E, { timezone: 'Asia/Bangkok', reminderTime: '00:01' })
        ));
        const boundaryWebpush = makeWebpush();
        const boundary = await invoke(push.createDispatchHandler({
            blob: boundaryFake.api, env: freshEnv(), webpush: boundaryWebpush,
            now: () => new Date('2026-12-16T17:00:00.000Z') // 00:00 Bangkok Dec 17
        }), { method: 'POST', headers: AUTH_HEADER });
        assert.deepEqual(boundary.json, { ok: true, checked: 2, sent: 1, removed: 0, failed: 0, processed: 2, remaining: 0 });
        assert.equal(boundaryWebpush.calls[0].subscription.endpoint, ENDPOINT_C);
        assert.equal(boundaryFake.readState().subs[push.hashEndpoint(ENDPOINT_C)].lastClaimDate, '2026-12-17');

        // Subscribe guard: subscribing at/after reminder time claims today; immediate dispatch does not send, next day sends.
        const guardFake = makeFake();
        const guardNow = new Date('2026-12-16T10:00:00.000Z'); // 17:00 Bangkok
        const guardSub = await invoke(push.createSubscribeHandler(handlerArgs(guardFake, { now: () => guardNow })), {
            method: 'POST', body: makeSubscribeBody(ENDPOINT_D, { reminderTime: '17:00', timezone: 'Asia/Bangkok' })
        });
        assert.equal(guardSub.status, 200);
        assert.equal(guardFake.readState().subs[push.hashEndpoint(ENDPOINT_D)].lastClaimDate, '2026-12-16');
        const guardWebpush = makeWebpush();
        const rightAfterSubscribe = await invoke(push.createDispatchHandler({
            blob: guardFake.api, env: freshEnv(), webpush: guardWebpush, now: () => guardNow
        }), { method: 'POST', headers: AUTH_HEADER });
        assert.deepEqual(rightAfterSubscribe.json, { ok: true, checked: 1, sent: 0, removed: 0, failed: 0, processed: 1, remaining: 0 });
        assert.equal(guardWebpush.calls.length, 0, 'subscribe after reminder time must not cause same-day push');
        const nextDayAfterSubscribe = await invoke(push.createDispatchHandler({
            blob: guardFake.api, env: freshEnv(), webpush: guardWebpush, now: () => new Date('2026-12-17T10:00:00.000Z')
        }), { method: 'POST', headers: AUTH_HEADER });
        assert.deepEqual(nextDayAfterSubscribe.json, { ok: true, checked: 1, sent: 1, removed: 0, failed: 0, processed: 1, remaining: 0 });
        assert.equal(guardWebpush.calls.length, 1);
        console.log('OK dispatch timezone/due logic, atomic lastClaimDate once-per-local-day, next-day resend, boundary, and subscribe guard verified');

        // Concurrent dispatch claims: two simultaneous dispatches send exactly once.
        const raceFake = makeFake(stateFromRecords(makeRecord(ENDPOINT_A)));
        raceFake.hooks.get = async (pathname, options, result, files) => {
            const snapshot = files.get(pathname);
            await sleep(5);
            return {
                statusCode: 200,
                stream: new Response(snapshot.body).body,
                headers: new Headers({ etag: snapshot.etag }),
                blob: { etag: snapshot.etag }
            };
        };
        const raceWebpush = makeWebpush();
        const [d1, d2] = await Promise.all([
            invoke(push.createDispatchHandler(dispatchOptions(raceFake, raceWebpush)), { method: 'POST', headers: AUTH_HEADER }),
            invoke(push.createDispatchHandler(dispatchOptions(raceFake, raceWebpush)), { method: 'POST', headers: AUTH_HEADER })
        ]);
        assert.equal(d1.status, 200);
        assert.equal(d2.status, 200);
        assert.equal(raceWebpush.calls.length, 1, 'concurrent dispatch claim must send exactly once');
        assert.deepEqual([d1.json.sent, d2.json.sent].sort(), [0, 1]);
        assert.equal(raceFake.readState().subs[idA].lastClaimDate, '2026-12-16');
        delete raceFake.hooks.get;

        // Claim write failure / exhausted CAS conflict: no send, failed counted, not claimed (retry later sends).
        for (const mode of ['error', 'conflict']) {
            const claimFailFake = makeFake(stateFromRecords(makeRecord(ENDPOINT_A)));
            let failedPuts = 0;
            claimFailFake.hooks.put = () => {
                failedPuts += 1;
                if (mode === 'error') throw new Error('blob write failed');
                throw new vercelBlob.BlobPreconditionFailedError();
            };
            const claimFailWebpush = makeWebpush();
            const claimFailRes = await invoke(push.createDispatchHandler(dispatchOptions(claimFailFake, claimFailWebpush)), {
                method: 'POST', headers: AUTH_HEADER
            });
            assert.equal(claimFailRes.status, 200);
            assert.equal(claimFailRes.json.sent, 0, `${mode}: must not send without successful atomic claim`);
            assert.equal(claimFailWebpush.calls.length, 0);
            assert.ok(claimFailRes.json.failed >= 1 || mode === 'conflict', 'claim failure is observable');
            assert.equal(claimFailFake.readState().subs[idA].lastClaimDate, null, 'claim not recorded when write failed');
            if (mode === 'conflict') assert.equal(failedPuts, push.STATE_CAS_MAX_ATTEMPTS, 'claim CAS bounded retries');
            delete claimFailFake.hooks.put;
            const retryWebpush = makeWebpush();
            const retryRes = await invoke(push.createDispatchHandler(dispatchOptions(claimFailFake, retryWebpush)), {
                method: 'POST', headers: AUTH_HEADER
            });
            assert.deepEqual(retryRes.json, { ok: true, checked: 1, sent: 1, removed: 0, failed: 0, processed: 1, remaining: 0 });
            assert.equal(retryWebpush.calls.length, 1);
        }

        // Send failure after claim: at-most-once for the day; claims retained; next day sends.
        const sendFailFake = makeFake(stateFromRecords(makeRecord(ENDPOINT_A)));
        const sendFailWebpush = makeWebpush({ error: makePushError(500) });
        const firstFail = await invoke(push.createDispatchHandler(dispatchOptions(sendFailFake, sendFailWebpush)), {
            method: 'POST', headers: AUTH_HEADER
        });
        assert.deepEqual(firstFail.json, { ok: true, checked: 1, sent: 0, removed: 0, failed: 1, processed: 1, remaining: 0 });
        assert.ok(sendFailFake.readState().subs[idA], 'non-404/410 failure must keep record');
        assert.equal(sendFailFake.readState().subs[idA].lastClaimDate, '2026-12-16', 'claim persists after failed send');
        const sameDayRetry = await invoke(push.createDispatchHandler(dispatchOptions(sendFailFake, sendFailWebpush)), {
            method: 'POST', headers: AUTH_HEADER
        });
        assert.deepEqual(sameDayRetry.json, { ok: true, checked: 1, sent: 0, removed: 0, failed: 0, processed: 1, remaining: 0 });
        assert.equal(sendFailWebpush.calls.length, 1, 'failed send after claim must not retry same day');
        const nextDayWebpush = makeWebpush();
        const nextDayRetry = await invoke(push.createDispatchHandler(dispatchOptions(sendFailFake, nextDayWebpush, {
            now: () => new Date('2026-12-17T10:00:00.000Z')
        })), { method: 'POST', headers: AUTH_HEADER });
        assert.deepEqual(nextDayRetry.json, { ok: true, checked: 1, sent: 1, removed: 0, failed: 0, processed: 1, remaining: 0 });
        assert.equal(nextDayWebpush.calls.length, 1);

        // 404/410 remove records (no tombstone), other errors keep records and are isolated.
        const mixedFake = makeFake(stateFromRecords(
            makeRecord(ENDPOINT_A), makeRecord(ENDPOINT_B), makeRecord(ENDPOINT_C), makeRecord(ENDPOINT_D), makeRecord(ENDPOINT_E)
        ));
        const mixedWebpush = makeWebpush({
            handler: (subscription) => {
                if (subscription.endpoint === ENDPOINT_A) throw makePushError(404);
                if (subscription.endpoint === ENDPOINT_B) throw makePushError(410);
                if (subscription.endpoint === ENDPOINT_C) throw makePushError(500);
                if (subscription.endpoint === ENDPOINT_D) throw makePushError(429);
            }
        });
        const mixed = await invoke(push.createDispatchHandler(dispatchOptions(mixedFake, mixedWebpush)), {
            method: 'POST', headers: AUTH_HEADER
        });
        assert.deepEqual(mixed.json, { ok: true, checked: 5, sent: 1, removed: 2, failed: 2, processed: 5, remaining: 0 });
        const mixedState = mixedFake.readState();
        assert.equal(mixedState.subs[push.hashEndpoint(ENDPOINT_A)], undefined, '404 record removed');
        assert.equal(mixedState.subs[push.hashEndpoint(ENDPOINT_B)], undefined, '410 record removed');
        assert.ok(mixedState.subs[push.hashEndpoint(ENDPOINT_C)], '500 failure keeps record');
        assert.ok(mixedState.subs[push.hashEndpoint(ENDPOINT_D)], '429 failure keeps record');
        assert.ok(mixedState.subs[push.hashEndpoint(ENDPOINT_E)], 'successful record stays stored');
        assert.equal(mixedState.subs[push.hashEndpoint(ENDPOINT_C)].lastClaimDate, '2026-12-16', 'failed 500 record claimed for today');
        assert.deepEqual(mixedState.tombstones, {}, 'dispatch removal must not create tombstones');

        // Tombstoned record skipped before send.
        const tombFake = makeFake(fullState({
            subs: { [idA]: makeRecord(ENDPOINT_A) },
            tombstones: { [idA]: NOW.toISOString() }
        }));
        const tombWebpush = makeWebpush();
        const tombDispatch = await invoke(push.createDispatchHandler(dispatchOptions(tombFake, tombWebpush)), {
            method: 'POST', headers: AUTH_HEADER
        });
        assert.deepEqual(tombDispatch.json, { ok: true, checked: 0, sent: 0, removed: 0, failed: 0, processed: 1, remaining: 0 });
        assert.equal(tombWebpush.calls.length, 0, 'tombstoned record must never send');

        // Budget: stamps exceed budget before second record; clamped send timeout; remaining reported; next run sends remainder.
        const budgetFake = makeFake(stateFromRecords(makeRecord(ENDPOINT_A), makeRecord(ENDPOINT_B)));
        const budgetTicks = [0, 0, 0, 0, 10];
        let budgetTickIdx = 0;
        const budgetNow = () => budgetTicks[Math.min(budgetTickIdx++, budgetTicks.length - 1)];
        const budgetWebpush = makeWebpush();
        const budgetRes = await invoke(push.createDispatchHandler(dispatchOptions(budgetFake, budgetWebpush, {
            budgetMs: 10, monotonicNow: budgetNow
        })), { method: 'POST', headers: AUTH_HEADER });
        assert.deepEqual(budgetRes.json, { ok: true, checked: 1, sent: 1, removed: 0, failed: 0, processed: 1, remaining: 1 });
        assert.equal(budgetWebpush.calls.length, 1);
        assert.equal(budgetWebpush.calls[0].options.timeout, 10, 'send timeout must be clamped to remaining budget');
        assert.equal(budgetFake.readState().subs[idB].lastClaimDate, null, 'unprocessed record must remain claimable');
        const budgetNextWebpush = makeWebpush();
        const budgetNext = await invoke(push.createDispatchHandler(dispatchOptions(budgetFake, budgetNextWebpush, {
            now: () => new Date('2026-12-16T10:00:00.000Z')
        })), { method: 'POST', headers: AUTH_HEADER });
        assert.deepEqual(budgetNext.json, { ok: true, checked: 2, sent: 1, removed: 0, failed: 0, processed: 2, remaining: 0 });
        assert.equal(budgetNextWebpush.calls[0].subscription.endpoint, ENDPOINT_B);

        // No remaining budget before claim: stop without claiming or sending.
        {
            const preClaimFake = makeFake(stateFromRecords(makeRecord(ENDPOINT_A)));
            const ticks = [0, 0, 100];
            let idx = 0;
            const preClaimWebpush = makeWebpush();
            const preClaimRes = await invoke(push.createDispatchHandler(dispatchOptions(preClaimFake, preClaimWebpush, {
                budgetMs: 50, monotonicNow: () => ticks[Math.min(idx++, ticks.length - 1)]
            })), { method: 'POST', headers: AUTH_HEADER });
            assert.deepEqual(preClaimRes.json, { ok: true, checked: 1, sent: 0, removed: 0, failed: 0, processed: 0, remaining: 1 });
            assert.equal(preClaimWebpush.calls.length, 0, 'no send when budget runs out before claim');
            assert.equal(preClaimFake.stateWrites().length, 0, 'no claim write when budget runs out before claim');
            assert.equal(preClaimFake.readState().subs[idA].lastClaimDate, null, 'record remains unclaimed');
        }

        // Budget runs out after claim but before send: claim is reverted, no send, remaining reported.
        {
            const postClaimFake = makeFake(stateFromRecords(makeRecord(ENDPOINT_A)));
            const ticks = [0, 0, 0, 100];
            let idx = 0;
            const postClaimWebpush = makeWebpush();
            const postClaimRes = await invoke(push.createDispatchHandler(dispatchOptions(postClaimFake, postClaimWebpush, {
                budgetMs: 50, monotonicNow: () => ticks[Math.min(idx++, ticks.length - 1)]
            })), { method: 'POST', headers: AUTH_HEADER });
            assert.deepEqual(postClaimRes.json, { ok: true, checked: 1, sent: 0, removed: 0, failed: 0, processed: 0, remaining: 1 });
            assert.equal(postClaimWebpush.calls.length, 0, 'no send when budget runs out after claim');
            assert.equal(postClaimFake.readState().subs[idA].lastClaimDate, null, 'claim reverted so next run can send');
            assert.equal(postClaimFake.stateWrites().length, 2, 'claim write + revert write');
        }

        // Send timeout is clamped to the remaining budget (5000ms cap).
        {
            const clampFake = makeFake(stateFromRecords(makeRecord(ENDPOINT_A)));
            const ticks = [0, 0, 0, 40];
            let idx = 0;
            const clampWebpush = makeWebpush();
            const clampRes = await invoke(push.createDispatchHandler(dispatchOptions(clampFake, clampWebpush, {
                budgetMs: 100, sendTimeoutMs: 5000, monotonicNow: () => ticks[Math.min(idx++, ticks.length - 1)]
            })), { method: 'POST', headers: AUTH_HEADER });
            assert.deepEqual(clampRes.json, { ok: true, checked: 1, sent: 1, removed: 0, failed: 0, processed: 1, remaining: 0 });
            assert.equal(clampWebpush.calls[0].options.timeout, 60, 'effective send timeout = min(5000, remaining budget)');
        }

        // Budget runs out before 404/410 record delete: skip delete and report remaining.
        {
            const delFake = makeFake(stateFromRecords(makeRecord(ENDPOINT_A)));
            const ticks = [0, 0, 0, 0, 100];
            let idx = 0;
            const delWebpush = makeWebpush({ error: makePushError(404) });
            const delRes = await invoke(push.createDispatchHandler(dispatchOptions(delFake, delWebpush, {
                budgetMs: 100, sendTimeoutMs: 5000, monotonicNow: () => ticks[Math.min(idx++, ticks.length - 1)]
            })), { method: 'POST', headers: AUTH_HEADER });
            assert.deepEqual(delRes.json, { ok: true, checked: 1, sent: 0, removed: 0, failed: 1, processed: 1, remaining: 0 });
            assert.ok(delFake.readState().subs[idA], '404 record delete deferred when budget exhausted');
            assert.equal(delFake.stateWrites().length, 1, 'only claim write; delete skipped');
            const nextDayDelFake = makeFake(delFake.readState());
            const nextDelRes = await invoke(push.createDispatchHandler(dispatchOptions(nextDayDelFake, makeWebpush({ error: makePushError(404) }), {
                now: () => new Date('2026-12-17T10:00:00.000Z')
            })), { method: 'POST', headers: AUTH_HEADER });
            assert.deepEqual(nextDelRes.json, { ok: true, checked: 1, sent: 0, removed: 1, failed: 0, processed: 1, remaining: 0 });
            assert.equal(nextDayDelFake.readState().subs[idA], undefined, 'delete completes on next run');
        }

        // Per-send timeout: hanging push is bounded and counts failed with claim kept (at-most-once).
        const hangFake = makeFake(stateFromRecords(makeRecord(ENDPOINT_A)));
        const hangStart = Date.now();
        const hangDispatch = await invoke(push.createDispatchHandler(dispatchOptions(hangFake, makeWebpush({ hang: true }), {
            sendTimeoutMs: 30
        })), { method: 'POST', headers: AUTH_HEADER });
        assert.deepEqual(hangDispatch.json, { ok: true, checked: 1, sent: 0, removed: 0, failed: 1, processed: 1, remaining: 0 });
        assert.ok(Date.now() - hangStart < 2000, 'per-send timeout bounds hanging dispatch');
        assert.equal(hangFake.readState().subs[idA].lastClaimDate, '2026-12-16', 'timed-out send keeps daily claim');

        // Dispatch state read failure returns 503 state_unavailable; never sends.
        const readFailFake = makeFake(stateFromRecords(makeRecord(ENDPOINT_A)));
        readFailFake.hooks.get = () => { throw new Error('blob down'); };
        const readFailWebpush = makeWebpush();
        const readFail = await invoke(push.createDispatchHandler(dispatchOptions(readFailFake, readFailWebpush)), {
            method: 'POST', headers: AUTH_HEADER
        });
        assert.equal(readFail.status, 503);
        assert.deepEqual(readFail.json, { ok: false, error: 'state_unavailable' });
        assert.equal(readFailWebpush.calls.length, 0);
        console.log('OK dispatch atomic claims (concurrent single winner, claim failure/CAS conflict blocks send, failed send at-most-once), 404/410 removal without tombstones, isolation, budget/remaining, timeout, state failure 503 verified');
    }

    // ------------------------------------------------------------------
    // 14. Service Worker VM tests (v68, push, click, /api bypass, pushsubscriptionchange)
    // ------------------------------------------------------------------
    {
        const swCode = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
        assert.match(swCode, /const CACHE_NAME = 'salaryhub-v69';/, 'sw.js cache must be bumped to salaryhub-v69');
        assert.equal(swCode.includes('salaryhub-v68'), false, 'old v68 cache version must not remain');
        assert.equal(swCode.includes('salaryhub-v67'), false, 'old v67 cache version must not remain');
        assert.equal(swCode.includes('salaryhub-v66'), false, 'old v66 cache version must not remain');
        assert.equal(swCode.includes('salaryhub-v65'), false, 'old v65 cache version must not remain');
        assert.equal(swCode.includes('salaryhub-v64'), false, 'old v64 cache version must not remain');
        assert.equal(swCode.includes('salaryhub-v63'), false, 'old v63 cache version must not remain');
        assert.equal(swCode.includes('salaryhub-v62'), false, 'old v62 cache version must not remain');
        assert.equal(swCode.includes('salaryhub-v61'), false, 'old v61 cache version must not remain');
        assert.equal(swCode.includes('salaryhub-v60'), false, 'old v60 cache version must not remain');
        assert.match(swCode, /addEventListener\('pushsubscriptionchange'/, 'sw.js must handle pushsubscriptionchange');
        assert.match(swCode, /\/api\/push\/public-key/, 'SW must fetch public key for resubscribe');
        assert.match(swCode, /\/api\/push\/resubscribe/, 'SW must call resubscribe endpoint');
        assert.match(swCode, /salaryhub-push-endpoint-changed/, 'SW must postMessage endpoint change to clients');
        assert.match(swCode, /postMessage/, 'SW must notify window clients after resubscribe');

        function loadSw(options = {}) {
            const listeners = {};
            const calls = { notifications: [], opened: [], fetch: [] };
            const nav = { clients: [], openWindow: async (url) => { calls.opened.push(url); return null; } };
            const self = {
                location: { origin: 'https://mysalary-hazel.vercel.app' },
                addEventListener(type, fn) { listeners[type] = fn; },
                skipWaiting: () => Promise.resolve(),
                clients: nav,
                registration: {
                    showNotification: async (title, notifOptions) => { calls.notifications.push({ title, options: notifOptions }); },
                    pushManager: {
                        subscribe: async (subscribeOptions) => {
                            calls.subscribed = subscribeOptions;
                            if (options.subscribeError) throw options.subscribeError;
                            return options.newSubscriptionResult;
                        },
                        getSubscription: async () => null
                    }
                }
            };
            const sandbox = {
                self,
                caches: {
                    open: async () => ({ addAll: async () => {}, put: async () => {} }),
                    keys: async () => [],
                    delete: async () => true,
                    match: async () => undefined
                },
                fetch: async (url, fetchOptions) => {
                    calls.fetch.push({ url, options: fetchOptions || {} });
                    if (options.fetchImpl) return options.fetchImpl(url, fetchOptions);
                    return { ok: true, status: 200, json: async () => ({ ok: true }) };
                },
                URL,
                atob: (input) => Buffer.from(input, 'base64').toString('binary'),
                Uint8Array,
                Response,
                console,
                setTimeout,
                clearTimeout
            };
            vm.createContext(sandbox);
            vm.runInContext(swCode, sandbox, { filename: 'sw.js' });
            return { sandbox, listeners, calls, self };
        }

        // push handler: valid payload + safe fallback on invalid/empty JSON.
        const sw1 = loadSw();
        const pushEvents = [
            { data: { json: () => ({ title: 'SalaryHub', body: 'วันนี้คุณทำโอทีหรือไม่? แตะเพื่อบันทึก' }) } },
            { data: { json: () => { throw new Error('bad json'); } } },
            { data: null }
        ];
        for (const ev of pushEvents) {
            let waited = null;
            ev.waitUntil = (p) => { waited = p; };
            sw1.listeners.push(ev);
            await waited;
        }
        assert.equal(sw1.calls.notifications.length, 3);
        assert.equal(sw1.calls.notifications[0].title, 'SalaryHub');
        assert.deepEqual(Object.keys(sw1.calls.notifications[0].options).sort(), ['badge', 'body', 'data', 'icon', 'tag', 'vibrate'], 'push notification must keep all existing options and add vibrate');
        for (const notification of sw1.calls.notifications) {
            assert.match(notification.title, /^SalaryHub$/);
            assert.ok(notification.options.body.includes('โอที'));
            assert.equal(notification.options.icon, './icon-192.png');
            assert.equal(notification.options.badge, './icon-192.png');
            assert.equal(notification.options.tag, 'salaryhub-ot-reminder');
            assert.equal(notification.options.data.url, './');
            assert.deepEqual(Object.keys(notification.options.data), ['url']);
            assert.deepEqual(Array.from(notification.options.vibrate), [200, 100, 200], 'push notification must use vibration pattern [200, 100, 200]');
        }

        // notificationclick: focus existing same-origin window else openWindow('./').
        let focused = 0;
        const sw2 = loadSw();
        sw2.self.clients.matchAll = async () => [
            { url: 'https://other.example/app', focus: async () => 'wrong' },
            { url: 'https://mysalary-hazel.vercel.app/', focus: async () => { focused += 1; return 'focused'; } }
        ];
        let clickWait = null;
        let closed = 0;
        sw2.listeners.notificationclick({
            notification: { close: () => { closed += 1; } },
            waitUntil: (p) => { clickWait = p; }
        });
        await clickWait;
        assert.equal(closed, 1);
        assert.equal(focused, 1);
        assert.equal(sw2.calls.opened.length, 0);

        const sw3 = loadSw();
        sw3.self.clients.matchAll = async () => [];
        let openWait = null;
        sw3.listeners.notificationclick({
            notification: { close: () => {} },
            waitUntil: (p) => { openWait = p; }
        });
        await openWait;
        assert.deepEqual(sw3.calls.opened, ['./']);

        // fetch handler bypasses every /api/ request.
        let respondWithCalled = false;
        const bypassEvent = {
            request: { method: 'GET', url: 'https://mysalary-hazel.vercel.app/api/push/public-key' },
            respondWith: () => { respondWithCalled = true; }
        };
        sw1.listeners.fetch(bypassEvent);
        assert.equal(respondWithCalled, false, 'SW fetch handler must not intercept /api/ requests');

        // pushsubscriptionchange: fetch public key, resubscribe with old options + applicationServerKey, POST resubscribe.
        const oldEndpoint = ENDPOINT_A;
        const newEndpoint = ENDPOINT_B;
        const keyBytes = Uint8Array.from([1, 2, 3, 4, 250, 251, 252]);
        const keyB64 = Buffer.from(keyBytes).toString('base64url');
        const newSub = {
            endpoint: newEndpoint,
            options: { userVisibleOnly: true },
            toJSON() {
                return {
                    endpoint: newEndpoint,
                    expirationTime: null,
                    keys: { p256dh: makeP256dh(31), auth: makeAuth(32) }
                };
            }
        };
        const sw4 = loadSw({
            newSubscriptionResult: newSub,
            fetchImpl: async (url) => {
                if (url === '/api/push/public-key') return { ok: true, status: 200, json: async () => ({ ok: true, publicKey: keyB64 }) };
                if (url === '/api/push/resubscribe') return { ok: true, status: 200, json: async () => ({ ok: true }) };
                throw new Error('unexpected fetch ' + url);
            }
        });
        const postedMessages = [];
        sw4.self.clients.matchAll = async () => [{ postMessage: (message) => postedMessages.push(message) }];
        let changeWait = null;
        sw4.listeners.pushsubscriptionchange({
            oldSubscription: { endpoint: oldEndpoint, options: { userVisibleOnly: true } },
            waitUntil: (p) => { changeWait = p; }
        });
        await changeWait;
        assert.equal(postedMessages.length, 1, 'SW must notify clients after resubscribe succeeds');
        assert.equal(postedMessages[0].type, 'salaryhub-push-endpoint-changed');
        assert.equal(postedMessages[0].oldEndpoint, oldEndpoint);
        assert.equal(postedMessages[0].endpoint, newEndpoint);
        assert.ok(sw4.calls.subscribed, 'SW must resubscribe when no newSubscription provided');
        assert.equal(sw4.calls.subscribed.userVisibleOnly, true);
        assert.deepEqual(Array.from(sw4.calls.subscribed.applicationServerKey), Array.from(keyBytes));
        assert.equal(sw4.calls.fetch.length, 2);
        assert.equal(sw4.calls.fetch[0].url, '/api/push/public-key');
        assert.equal(sw4.calls.fetch[1].url, '/api/push/resubscribe');
        assert.equal(sw4.calls.fetch[1].options.method, 'POST');
        assert.equal(sw4.calls.fetch[1].options.headers['Content-Type'], 'application/json');
        const resubBody = JSON.parse(sw4.calls.fetch[1].options.body);
        assert.deepEqual(resubBody, {
            oldEndpoint,
            subscription: {
                endpoint: newEndpoint,
                expirationTime: null,
                keys: { p256dh: makeP256dh(31), auth: makeAuth(32) }
            }
        });

        // Uses event.newSubscription when browser provides it (still fetches key + posts resubscribe).
        const sw5 = loadSw({
            newSubscriptionResult: newSub,
            fetchImpl: async (url) => {
                if (url === '/api/push/public-key') return { ok: true, status: 200, json: async () => ({ ok: true, publicKey: keyB64 }) };
                return { ok: true, status: 200, json: async () => ({ ok: true }) };
            }
        });
        let changeWait2 = null;
        sw5.listeners.pushsubscriptionchange({
            oldSubscription: { endpoint: oldEndpoint, options: { userVisibleOnly: true } },
            newSubscription: newSub,
            waitUntil: (p) => { changeWait2 = p; }
        });
        await changeWait2;
        assert.equal(sw5.calls.subscribed, undefined, 'provided newSubscription avoids duplicate subscribe()');
        assert.equal(sw5.calls.fetch[1].url, '/api/push/resubscribe');

        // Failure paths stay contained: public-key failure and missing oldSubscription do nothing further.
        const sw6 = loadSw({
            fetchImpl: async (url) => {
                if (url === '/api/push/public-key') return { ok: false, status: 503, json: async () => ({ ok: false }) };
                throw new Error('unexpected fetch ' + url);
            }
        });
        let changeWait3 = null;
        sw6.listeners.pushsubscriptionchange({
            oldSubscription: { endpoint: oldEndpoint, options: { userVisibleOnly: true } },
            waitUntil: (p) => { changeWait3 = p; }
        });
        await changeWait3;
        assert.equal(sw6.calls.subscribed, undefined);
        assert.equal(sw6.calls.fetch.length, 1);

        const sw7 = loadSw();
        let changeWait4 = null;
        sw7.listeners.pushsubscriptionchange({
            waitUntil: (p) => { changeWait4 = p; }
        });
        await changeWait4;
        assert.equal(sw7.calls.fetch.length, 0);
        console.log('OK sw.js v69 push/notificationclick/fetch /api bypass/pushsubscriptionchange behavior verified in VM');
    }

    // ------------------------------------------------------------------
    // 15. Client helpers, UI markup, privacy, timeout, busy lock, rollback, reconcile, 404 resync
    // ------------------------------------------------------------------
    {
        const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
        const appCode = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
        const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
        for (const id of ['pushNotificationSubgroup', 'pushStatusPill', 'pushStatusLabel', 'pushStatusText', 'btnTogglePush', 'pushToggleLabel', 'btnTestPushNotification']) {
            assert.ok(html.includes(`id="${id}"`), `index.html must contain #${id}`);
        }
        const pushSectionStart = appCode.indexOf('function base64UrlToUint8Array(');
        const pushSectionEnd = appCode.indexOf('function initOtPromptListeners()');
        assert.ok(pushSectionStart > 0 && pushSectionEnd > pushSectionStart);
        const pushSection = appCode.slice(pushSectionStart, pushSectionEnd);
        for (const endpoint of ['/api/push/public-key', '/api/push/subscribe', '/api/push/unsubscribe', '/api/push/test']) {
            assert.ok(appCode.includes(endpoint), `app.js must use ${endpoint}`);
        }
        assert.match(appCode, /function base64UrlToUint8Array\(/, 'app.js must contain base64url helper');
        assert.match(appCode, /function buildPushSubscriptionPayload\(/, 'app.js must contain subscription payload builder');
        assert.match(appCode, /function getPushSupportInfo\(/, 'app.js must contain support detection helper');
        assert.match(appCode, /userVisibleOnly:\s*true[\s\S]{0,120}applicationServerKey/, 'push subscribe must use userVisibleOnly and applicationServerKey');
        assert.match(pushSection, /visibilitychange/, 'push section must reconcile on visibilitychange');
        assert.match(pushSection, /savePushLocalState\([^)]*\)[\s\S]{0,80}if\s*\(!saved\)|const saved = savePushLocalState/, 'client must handle local save failure');
        assert.match(pushSection, /rollbackPushSubscription/, 'client must roll back failed subscriptions');
        assert.match(pushSection, /pushActionBusy/, 'client must have busy lock');
        assert.match(pushSection, /AbortController|withPushTimeout/, 'client API calls must be bounded with timeouts');
        assert.match(pushSection, /status === 404|\.status === 404/, 'test flow must handle 404 by resyncing');
        assert.match(pushSection, /salary_hub_push_pending_unsubs|pushPendingUnsubs/, 'client must keep pending opt-out outbox');
        assert.match(pushSection, /addEventListener\('online'/, 'pending opt-out outbox must retry on online');
        assert.match(pushSection, /salaryhub-push-endpoint-changed/, 'client must handle SW endpoint-changed message');
        assert.match(pushSection, /flushPendingPushUnsubs/, 'client must flush pending opt-out outbox');
        assert.ok(pushSection.includes('state.otPromptConfig.time') && pushSection.includes('state.otPromptConfig.enabled'), 'push may only use reminder time and enabled flag from OT config');
        assert.ok(pushSection.includes('salary_hub_push_state') === false && appCode.includes("pushState: 'salary_hub_push_state'"), 'push localStorage key must be separate');
        assert.ok(css.includes('.push-settings-card'));
        assert.ok(!pushSection.includes('expenses') && !pushSection.includes('monthlyData') && !pushSection.includes('history'), 'push client must not send salary/expense/history data');
        assert.match(appCode, /Content-Type': 'application\/json'|Content-Type": "application\/json"/);
        console.log('OK client UI markup, helpers, endpoints, busy/timeout/rollback code, and privacy boundaries verified');

        // OT reminder settings page redesign checks (mobile-first summary, concise copy, accessible controls, theme contrast, menu badge)
        const otPanelStart = html.indexOf('id="otPromptSettingsPanel"');
        const otPanelEnd = html.indexOf('<!-- Mobile Bottom Navigation', otPanelStart);
        assert.ok(otPanelStart > 0 && otPanelEnd > otPanelStart, 'OT prompt settings panel must exist before mobile nav');
        const otPanel = html.slice(otPanelStart, otPanelEnd);
        const allIds = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
        const dupIds = allIds.filter((id, idx) => allIds.indexOf(id) !== idx);
        assert.deepEqual(dupIds, [], 'index.html must not contain duplicate IDs after redesign');
        for (const id of [
            'otPromptSettingsPanel', 'otPromptStatusPill', 'otPromptStatusLabel', 'setOtPromptEnabled',
            'toggleOtPromptText', 'setOtPromptTime', 'otPromptTodayDateLabel', 'otPromptTodayStatusText',
            'btnResetTodayOtPrompt', 'btnTestOtPrompt', 'pushNotificationSubgroup', 'pushStatusPill',
            'pushStatusLabel', 'pushStatusText', 'btnTogglePush', 'pushToggleLabel', 'btnTestPushNotification',
            'otPromptMenuBadge', 'otSummaryAppStatus', 'otSummaryPushStatus', 'otSummaryNote', 'pushDisabledHint'
        ]) {
            assert.ok(html.includes(`id="${id}"`), `redesigned index.html must keep #${id}`);
        }
        // Order: summary card -> in-app section -> outside-app push section -> today/tools section.
        const orderMarkers = ['ot-summary-card', 'id="otInAppTitle"', 'id="pushNotificationSubgroup"', 'id="otToolsTitle"'];
        const orderIdx = orderMarkers.map((marker) => otPanel.indexOf(marker));
        assert.ok(orderIdx.every((idx) => idx >= 0), 'all four OT page sections must exist');
        assert.deepEqual([...orderIdx].sort((a, b) => a - b), orderIdx, 'page order must be summary, in-app, push, today/tools');
        // Removed verbose/technical copy must stay gone; short privacy + details copy present.
        assert.equal(otPanel.includes('In-App Prompt'), false, 'technical In-App Prompt label must be removed');
        assert.equal(otPanel.includes('การทำงานของการแจ้งเตือน'), false, 'long explanation heading must be removed');
        assert.equal(otPanel.includes('เด้งถามเมื่อเปิดแอพตามเวลาที่กำหนด'), false, 'redundant subtitle must be removed');
        assert.equal(otPanel.includes('timezone'), false, 'technical timezone wording must not be shown in UI');
        assert.match(otPanel, /<details class="ot-help-details">[\s\S]*?<span>รายละเอียดการทำงาน<\/span>[\s\S]*?otPromptConfigHours/, 'long explanation must be collapsed in details with hours span kept');
        assert.ok(otPanel.includes('ส่งเฉพาะข้อมูลสมัครรับแจ้งเตือน ไม่ส่งข้อมูลเงินเดือน'), 'accurate short privacy note must remain');
        assert.equal(otPanel.includes('เก็บเฉพาะข้อมูลสมัครรับแจ้งเตือน'), false, 'overbroad privacy wording must be replaced');
        assert.ok(otPanel.includes('รับแจ้งเตือนแม้ไม่ได้เปิดแอป (ต้องมีอินเทอร์เน็ต)'), 'push summary copy must be concise');
        assert.ok(otPanel.includes('ส่งแจ้งเตือนทดสอบ'), 'secondary test button copy must distinguish it from primary toggle');
        assert.ok(otPanel.includes('รีเซ็ตวันนี้') && otPanel.includes('ทดสอบเด้งถาม'), 'today tools must use short ghost action labels');
        // Accessible controls: type=button, labels, aria state/description, 44px+ touch targets, switch/theme/focus/reduced-motion CSS.
        for (const actionId of ['btnTogglePush', 'btnTestPushNotification', 'btnResetTodayOtPrompt', 'btnTestOtPrompt']) {
            assert.match(otPanel, new RegExp(`<button type="button"[^>]*id="${actionId}"`), `#${actionId} must be type=button`);
        }
        assert.match(otPanel, /id="btnTogglePush"[^>]*aria-pressed="false"[^>]*aria-describedby="pushStatusText"/);
        assert.match(otPanel, /id="btnTestPushNotification"[^>]*disabled[^>]*aria-describedby="pushStatusText"/);
        assert.equal(otPanel.includes('aria-describedby="pushStatusText pushDisabledHint"'), false, 'hint must be bound dynamically only when shown');
        assert.match(otPanel, /<label class="ot-row-label" for="setOtPromptEnabled">/);
        assert.match(otPanel, /<label class="ot-row-label" for="setOtPromptTime">/);
        assert.match(otPanel, /<input type="checkbox" id="setOtPromptEnabled" checked aria-label="เปิดหรือปิดการเตือนในแอป">/);
        assert.match(otPanel, /<div class="glass-card ot-summary-card" role="group" aria-label="สรุปการเตือน">/);
        assert.ok(otPanel.includes('id="pushDisabledHint" hidden'), 'disabled reason hint must exist hidden by default');
        assert.match(css, /#otPromptSettingsPanel \.ot-summary-card/);
        assert.match(css, /#otPromptSettingsPanel \.ot-switch input:checked \+ \.ot-switch-track/);
        assert.match(css, /#otPromptSettingsPanel \.ot-main-btn,[\s\S]{0,160}height: auto;[\s\S]{0,80}min-height: 46px/);
        assert.match(css, /#otPromptSettingsPanel \.ot-main-btn \{[\s\S]{0,80}min-height: 48px/);
        assert.match(css, /#otPromptSettingsPanel \.btn:focus-visible/);
        assert.match(css, /#otPromptSettingsPanel \.ot-switch input:focus-visible \+ \.ot-switch-track/);
        assert.match(css, /\[data-theme="light"\] #otPromptSettingsPanel \.pin-status-pill\.active/);
        assert.match(css, /\[data-theme="light"\] #otPromptSettingsPanel \.ot-main-btn\.btn-secondary \{[\s\S]{0,240}background: #f1f5f9;[\s\S]{0,120}border: 1\.5px solid #64748b;/, 'light-mode enabled toggle secondary must have visible surface/border on white card');
        assert.match(css, /\[data-theme="light"\] #otPromptSettingsPanel \.ot-secondary-btn \{[\s\S]{0,180}border-color: #0f766e;[\s\S]{0,60}background: #f8fafc;/, 'light-mode test secondary button must be outlined on white card');
        assert.match(css, /\[data-theme="light"\] #otPromptSettingsPanel \.ot-secondary-btn:disabled \{[\s\S]{0,180}border-color: #94a3b8;[\s\S]{0,60}background: #f1f5f9;/, 'light-mode disabled test secondary button must remain visible');
        assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]{0,220}#otPromptSettingsPanel/);
        assert.match(css, /\.settings-cat-btn\[data-settings-page="otPrompt"\] \{[\s\S]{0,80}min-height: 56px/);
        assert.match(css, /\.settings-cat-btn\[data-settings-page="otPrompt"\] \.settings-row-badge\.active/);
        assert.match(appCode, /otSummaryAppStatus/, 'syncOtPromptSettingsUI must update summary app status');
        assert.match(appCode, /otSummaryPushStatus/, 'syncPushSettingsUI must update summary push status');
        assert.match(appCode, /pushDisabledHint/, 'syncPushSettingsUI must populate disabled reason hint');
        assert.match(appCode, /hintForToggle[\s\S]{0,160}hintForTest/, 'hint must bind only to buttons actually disabled');
        assert.match(appCode, /รอซิงก์กับเซิร์ฟเวอร์ก่อน จึงจะทดสอบได้/, 'pending sync hint must describe the real meaning');
        for (const staleReason of ['รอปิดการแจ้งเตือนเดิมกับเซิร์ฟเวอร์ก่อน', 'กำลังซิงก์กับเซิร์ฟเวอร์ กรุณารอสักครู่']) {
            assert.equal(appCode.includes(staleReason), false, `duplicate disabled hint must be removed: ${staleReason}`);
        }
        assert.match(appCode, /settings-row-badge active/, 'menu badge must reflect enabled state class');
        assert.match(appCode, /ot-today-answer is-yes/, 'today answer colors must use themeable classes');
        // Built www files must match root HTML/CSS/JS if www exists (run npm run build after edits).
        for (const rel of ['index.html', 'style.css', 'app.js', 'sw.js']) {
            const wwwFile = path.join(ROOT, 'www', rel);
            if (fs.existsSync(wwwFile)) {
                assert.equal(fs.readFileSync(wwwFile, 'utf8'), fs.readFileSync(path.join(ROOT, rel), 'utf8'), `www/${rel} must match root (run npm run build)`);
            }
        }
        console.log('OK OT reminder UI redesign: preserved IDs, summary/order, concise copy/details, accessible controls, theme/focus/reduced-motion CSS, menu badge, www sync verified');
    }

    // ------------------------------------------------------------------
    // 15b. Light-mode OT prompt modal colors (bright white card, scoped to #otPromptModal, WCAG AA contrast)
    // ------------------------------------------------------------------
    {
        const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
        const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
        // Modal markup/classes targeted by the light-mode rules must stay intact (no HTML/logic changes needed).
        for (const snippet of [
            '<div class="modal" id="otPromptModal">',
            '<div class="modal-content glass-panel ot-prompt-modal-content">',
            'class="ot-prompt-icon-badge"',
            'class="ot-prompt-date-badge" id="otPromptDateBadge"',
            'class="close-btn" id="closeOtPromptModalBtn"',
            'class="btn btn-primary ot-btn-confirm" id="btnOtPromptYes"',
            'class="btn btn-secondary ot-btn-skip" id="btnOtPromptNo"',
            'class="ot-prompt-later-btn" id="btnOtPromptLater"'
        ]) {
            assert.ok(html.includes(snippet), `OT prompt modal markup must keep: ${snippet}`);
        }
        const markerIndex = css.lastIndexOf('/*', css.lastIndexOf('Light mode: OT prompt modal (bright clean white card)'));
        assert.ok(markerIndex > 0, 'light-mode OT prompt CSS section must exist at end of style.css');
        // Slice only this section: stop at the next top-level section divider so later blocks (e.g. New Expense modal) stay out of scope.
        const stopIdx = css.indexOf('/* ====', markerIndex + 10);
        const lightCssRaw = css.slice(markerIndex, stopIdx === -1 ? undefined : stopIdx);
        const lightCss = lightCssRaw.replace(/\/\*[\s\S]*?\*\//g, '');
        assert.equal(/@media|@keyframes/.test(lightCss), false, 'OT prompt light-mode block must contain plain scoped rules only');
        const ruleMap = new Map();
        for (const match of lightCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
            const selectors = match[1].split(',').map((s) => s.trim()).filter(Boolean);
            const body = match[2].trim();
            for (const selector of selectors) {
                assert.ok(selector.startsWith('[data-theme="light"] #otPromptModal'), `OT prompt light rule must be scoped to [data-theme="light"] #otPromptModal: ${selector}`);
                assert.equal(ruleMap.has(selector), false, `duplicate light rule: ${selector}`);
                ruleMap.set(selector, body);
            }
        }
        const bodyOf = (suffix) => ruleMap.get(`[data-theme="light"] #otPromptModal${suffix}`) || '';
        const has = (suffix, re, label) => assert.match(bodyOf(suffix), re, `light-mode OT prompt ${label}`);
        // Overlay + card: bright clean white surface, soft border/shadow, dark readable text.
        has('', /background:\s*rgba\(15,\s*23,\s*42,\s*0\.52\);/, 'overlay must be slightly lighter than dark backdrop');
        has(' .ot-prompt-modal-content', /background:\s*#ffffff;/, 'card must be clean white');
        has(' .ot-prompt-modal-content', /border:\s*1px solid #e2e8f0;/, 'card border must be soft light');
        has(' .ot-prompt-modal-content', /box-shadow:\s*0 24px 64px rgba\(15,\s*23,\s*42,\s*0\.26\)/, 'card must have soft deeper shadow');
        has(' .ot-prompt-title', /color:\s*#0f172a;/, 'title must be dark');
        has(' .ot-prompt-desc', /color:\s*#475569;/, 'description must be readable');
        // Close button, icon badge, date badge.
        has(' .ot-prompt-header .close-btn', /background:\s*#f1f5f9;[\s\S]*border:\s*1px solid #e2e8f0;[\s\S]*color:\s*#475569;/, 'close button light surface/icon');
        has(' .ot-prompt-header .close-btn:hover', /background:\s*#e2e8f0;[\s\S]*color:\s*#0f172a;/, 'close button hover');
        has(' .ot-prompt-icon-badge', /background:\s*linear-gradient\(135deg, #eff6ff, #dbeafe\);[\s\S]*border:\s*1px solid #bfdbfe;[\s\S]*color:\s*#005bb5;/, 'clock badge light blue surface/border/icon');
        has(' .ot-prompt-date-badge', /background:\s*#f1f5f9;[\s\S]*border:\s*1px solid #e2e8f0;[\s\S]*color:\s*#334155;/, 'date badge light surface/border/text');
        // Buttons: primary blue stays vivid but AA; skip gets clear outline; later darkens.
        has(' .ot-btn-confirm', /background:\s*linear-gradient\(135deg, #0066cc, #0052a3\);[\s\S]*color:\s*#ffffff;/, 'primary confirm stays vivid blue with white text');
        has(' .ot-btn-confirm:hover', /background:\s*linear-gradient\(135deg, #005bb5, #004a94\);[\s\S]*filter:\s*none;/, 'primary confirm hover stays dark enough');
        has(' .ot-btn-skip', /background:\s*#f8fafc;[\s\S]*border:\s*1px solid #7b8794;[\s\S]*color:\s*#0f172a;/, 'skip button clear light surface/border/text');
        has(' .ot-btn-skip:hover', /background:\s*#f1f5f9;[\s\S]*border-color:\s*#64748b;[\s\S]*color:\s*#0f172a;/, 'skip button hover');
        has(' .ot-prompt-later-btn', /color:\s*#475569;/, 'later button darker text');
        has(' .ot-prompt-later-btn:hover', /color:\s*#0f172a;[\s\S]*background:\s*#f8fafc;/, 'later button hover');
        // Dark-mode base rules untouched: original dark card/shadow still present before the light block.
        const darkCss = css.slice(0, markerIndex);
        assert.match(darkCss, /\.ot-prompt-modal-content \{[\s\S]{0,320}box-shadow:\s*0 20px 48px rgba\(0,\s*0,\s*0,\s*0\.4\)/, 'original dark OT prompt card style must remain unchanged');
        assert.match(darkCss, /\.ot-btn-skip \{[\s\S]{0,320}background:\s*rgba\(255,\s*255,\s*255,\s*0\.06\)/, 'original dark skip button style must remain unchanged');
        // Every selector added for light OT prompt rules mentions #otPromptModal (no leakage to other modals/settings).
        for (const selector of ruleMap.keys()) {
            assert.ok(selector.includes('#otPromptModal'), `light rule escaped OT prompt modal scope: ${selector}`);
            assert.equal(/#(?!otPromptModal\b)[A-Za-z]/.test(selector), false, `light rule must not target another id: ${selector}`);
        }
        // WCAG AA contrast calculations for light-mode text/buttons.
        const luminance = (hex) => {
            const channels = hex.replace('#', '').match(/../g).map((part) => parseInt(part, 16) / 255)
                .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
            return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
        };
        const contrast = (a, b) => {
            const la = luminance(a);
            const lb = luminance(b);
            return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
        };
        for (const [fg, bg, min, label] of [
            ['#0f172a', '#ffffff', 12, 'title on white'],
            ['#475569', '#ffffff', 7, 'description on white'],
            ['#334155', '#f1f5f9', 7, 'date badge text'],
            ['#475569', '#f1f5f9', 4.5, 'close icon on light circle'],
            ['#ffffff', '#0066cc', 4.5, 'confirm text on blue start'],
            ['#ffffff', '#0052a3', 4.5, 'confirm text on blue end'],
            ['#0f172a', '#f8fafc', 12, 'skip text on light button'],
            ['#005bb5', '#dbeafe', 4.5, 'clock icon on light blue badge'],
            ['#475569', '#ffffff', 4.5, 'later text on white']
        ]) {
            assert.ok(contrast(fg, bg) >= min, `${label} contrast ${contrast(fg, bg).toFixed(2)} must be >= ${min}`);
        }
        // Border non-text contrast (WCAG 2.2 SC 1.4.11): skip border must be >= 3:1 against card and button surfaces.
        const skipMatch = bodyOf(' .ot-btn-skip').match(/border:\s*1px solid (#[0-9a-f]{6});/i);
        const skipHoverMatch = bodyOf(' .ot-btn-skip:hover').match(/border-color:\s*(#[0-9a-f]{6});/i);
        assert.ok(skipMatch && skipHoverMatch, 'skip rest/hover border colors must be present');
        const skipBorder = skipMatch[1].toLowerCase();
        const skipHoverBorder = skipHoverMatch[1].toLowerCase();
        for (const surface of ['#ffffff', '#f8fafc', '#f1f5f9']) {
            assert.ok(contrast(skipBorder, surface) >= 3, `skip rest border ${skipBorder} on ${surface} must be >= 3:1 (got ${contrast(skipBorder, surface).toFixed(2)})`);
            assert.ok(contrast(skipHoverBorder, surface) >= 3, `skip hover border ${skipHoverBorder} on ${surface} must be >= 3:1 (got ${contrast(skipHoverBorder, surface).toFixed(2)})`);
        }
        assert.ok(contrast('#0f172a', '#f1f5f9') >= 4.5, 'skip hover text must stay AA readable');
        console.log('OK light-mode OT prompt modal: bright white card/soft border+shadow, light inner badges/buttons, scoped to #otPromptModal, dark rules unchanged, contrast AA >=4.5 + skip border non-text >=3:1 verified');
    }

    // 15c. Light-mode New Expense modal colors (bright clean white card, scoped to #newExpenseModal, WCAG AA contrast) + expense icon options
    // ------------------------------------------------------------------
    {
        const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
        const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
        // Modal markup/classes targeted by the light-mode rules must stay intact.
        for (const snippet of [
            '<div class="modal" id="newExpenseModal">',
            'class="modal-content glass-panel"',
            '<h2>เพิ่มหมวดหมู่รายจ่ายใหม่</h2>',
            'class="close-btn" id="closeModalBtn"',
            '<select id="newExpenseIcon">',
            'class="btn btn-secondary" id="cancelModalBtn"',
            'class="btn btn-primary" id="saveNewExpenseBtn"'
        ]) {
            assert.ok(html.includes(snippet), `New Expense modal markup must keep: ${snippet}`);
        }
        const markerIndex = css.lastIndexOf('/*', css.lastIndexOf('Light mode: New Expense modal (bright clean white card)'));
        assert.ok(markerIndex > 0, 'light-mode New Expense modal CSS section must exist at end of style.css');
        // Slice only this section: stop at the next top-level section divider so later blocks stay out of scope.
        const stopIdx = css.indexOf('/* ====', markerIndex + 10);
        const lightCssRaw = css.slice(markerIndex, stopIdx === -1 ? undefined : stopIdx);
        const lightCss = lightCssRaw.replace(/\/\*[\s\S]*?\*\//g, '');
        assert.equal(/@media|@keyframes/.test(lightCss), false, 'New Expense light-mode block must contain plain scoped rules only');
        assert.equal(lightCss.includes('!important'), false, 'New Expense light-mode block must not use !important');
        const ruleMap = new Map();
        for (const match of lightCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
            const selectors = match[1].split(',').map((s) => s.trim()).filter(Boolean);
            const body = match[2].trim();
            for (const selector of selectors) {
                assert.ok(selector.startsWith('[data-theme="light"] #newExpenseModal'), `New Expense light rule must be scoped to [data-theme="light"] #newExpenseModal: ${selector}`);
                assert.equal(ruleMap.has(selector), false, `duplicate light rule: ${selector}`);
                ruleMap.set(selector, body);
            }
        }
        const bodyOf = (suffix) => ruleMap.get(`[data-theme="light"] #newExpenseModal${suffix}`) || '';
        const has = (suffix, re, label) => assert.match(bodyOf(suffix), re, `light-mode New Expense modal ${label}`);
        // Overlay + card: bright clean white surface, soft border/shadow, dark readable text.
        has('', /background:\s*rgba\(15,\s*23,\s*42,\s*0\.52\);/, 'overlay must be slightly lighter than dark backdrop');
        has(' .modal-content', /background:\s*#ffffff;/, 'card must be clean white');
        has(' .modal-content', /border:\s*1px solid #e2e8f0;/, 'card border must be soft light');
        has(' .modal-content', /box-shadow:\s*0 24px 64px rgba\(15,\s*23,\s*42,\s*0\.26\)/, 'card must have soft deeper shadow');
        has(' .modal-content', /color:\s*#0f172a;/, 'card base text must be dark');
        has(' .modal-header h2', /color:\s*#0f172a;/, 'header title must be dark');
        // Close button: light surface, >=3:1 border, 44px touch target.
        has(' .modal-header .close-btn', /background:\s*#f1f5f9;[\s\S]*border:\s*1px solid #7b8794;[\s\S]*color:\s*#475569;/, 'close button light surface/border/icon');
        has(' .modal-header .close-btn', /min-width:\s*44px;[\s\S]*min-height:\s*44px;[\s\S]*border-radius:\s*50%;[\s\S]*display:\s*inline-flex;[\s\S]*align-items:\s*center;[\s\S]*justify-content:\s*center;[\s\S]*line-height:\s*1;[\s\S]*padding:\s*0;/, 'close button must be a centered 44px circle');
        has(' .modal-header .close-btn:hover', /background:\s*#e2e8f0;[\s\S]*border-color:\s*#64748b;[\s\S]*color:\s*#0f172a;/, 'close button hover');
        has(' .modal-header .close-btn:focus-visible', /outline:\s*2px solid #0f766e;[\s\S]*outline-offset:\s*2px;/, 'close button focus-visible');
        // Labels, inputs, select, prefix.
        has(' .form-group-modern label', /color:\s*#1e293b;/, 'labels must be dark readable');
        has(' .form-group-modern input', /background:\s*#ffffff;[\s\S]*border:\s*1px solid #7b8794;[\s\S]*color:\s*#0f172a;/, 'input white surface/clear border/dark text');
        has(' .form-group-modern select', /background:\s*#ffffff;[\s\S]*border:\s*1px solid #7b8794;[\s\S]*color:\s*#0f172a;/, 'select white surface/clear border/dark text');
        has(' .form-group-modern input::placeholder', /color:\s*#64748b;/, 'placeholder must stay AA readable');
        has(' .form-group-modern input:focus', /border-color:\s*#0f766e;/, 'input focus border');
        has(' .form-group-modern select:focus', /border-color:\s*#0f766e;/, 'select focus border');
        has(' .form-group-modern select option', /background:\s*#ffffff;[\s\S]*color:\s*#0f172a;/, 'select options must be readable');
        has(' .input-with-icon .prefix', /color:\s*#1e293b;/, 'prefix dark icon color, no floating box over the input');
        // Buttons: cancel clear outline, confirm green AA with white text.
        has(' .modal-footer .btn-secondary', /background:\s*#f8fafc;[\s\S]*border:\s*1px solid #7b8794;[\s\S]*color:\s*#0f172a;[\s\S]*min-height:\s*44px;/, 'cancel button clear light surface/border/text + 44px');
        has(' .modal-footer .btn-secondary:hover', /background:\s*#f1f5f9;[\s\S]*border-color:\s*#64748b;/, 'cancel button hover');
        has(' .modal-footer .btn-secondary:focus-visible', /outline:\s*2px solid #0f766e;/, 'cancel button focus-visible');
        has(' .modal-footer .btn-primary', /background:\s*linear-gradient\(135deg, #047857, #065f46\);[\s\S]*color:\s*#ffffff;[\s\S]*min-height:\s*44px;/, 'confirm button vivid green with white text + 44px');
        has(' .modal-footer .btn-primary:hover', /background:\s*linear-gradient\(135deg, #065f46, #064e3b\);/, 'confirm button hover stays dark enough');
        has(' .modal-footer .btn-primary:focus-visible', /outline:\s*2px solid #0f766e;/, 'confirm button focus-visible');
        // No leakage: every selector in this block targets only #newExpenseModal.
        for (const selector of ruleMap.keys()) {
            assert.ok(selector.includes('#newExpenseModal'), `light rule escaped New Expense modal scope: ${selector}`);
            assert.equal(/#(?!newExpenseModal\b)[A-Za-z]/.test(selector), false, `light rule must not target another id: ${selector}`);
        }
        // Dark-mode/base rules untouched: original dark glass panel + btn rules still present before the light block.
        const darkCss = css.slice(0, markerIndex);
        assert.match(darkCss, /\.glass-panel \{[\s\S]{0,400}var\(--panel-bg\)/, 'original .glass-panel base rule must remain unchanged');
        assert.match(darkCss, /\.modal \{[\s\S]{0,400}rgba\(4,\s*7,\s*15,\s*0\.82\)/, 'original dark modal overlay must remain unchanged');
        // WCAG AA contrast calculations from real hex values.
        const luminance = (hex) => {
            const m = hex.replace('#', '');
            const rgb = [0, 2, 4].map((i) => parseInt(m.slice(i, i + 2), 16) / 255);
            const lin = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
            return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
        };
        const contrast = (a, b) => {
            const la = luminance(a);
            const lb = luminance(b);
            return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
        };
        const textPairs = [
            ['#0f172a', '#ffffff', 'title/card text on white card'],
            ['#1e293b', '#ffffff', 'labels on white card'],
            ['#475569', '#f1f5f9', 'close icon on light surface'],
            ['#64748b', '#ffffff', 'placeholder on white input'],
            ['#0f172a', '#f8fafc', 'cancel text on light button'],
            ['#0f172a', '#f1f5f9', 'cancel hover text'],
            ['#ffffff', '#047857', 'confirm text on green gradient start'],
            ['#ffffff', '#065f46', 'confirm text on green gradient end'],
            ['#ffffff', '#064e3b', 'confirm hover text on darkest green']
        ];
        for (const [fg, bg, label] of textPairs) {
            assert.ok(contrast(fg, bg) >= 4.5, `${label} contrast ${contrast(fg, bg).toFixed(2)} must be >= 4.5`);
        }
        // Non-text (SC 1.4.11): input/select/prefix/cancel/close borders >=3:1 against card and their own surfaces.
        for (const border of ['#7b8794', '#64748b']) {
            for (const surface of ['#ffffff', '#f8fafc', '#f1f5f9']) {
                assert.ok(contrast(border, surface) >= 3, `border ${border} on ${surface} must be >= 3:1 (got ${contrast(border, surface).toFixed(2)})`);
            }
        }
        assert.ok(contrast('#0f766e', '#ffffff') >= 3, 'focus outline on white must be >= 3:1');

        // Expense icon options: original 8 kept, 16 new valid lucide names added, values unique.
        const iconBlock = html.match(/<select id="newExpenseIcon">([\s\S]*?)<\/select>/);
        assert.ok(iconBlock, 'newExpenseIcon select must exist');
        const optionValues = [...iconBlock[1].matchAll(/<option value="([^"]+)">/g)].map((m) => m[1]);
        for (const legacy of ['shopping-bag', 'tv', 'heart-pulse', 'book-open', 'coffee', 'plane', 'gift', 'help-circle']) {
            assert.ok(optionValues.includes(legacy), `original icon option must remain: ${legacy}`);
        }
        for (const added of ['home', 'utensils', 'car', 'fuel', 'zap', 'droplet', 'wifi', 'smartphone', 'credit-card', 'piggy-bank', 'heart', 'paw-print', 'dumbbell', 'sparkles', 'wrench', 'shield']) {
            assert.ok(optionValues.includes(added), `new icon option must exist: ${added}`);
        }
        assert.equal(new Set(optionValues).size, optionValues.length, 'icon option values must be unique');
        assert.equal(optionValues.length, 24, 'icon select must have exactly 8 original + 16 new options');
        console.log('OK light-mode New Expense modal: bright white card/soft border+shadow, readable labels/inputs/buttons, scoped to #newExpenseModal, no !important, dark/base rules unchanged, contrast AA >=4.5 + non-text borders/focus >=3:1, 8 legacy + 16 new unique lucide icon options verified');
    }

    // Client VM harness
    function createStorage(initial = {}, options = {}) {
        const map = new Map(Object.entries(initial));
        return {
            getItem(key) { return map.has(key) ? map.get(key) : null; },
            setItem(key, value) {
                if (options.throwOnKey && options.throwOnKey === key) throw new Error('quota exceeded');
                map.set(key, String(value));
            },
            removeItem(key) { map.delete(key); },
            dump() { return Object.fromEntries(map.entries()); }
        };
    }

    function makeFakeElement() {
        return {
            disabled: false,
            textContent: '',
            className: '',
            attrs: {},
            style: {},
            classList: { toggle() {} },
            setAttribute(key, value) { this.attrs[key] = String(value); },
            addEventListener() {}
        };
    }

    function makeFakeSubscription(endpoint = ENDPOINT_A, keys) {
        const calls = { unsubscribe: 0 };
        const resolvedKeys = keys || { p256dh: makeP256dh(41), auth: makeAuth(42) };
        const subscription = {
            endpoint,
            options: { userVisibleOnly: true },
            toJSON() {
                return { endpoint, expirationTime: null, keys: resolvedKeys };
            },
            async unsubscribe() {
                calls.unsubscribe += 1;
                return true;
            }
        };
        return { subscription, calls, keys: resolvedKeys };
    }

    function makeOkJson(payload = { ok: true }, status = 200) {
        return {
            ok: status >= 200 && status < 300,
            status,
            json: async () => payload
        };
    }

    function pendingUnsubsOf(vm) {
        return Array.from(vm.helpers.getPushRuntimeState().pendingUnsubs);
    }

    function loadAppVm(options = {}) {
        const storage = options.storage || createStorage(options.initialStorage || {}, { throwOnKey: options.throwOnKey });
        const elements = options.elements || {};
        const documentListeners = {};
        const windowListeners = {};
        const fakeDocument = {
            hidden: false,
            addEventListener(type, fn) {
                if (!documentListeners[type]) documentListeners[type] = [];
                documentListeners[type].push(fn);
            },
            getElementById(id) { return elements[id] || null; },
            documentElement: { getAttribute() { return 'light'; } },
            querySelectorAll() { return []; }
        };
        const fetchCalls = [];
        const defaultFetch = async (url, fetchOptions) => {
            fetchCalls.push({ url, options: fetchOptions || {} });
            if (url === '/api/push/public-key') return makeOkJson({ ok: true, publicKey: Buffer.from([1, 2, 3, 4, 250, 251, 252]).toString('base64url') });
            return makeOkJson({ ok: true });
        };
        const fetchImpl = async (url, fetchOptions) => {
            fetchCalls.push({ url, options: fetchOptions || {} });
            if (options.fetchImpl) return options.fetchImpl(url, fetchOptions);
            if (url === '/api/push/public-key') return makeOkJson({ ok: true, publicKey: Buffer.from([1, 2, 3, 4, 250, 251, 252]).toString('base64url') });
            return makeOkJson({ ok: true });
        };
        void defaultFetch;
        const navigator = options.navigator || {
            userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile',
            platform: 'Linux',
            serviceWorker: options.serviceWorker || { ready: Promise.resolve({ pushManager: { getSubscription: async () => null, subscribe: async () => { throw new Error('no subscribe mock'); } } }) }
        };
        const Notification = options.Notification || function Notification() {};
        Notification.permission = options.permission || 'default';
        Notification.requestPermission = options.requestPermission || (async () => Notification.permission);
        const sandbox = {
            console,
            document: fakeDocument,
            localStorage: storage,
            navigator,
            addEventListener(type, fn) {
                if (!windowListeners[type]) windowListeners[type] = [];
                windowListeners[type].push(fn);
            },
            fetch: fetchImpl,
            setTimeout,
            clearTimeout,
            setInterval,
            clearInterval,
            URL,
            Intl,
            Response,
            Promise,
            JSON,
            Math,
            Date,
            AbortController: globalThis.AbortController,
            atob: (input) => Buffer.from(input, 'base64').toString('binary'),
            btoa: (input) => Buffer.from(input, 'binary').toString('base64'),
            Uint8Array,
            TextEncoder,
            TextDecoder,
            Notification,
            PushManager: function PushManager() {}
        };
        sandbox.window = sandbox;
        sandbox.globalThis = sandbox;
        sandbox.self = sandbox;
        vm.createContext(sandbox);
        vm.runInContext(fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8'), sandbox, { filename: 'app.js' });
        return { sandbox, helpers: sandbox.window.salaryHubPush, storage, elements, documentListeners, windowListeners, fetchCalls };
    }

    {
        // Pure helpers: base64url, payload shape only, support info.
        const { helpers } = loadAppVm();
        assert.deepEqual(Array.from(helpers.base64UrlToUint8Array('AQID-_8')), Array.from(Buffer.from('AQID-_8', 'base64url')));
        const payload = helpers.buildPushSubscriptionPayload(
            { endpoint: ENDPOINT_A, toJSON: () => ({ endpoint: ENDPOINT_A, expirationTime: null, keys: { p256dh: 'k1', auth: 'k2' } }) },
            '17:00',
            'Asia/Bangkok'
        );
        assert.deepEqual(JSON.parse(JSON.stringify(payload)), {
            subscription: { endpoint: ENDPOINT_A, expirationTime: null, keys: { p256dh: 'k1', auth: 'k2' } },
            reminderTime: '17:00',
            timezone: 'Asia/Bangkok',
            enabled: true
        });
        const iosInfo = helpers.getPushSupportInfo(
            { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_4 like Mac OS X)', platform: 'iPhone', standalone: false },
            { navigator: {} }
        );
        assert.equal(iosInfo.supported, false);
        assert.equal(iosInfo.canEnable, false);
        assert.match(iosInfo.reason, /ios_install_required/);
    }

    {
        // savePushLocalState persistence failure returns false; state reflects requested value; only enabled/endpoint stored.
        const storage = createStorage({}, { throwOnKey: 'salary_hub_push_state' });
        const { helpers } = loadAppVm({ storage });
        const saved = helpers.savePushLocalState({ enabled: true, endpoint: ENDPOINT_A, extraSecret: 'should-not-store' });
        assert.equal(saved, false, 'localStorage failure must be reported');
        assert.equal(helpers.isPushEnabledLocally(), true);
        assert.equal(helpers.getPushRuntimeState().endpoint, ENDPOINT_A);
        assert.equal(helpers.savePushLocalState({ enabled: false, endpoint: null }), false);
        assert.equal(helpers.isPushEnabledLocally(), false);

        const okStorage = createStorage();
        const okVm = loadAppVm({ storage: okStorage });
        assert.equal(okVm.helpers.savePushLocalState({ enabled: true, endpoint: ENDPOINT_A }), true);
        const stored = JSON.parse(okStorage.getItem('salary_hub_push_state'));
        assert.deepEqual(stored, { enabled: true, endpoint: ENDPOINT_A });
        assert.deepEqual(Object.keys(stored).sort(), ['enabled', 'endpoint']);
        assert.equal(okVm.helpers.savePushLocalState({ enabled: false, endpoint: null }), true);
        assert.deepEqual(JSON.parse(okStorage.getItem('salary_hub_push_state')), { enabled: false, endpoint: null });
    }

    {
        // Timeout + error helpers.
        const { helpers } = loadAppVm({
            fetchImpl: async (url) => {
                if (url === '/api/push/test') return makeOkJson({ ok: false, error: 'not_found' }, 404);
                if (url === '/api/push/public-key') return makeOkJson({ ok: false, error: 'not_configured' }, 503);
                return makeOkJson({ ok: true });
            }
        });
        const start1 = Date.now();
        await assert.rejects(() => helpers.withPushTimeout(new Promise(() => {}), 20), (err) => err.code === 'ETIMEDOUT');
        assert.ok(Date.now() - start1 < 1000);
        assert.equal(await helpers.withPushTimeout(Promise.resolve('ok'), 100), 'ok');

        const hangingVm = loadAppVm({ fetchImpl: () => new Promise(() => {}) });
        const start2 = Date.now();
        await assert.rejects(
            () => hangingVm.helpers.fetchWithTimeout('/api/push/test', { method: 'POST' }, 20),
            (err) => err.code === 'ETIMEDOUT'
        );
        assert.ok(Date.now() - start2 < 1000, 'fetch timeout must abort hanging fetch');

        await assert.rejects(
            () => helpers.postPushJson('/api/push/test', { endpoint: ENDPOINT_A }),
            (err) => err.status === 404 && err.code === 'not_found'
        );
        await assert.rejects(
            () => helpers.fetchPushPublicKey(),
            (err) => err.status === 503
        );
        assert.equal(helpers.getPushRuntimeState().busy, false);
    }

    {
        // Successful enable: permission requested in click flow, payload correct, busy lock serializes, UI updates.
        const elements = {
            pushStatusPill: makeFakeElement(),
            pushStatusLabel: makeFakeElement(),
            pushStatusText: makeFakeElement(),
            btnTogglePush: makeFakeElement(),
            pushToggleLabel: makeFakeElement(),
            btnTestPushNotification: makeFakeElement()
        };
        const sub = makeFakeSubscription(ENDPOINT_A);
        const subscribeCalls = [];
        const registration = {
            pushManager: {
                subscribe: async (subscribeOptions) => {
                    subscribeCalls.push(subscribeOptions);
                    return sub.subscription;
                },
                getSubscription: async () => sub.subscription
            }
        };
        let permissionCalls = 0;
        const vm1 = loadAppVm({
            elements,
            permission: 'default',
            Notification: function Notification() {},
            requestPermission: async () => { permissionCalls += 1; return 'granted'; },
            serviceWorker: { ready: Promise.resolve(registration) }
        });
        vm1.sandbox.Notification.requestPermission = async () => { permissionCalls += 1; return 'granted'; };
        await vm1.helpers.enablePushNotifications();
        assert.equal(permissionCalls, 1, 'Notification.requestPermission must be requested from enable click flow');
        assert.equal(subscribeCalls.length, 1);
        assert.equal(subscribeCalls[0].userVisibleOnly, true);
        assert.deepEqual(Array.from(subscribeCalls[0].applicationServerKey), [1, 2, 3, 4, 250, 251, 252]);
        assert.equal(vm1.fetchCalls[0].url, '/api/push/public-key');
        assert.equal(vm1.fetchCalls[0].options.method, 'GET');
        const subscribeFetch = vm1.fetchCalls.find((c) => c.url === '/api/push/subscribe');
        assert.ok(subscribeFetch, 'must POST subscribe');
        assert.equal(subscribeFetch.options.method, 'POST');
        assert.equal(subscribeFetch.options.headers['Content-Type'], 'application/json');
        const body = JSON.parse(subscribeFetch.options.body);
        assert.equal(body.enabled, true);
        assert.equal(body.reminderTime, '17:00');
        assert.ok(typeof body.timezone === 'string' && body.timezone.length > 0);
        assert.deepEqual(body.subscription, { endpoint: ENDPOINT_A, expirationTime: null, keys: sub.keys });
        assert.deepEqual(JSON.parse(vm1.storage.getItem('salary_hub_push_state')), { enabled: true, endpoint: ENDPOINT_A });
        assert.equal(vm1.helpers.getPushRuntimeState().enabled, true);
        assert.equal(vm1.helpers.getPushRuntimeState().endpoint, ENDPOINT_A);
        assert.equal(vm1.helpers.getPushRuntimeState().busy, false);
        assert.equal(vm1.helpers.getPushRuntimeState().pending, false);
        assert.equal(elements.btnTogglePush.disabled, false);
        assert.equal(elements.btnTogglePush.attrs['aria-pressed'], 'true');
        assert.equal(elements.pushToggleLabel.textContent, 'ปิดแจ้งเตือนนอกแอป');
        assert.equal(elements.pushStatusLabel.textContent, 'เปิดใช้งาน');
        assert.equal(elements.btnTestPushNotification.disabled, false);

        // Busy lock: second enable/test calls while in flight are ignored, buttons disabled meanwhile.
        const elements2 = {
            pushStatusPill: makeFakeElement(),
            pushStatusLabel: makeFakeElement(),
            pushStatusText: makeFakeElement(),
            btnTogglePush: makeFakeElement(),
            pushToggleLabel: makeFakeElement(),
            btnTestPushNotification: makeFakeElement()
        };
        let releaseKey;
        const keyGate = new Promise((resolve) => { releaseKey = resolve; });
        const sub2 = makeFakeSubscription(ENDPOINT_A);
        let subscribeCount = 0;
        const vm2 = loadAppVm({
            elements: elements2,
            permission: 'granted',
            fetchImpl: async (url, fetchOptions) => {
                if (url === '/api/push/public-key') {
                    await keyGate;
                    return makeOkJson({ ok: true, publicKey: Buffer.from([1, 2, 3, 4, 250, 251, 252]).toString('base64url') });
                }
                if (url === '/api/push/subscribe') {
                    subscribeCount += 1;
                    return makeOkJson({ ok: true });
                }
                return makeOkJson({ ok: true });
            },
            serviceWorker: {
                ready: Promise.resolve({
                    pushManager: {
                        subscribe: async () => sub2.subscription,
                        getSubscription: async () => sub2.subscription
                    }
                })
            }
        });
        const firstEnable = vm2.helpers.enablePushNotifications();
        await new Promise((resolve) => setTimeout(resolve, 5));
        assert.equal(vm2.helpers.getPushRuntimeState().busy, true);
        assert.equal(elements2.btnTogglePush.disabled, true, 'toggle button must be disabled while busy');
        assert.equal(elements2.btnTestPushNotification.disabled, true, 'test button must be disabled while busy');
        assert.equal(await vm2.helpers.enablePushNotifications(), false, 'second enable while busy must be ignored');
        assert.equal(await vm2.helpers.sendTestPushNotification(), false, 'test while busy must be ignored');
        assert.equal(vm2.helpers.getPushRuntimeState().busy, true);
        releaseKey();
        await firstEnable;
        assert.equal(subscribeCount, 1);
        assert.equal(vm2.helpers.getPushRuntimeState().busy, false);
        assert.equal(elements2.btnTogglePush.disabled, false);
        assert.equal(elements2.btnTestPushNotification.disabled, false);
        assert.equal(elements2.pushStatusLabel.textContent, 'เปิดใช้งาน');
    }

    {
        // Rollback when saving local state fails after server subscribe succeeds.
        const elements = {
            pushStatusPill: makeFakeElement(),
            pushStatusLabel: makeFakeElement(),
            pushStatusText: makeFakeElement(),
            btnTogglePush: makeFakeElement(),
            pushToggleLabel: makeFakeElement(),
            btnTestPushNotification: makeFakeElement()
        };
        const sub = makeFakeSubscription(ENDPOINT_A);
        const vm1 = loadAppVm({
            elements,
            permission: 'granted',
            throwOnKey: 'salary_hub_push_state',
            serviceWorker: {
                ready: Promise.resolve({
                    pushManager: {
                        subscribe: async () => sub.subscription,
                        getSubscription: async () => sub.subscription
                    }
                })
            }
        });
        await vm1.helpers.enablePushNotifications();
        const urls = vm1.fetchCalls.map((c) => c.url);
        assert.ok(urls.includes('/api/push/subscribe'));
        assert.ok(urls.includes('/api/push/unsubscribe'), 'save failure after server subscribe must roll back server record');
        const unsubCall = vm1.fetchCalls.find((c) => c.url === '/api/push/unsubscribe');
        assert.deepEqual(JSON.parse(unsubCall.options.body), { endpoint: ENDPOINT_A });
        assert.equal(sub.calls.unsubscribe, 1, 'browser subscription must be unsubscribed on rollback');
        assert.equal(vm1.helpers.isPushEnabledLocally(), false);
        assert.equal(vm1.helpers.getPushRuntimeState().busy, false);
        assert.equal(elements.btnTogglePush.disabled, false, 'toggle returns to usable state after rollback');

        // Rollback on server subscribe error: browser subscription removed, no server unsubscribe needed.
        const sub2 = makeFakeSubscription(ENDPOINT_B);
        const vm2 = loadAppVm({
            elements: {
                pushStatusPill: makeFakeElement(),
                pushStatusLabel: makeFakeElement(),
                pushStatusText: makeFakeElement(),
                btnTogglePush: makeFakeElement(),
                pushToggleLabel: makeFakeElement(),
                btnTestPushNotification: makeFakeElement()
            },
            permission: 'granted',
            fetchImpl: async (url) => {
                if (url === '/api/push/public-key') return makeOkJson({ ok: true, publicKey: Buffer.from([1, 2, 3, 4]).toString('base64url') });
                if (url === '/api/push/subscribe') return makeOkJson({ ok: false, error: 'not_configured' }, 503);
                return makeOkJson({ ok: true });
            },
            serviceWorker: {
                ready: Promise.resolve({
                    pushManager: {
                        subscribe: async () => sub2.subscription,
                        getSubscription: async () => sub2.subscription
                    }
                })
            }
        });
        await vm2.helpers.enablePushNotifications();
        assert.equal(sub2.calls.unsubscribe, 1);
        assert.equal(vm2.fetchCalls.some((c) => c.url === '/api/push/unsubscribe'), false);
        assert.equal(vm2.helpers.isPushEnabledLocally(), false);
    }

    {
        // Disable does not hang on navigator.serviceWorker.ready; POSTs stored endpoint immediately.
        const elements = {
            pushStatusPill: makeFakeElement(),
            pushStatusLabel: makeFakeElement(),
            pushStatusText: makeFakeElement(),
            btnTogglePush: makeFakeElement(),
            pushToggleLabel: makeFakeElement(),
            btnTestPushNotification: makeFakeElement()
        };
        const storage = createStorage({
            salary_hub_push_state: JSON.stringify({ enabled: true, endpoint: ENDPOINT_A }),
            salary_hub_ot_prompt_config: JSON.stringify({ enabled: true, time: '17:00' })
        });
        const vm1 = loadAppVm({
            elements,
            storage,
            permission: 'granted',
            serviceWorker: { ready: new Promise(() => {}) } // hangs forever
        });
        vm1.sandbox.loadDataFromLocalStorage();
        assert.equal(vm1.helpers.isPushEnabledLocally(), true);
        const started = Date.now();
        await vm1.helpers.disablePushNotifications();
        const elapsed = Date.now() - started;
        assert.ok(elapsed < 2500, `disable browser cleanup must be bounded by timeout (took ${elapsed}ms)`);
        assert.ok(elapsed >= 1400, 'disable must await bounded browser cleanup before server unsubscribe');
        assert.equal(vm1.helpers.isPushEnabledLocally(), false);
        assert.deepEqual(JSON.parse(storage.getItem('salary_hub_push_state')), { enabled: false, endpoint: null });
        const unsubCall = vm1.fetchCalls.find((c) => c.url === '/api/push/unsubscribe');
        assert.ok(unsubCall, 'disable must POST unsubscribe using stored endpoint');
        assert.equal(unsubCall.options.method, 'POST');
        assert.deepEqual(JSON.parse(unsubCall.options.body), { endpoint: ENDPOINT_A });
        assert.equal(vm1.helpers.getPushRuntimeState().busy, false);
        assert.equal(elements.pushStatusLabel.textContent, 'ปิดอยู่');

        // Disable with resolved SW also unsubscribes browser subscription.
        const sub = makeFakeSubscription(ENDPOINT_A);
        const storage2 = createStorage({
            salary_hub_push_state: JSON.stringify({ enabled: true, endpoint: ENDPOINT_A }),
            salary_hub_ot_prompt_config: JSON.stringify({ enabled: true, time: '17:00' })
        });
        const vm2 = loadAppVm({
            elements: {
                pushStatusPill: makeFakeElement(),
                pushStatusLabel: makeFakeElement(),
                pushStatusText: makeFakeElement(),
                btnTogglePush: makeFakeElement(),
                pushToggleLabel: makeFakeElement(),
                btnTestPushNotification: makeFakeElement()
            },
            storage: storage2,
            permission: 'granted',
            serviceWorker: {
                ready: Promise.resolve({
                    pushManager: {
                        getSubscription: async () => sub.subscription,
                        subscribe: async () => sub.subscription
                    }
                })
            }
        });
        vm2.sandbox.loadDataFromLocalStorage();
        await vm2.helpers.disablePushNotifications();
        await new Promise((resolve) => setTimeout(resolve, 10));
        assert.equal(sub.calls.unsubscribe, 1);
        assert.equal(vm2.helpers.isPushEnabledLocally(), false);
    }

    {
        // Reconcile on init/visibility: resync existing subscription, clear stale state, pending on failure.
        const elements = {
            pushStatusPill: makeFakeElement(),
            pushStatusLabel: makeFakeElement(),
            pushStatusText: makeFakeElement(),
            btnTogglePush: makeFakeElement(),
            pushToggleLabel: makeFakeElement(),
            btnTestPushNotification: makeFakeElement()
        };
        const sub = makeFakeSubscription(ENDPOINT_A);
        const storage = createStorage({
            salary_hub_push_state: JSON.stringify({ enabled: true, endpoint: ENDPOINT_A }),
            salary_hub_ot_prompt_config: JSON.stringify({ enabled: true, time: '17:00' })
        });
        const vm1 = loadAppVm({
            elements,
            storage,
            permission: 'granted',
            serviceWorker: {
                ready: Promise.resolve({
                    pushManager: {
                        getSubscription: async () => sub.subscription,
                        subscribe: async () => sub.subscription
                    }
                })
            }
        });
        vm1.sandbox.loadDataFromLocalStorage();
        await vm1.helpers.reconcilePushSubscription();
        const subscribeCall = vm1.fetchCalls.find((c) => c.url === '/api/push/subscribe');
        assert.ok(subscribeCall, 'reconcile must re-POST existing subscription to sync/restore server record');
        const reconciledBody = JSON.parse(subscribeCall.options.body);
        assert.equal(reconciledBody.subscription.endpoint, ENDPOINT_A);
        assert.equal(reconciledBody.reminderTime, '17:00');
        assert.equal(reconciledBody.enabled, true);
        assert.equal(vm1.helpers.getPushRuntimeState().enabled, true);
        assert.equal(vm1.helpers.getPushRuntimeState().pending, false);
        assert.equal(elements.pushStatusLabel.textContent, 'เปิดใช้งาน');

        // Reconcile failure -> pending state, UI labels as waiting for sync and disables test button.
        const storage2 = createStorage({
            salary_hub_push_state: JSON.stringify({ enabled: true, endpoint: ENDPOINT_A }),
            salary_hub_ot_prompt_config: JSON.stringify({ enabled: true, time: '17:00' })
        });
        const elements2 = {
            pushStatusPill: makeFakeElement(),
            pushStatusLabel: makeFakeElement(),
            pushStatusText: makeFakeElement(),
            btnTogglePush: makeFakeElement(),
            pushToggleLabel: makeFakeElement(),
            btnTestPushNotification: makeFakeElement()
        };
        const vm2 = loadAppVm({
            elements: elements2,
            storage: storage2,
            permission: 'granted',
            fetchImpl: async (url) => {
                if (url === '/api/push/public-key') return makeOkJson({ ok: true, publicKey: Buffer.from([1, 2, 3, 4]).toString('base64url') });
                if (url === '/api/push/subscribe') return makeOkJson({ ok: false, error: 'not_configured' }, 503);
                return makeOkJson({ ok: true });
            },
            serviceWorker: {
                ready: Promise.resolve({
                    pushManager: {
                        getSubscription: async () => sub.subscription,
                        subscribe: async () => sub.subscription
                    }
                })
            }
        });
        vm2.sandbox.loadDataFromLocalStorage();
        await vm2.helpers.reconcilePushSubscription();
        assert.equal(vm2.helpers.isPushEnabledLocally(), true);
        assert.equal(vm2.helpers.getPushRuntimeState().pending, true, 'failed sync keeps pending state');
        assert.equal(elements2.pushStatusLabel.textContent, 'รอซิงก์');
        assert.equal(elements2.btnTestPushNotification.disabled, true, 'test must be disabled while server sync pending');

        // Reconcile when browser has no subscription -> clear local state and best-effort unsubscribe stored endpoint.
        const storage3 = createStorage({
            salary_hub_push_state: JSON.stringify({ enabled: true, endpoint: ENDPOINT_A }),
            salary_hub_ot_prompt_config: JSON.stringify({ enabled: true, time: '17:00' })
        });
        const vm3 = loadAppVm({
            elements: {
                pushStatusPill: makeFakeElement(),
                pushStatusLabel: makeFakeElement(),
                pushStatusText: makeFakeElement(),
                btnTogglePush: makeFakeElement(),
                pushToggleLabel: makeFakeElement(),
                btnTestPushNotification: makeFakeElement()
            },
            storage: storage3,
            permission: 'granted',
            serviceWorker: {
                ready: Promise.resolve({
                    pushManager: {
                        getSubscription: async () => null,
                        subscribe: async () => { throw new Error('should not subscribe'); }
                    }
                })
            }
        });
        vm3.sandbox.loadDataFromLocalStorage();
        await vm3.helpers.reconcilePushSubscription();
        assert.equal(vm3.helpers.isPushEnabledLocally(), false);
        assert.equal(vm3.helpers.getPushRuntimeState().pending, false);
        assert.deepEqual(JSON.parse(storage3.getItem('salary_hub_push_state')), { enabled: false, endpoint: null });
        const unsubCall = vm3.fetchCalls.find((c) => c.url === '/api/push/unsubscribe');
        assert.ok(unsubCall);
        assert.deepEqual(JSON.parse(unsubCall.options.body), { endpoint: ENDPOINT_A });

        // visibilitychange listener is wired to reconcile when visible and enabled.
        const vm4 = loadAppVm({
            storage: createStorage({
                salary_hub_push_state: JSON.stringify({ enabled: true, endpoint: ENDPOINT_A }),
                salary_hub_ot_prompt_config: JSON.stringify({ enabled: true, time: '17:00' })
            }),
            permission: 'granted',
            serviceWorker: {
                ready: Promise.resolve({
                    pushManager: {
                        getSubscription: async () => null,
                        subscribe: async () => null
                    }
                })
            }
        });
        vm4.sandbox.loadDataFromLocalStorage();
        vm4.sandbox.initPushNotificationListeners();
        await new Promise((resolve) => setTimeout(resolve, 20));
        assert.ok(vm4.fetchCalls.some((c) => c.url === '/api/push/unsubscribe'), 'init reconcile must clear stale subscription');
        assert.ok(vm4.documentListeners.visibilitychange && vm4.documentListeners.visibilitychange.length > 0, 'visibilitychange listener must be registered');
    }

    {
        // Test button 404 -> server missing device -> resync via subscribe and clear pending.
        const elements = {
            pushStatusPill: makeFakeElement(),
            pushStatusLabel: makeFakeElement(),
            pushStatusText: makeFakeElement(),
            btnTogglePush: makeFakeElement(),
            pushToggleLabel: makeFakeElement(),
            btnTestPushNotification: makeFakeElement()
        };
        const sub = makeFakeSubscription(ENDPOINT_A);
        const storage = createStorage({
            salary_hub_push_state: JSON.stringify({ enabled: true, endpoint: ENDPOINT_A }),
            salary_hub_ot_prompt_config: JSON.stringify({ enabled: true, time: '17:00' })
        });
        const vm1 = loadAppVm({
            elements,
            storage,
            permission: 'granted',
            fetchImpl: async (url) => {
                if (url === '/api/push/test') return makeOkJson({ ok: false, error: 'not_found' }, 404);
                if (url === '/api/push/subscribe') return makeOkJson({ ok: true });
                if (url === '/api/push/public-key') return makeOkJson({ ok: true, publicKey: Buffer.from([1, 2, 3, 4]).toString('base64url') });
                return makeOkJson({ ok: true });
            },
            serviceWorker: {
                ready: Promise.resolve({
                    pushManager: {
                        getSubscription: async () => sub.subscription,
                        subscribe: async () => sub.subscription
                    }
                })
            }
        });
        vm1.sandbox.loadDataFromLocalStorage();
        await vm1.helpers.sendTestPushNotification();
        const urls = vm1.fetchCalls.map((c) => c.url);
        assert.deepEqual(urls, ['/api/push/test', '/api/push/subscribe'], '404 on test must trigger re-sync subscribe');
        const resyncBody = JSON.parse(vm1.fetchCalls[1].options.body);
        assert.equal(resyncBody.subscription.endpoint, ENDPOINT_A);
        assert.equal(vm1.helpers.getPushRuntimeState().pending, false);
        assert.equal(vm1.helpers.isPushEnabledLocally(), true);
        assert.equal(vm1.helpers.getPushRuntimeState().busy, false);

        // Time change sync re-posts subscription with updated reminder time.
        vm1.fetchCalls.length = 0;
        storage.setItem('salary_hub_ot_prompt_config', JSON.stringify({ enabled: true, time: '18:30', lastPromptDate: null }));
        vm1.sandbox.loadDataFromLocalStorage();
        await vm1.helpers.syncPushSubscriptionTime();
        const syncCall = vm1.fetchCalls.find((c) => c.url === '/api/push/subscribe');
        assert.ok(syncCall, 'time change must POST subscribe again');
        assert.equal(JSON.parse(syncCall.options.body).reminderTime, '18:30');
        assert.equal(vm1.helpers.getPushRuntimeState().pending, false);
    }
    {
        // Disable gathers stored endpoint + current browser subscription endpoint, awaits browser cleanup first, POSTs both unsubscribes.
        const events = [];
        const elements = {
            pushStatusPill: makeFakeElement(),
            pushStatusLabel: makeFakeElement(),
            pushStatusText: makeFakeElement(),
            btnTogglePush: makeFakeElement(),
            pushToggleLabel: makeFakeElement(),
            btnTestPushNotification: makeFakeElement()
        };
        const sub = makeFakeSubscription(ENDPOINT_B);
        const originalUnsub = sub.subscription.unsubscribe;
        sub.subscription.unsubscribe = async () => {
            events.push('browser-unsub');
            return originalUnsub();
        };
        const storage = createStorage({
            salary_hub_push_state: JSON.stringify({ enabled: true, endpoint: ENDPOINT_A }),
            salary_hub_ot_prompt_config: JSON.stringify({ enabled: true, time: '17:00' })
        });
        const vm = loadAppVm({
            elements,
            storage,
            permission: 'granted',
            fetchImpl: async (url, opts) => {
                events.push('fetch:' + url);
                if (url === '/api/push/unsubscribe') return makeOkJson({ ok: true });
                return makeOkJson({ ok: true });
            },
            serviceWorker: {
                ready: Promise.resolve({
                    pushManager: {
                        getSubscription: async () => sub.subscription,
                        subscribe: async () => sub.subscription
                    }
                })
            }
        });
        vm.sandbox.loadDataFromLocalStorage();
        await vm.helpers.disablePushNotifications();
        assert.equal(sub.calls.unsubscribe, 1);
        const unsubFetches = vm.fetchCalls.filter((c) => c.url === '/api/push/unsubscribe');
        assert.equal(unsubFetches.length, 2, 'disable must POST unsubscribe for stored and browser endpoints');
        const sentEndpoints = unsubFetches.map((c) => JSON.parse(c.options.body).endpoint).sort();
        assert.deepEqual(sentEndpoints, [ENDPOINT_A, ENDPOINT_B].sort());
        const firstUnsubFetchIndex = events.indexOf('fetch:/api/push/unsubscribe');
        assert.ok(events.indexOf('browser-unsub') >= 0 && events.indexOf('browser-unsub') < firstUnsubFetchIndex, 'browser cleanup must finish before server unsubscribe');
        assert.equal(vm.helpers.isPushEnabledLocally(), false);
        assert.deepEqual(pendingUnsubsOf(vm), []);
        assert.equal(elements.pushStatusLabel.textContent, 'ปิดอยู่');
    }

    {
        // Disable server failure keeps pending opt-out outbox, shows pending-close UI, retries, clears only on ok/404.
        const elements = {
            pushStatusPill: makeFakeElement(),
            pushStatusLabel: makeFakeElement(),
            pushStatusText: makeFakeElement(),
            btnTogglePush: makeFakeElement(),
            pushToggleLabel: makeFakeElement(),
            btnTestPushNotification: makeFakeElement()
        };
        let mode = 'fail';
        const storage = createStorage({
            salary_hub_push_state: JSON.stringify({ enabled: true, endpoint: ENDPOINT_A }),
            salary_hub_ot_prompt_config: JSON.stringify({ enabled: true, time: '17:00' })
        });
        const vm = loadAppVm({
            elements,
            storage,
            permission: 'granted',
            fetchImpl: async (url) => {
                if (url === '/api/push/unsubscribe') {
                    if (mode === 'fail') return makeOkJson({ ok: false, error: 'not_configured' }, 503);
                    if (mode === '404') return makeOkJson({ ok: false, error: 'not_found' }, 404);
                    return makeOkJson({ ok: true });
                }
                return makeOkJson({ ok: true });
            },
            serviceWorker: {
                ready: Promise.resolve({
                    pushManager: {
                        getSubscription: async () => null,
                        subscribe: async () => null
                    }
                })
            }
        });
        vm.sandbox.loadDataFromLocalStorage();
        await vm.helpers.disablePushNotifications();
        assert.equal(vm.helpers.isPushEnabledLocally(), false);
        assert.deepEqual(pendingUnsubsOf(vm), [ENDPOINT_A]);
        assert.deepEqual(JSON.parse(storage.getItem('salary_hub_push_pending_unsubs')), [ENDPOINT_A]);
        assert.equal(elements.pushStatusLabel.textContent, 'รอซิงก์การปิด');
        assert.match(elements.pushStatusText.textContent, /ยังแจ้งเซิร์ฟเวอร์ไม่สำเร็จ|ไม่สำเร็จ/);
        assert.equal(elements.btnTestPushNotification.disabled, true);
        assert.notEqual(elements.pushStatusPill.className, 'pin-status-pill active');
        assert.equal(await vm.helpers.flushPendingPushUnsubs(), false);
        assert.deepEqual(pendingUnsubsOf(vm), [ENDPOINT_A], 'failed retry must keep pending endpoint');
        mode = '404';
        assert.equal(await vm.helpers.flushPendingPushUnsubs(), true, '404 counts as cleared');
        assert.deepEqual(pendingUnsubsOf(vm), []);
        assert.equal(storage.getItem('salary_hub_push_pending_unsubs'), null);
        assert.equal(elements.pushStatusLabel.textContent, 'ปิดอยู่');

        // Pending loaded from storage retries and clears on success.
        storage.setItem('salary_hub_push_pending_unsubs', JSON.stringify([ENDPOINT_B]));
        vm.helpers.loadPushPendingUnsubs();
        assert.deepEqual(pendingUnsubsOf(vm), [ENDPOINT_B]);
        mode = 'ok';
        assert.equal(await vm.helpers.flushPendingPushUnsubs(), true);
        assert.deepEqual(pendingUnsubsOf(vm), []);
    }

    {
        // Pending opt-out outbox retries on init, online and visibilitychange even when push is disabled.
        const elements = {
            pushStatusPill: makeFakeElement(),
            pushStatusLabel: makeFakeElement(),
            pushStatusText: makeFakeElement(),
            btnTogglePush: makeFakeElement(),
            pushToggleLabel: makeFakeElement(),
            btnTestPushNotification: makeFakeElement()
        };
        let mode = 'fail';
        const storage = createStorage({
            salary_hub_push_pending_unsubs: JSON.stringify([ENDPOINT_A]),
            salary_hub_push_state: JSON.stringify({ enabled: false, endpoint: null }),
            salary_hub_ot_prompt_config: JSON.stringify({ enabled: true, time: '17:00' })
        });
        const vm = loadAppVm({
            elements,
            storage,
            permission: 'granted',
            fetchImpl: async (url) => {
                if (url === '/api/push/unsubscribe') {
                    if (mode === 'fail') return makeOkJson({ ok: false, error: 'not_configured' }, 503);
                    return makeOkJson({ ok: true });
                }
                return makeOkJson({ ok: true });
            },
            serviceWorker: {
                ready: Promise.resolve({
                    pushManager: {
                        getSubscription: async () => null,
                        subscribe: async () => null
                    }
                })
            }
        });
        vm.sandbox.loadDataFromLocalStorage();
        assert.deepEqual(pendingUnsubsOf(vm), [ENDPOINT_A]);
        vm.sandbox.initPushNotificationListeners();
        await new Promise((resolve) => setTimeout(resolve, 20));
        assert.ok(vm.fetchCalls.some((c) => c.url === '/api/push/unsubscribe'), 'init must retry pending opt-out while disabled');
        assert.deepEqual(pendingUnsubsOf(vm), [ENDPOINT_A], 'failed init retry keeps pending');
        assert.equal(elements.pushStatusLabel.textContent, 'รอซิงก์การปิด');
        assert.ok(vm.windowListeners.online && vm.windowListeners.online.length > 0, 'online listener must be registered');
        assert.ok(vm.documentListeners.visibilitychange && vm.documentListeners.visibilitychange.length > 0);
        mode = 'ok';
        vm.fetchCalls.length = 0;
        vm.windowListeners.online[0]();
        await new Promise((resolve) => setTimeout(resolve, 20));
        assert.ok(vm.fetchCalls.some((c) => c.url === '/api/push/unsubscribe'), 'online event must retry pending opt-out');
        assert.deepEqual(pendingUnsubsOf(vm), []);
        assert.equal(storage.getItem('salary_hub_push_pending_unsubs'), null);
        assert.equal(elements.pushStatusLabel.textContent, 'ปิดอยู่');

        // Visibilitychange retries outbox too.
        storage.setItem('salary_hub_push_pending_unsubs', JSON.stringify([ENDPOINT_B]));
        vm.helpers.loadPushPendingUnsubs();
        vm.fetchCalls.length = 0;
        vm.documentListeners.visibilitychange[0]();
        await new Promise((resolve) => setTimeout(resolve, 20));
        assert.ok(vm.fetchCalls.some((c) => c.url === '/api/push/unsubscribe' && JSON.parse(c.options.body).endpoint === ENDPOINT_B));
        assert.deepEqual(pendingUnsubsOf(vm), []);
    }

    {
        // SW postMessage after resubscribe updates stored endpoint when push is enabled; ignored when disabled.
        const messageListeners = [];
        const elements = {
            pushStatusPill: makeFakeElement(),
            pushStatusLabel: makeFakeElement(),
            pushStatusText: makeFakeElement(),
            btnTogglePush: makeFakeElement(),
            pushToggleLabel: makeFakeElement(),
            btnTestPushNotification: makeFakeElement()
        };
        const sub = makeFakeSubscription(ENDPOINT_A);
        const storage = createStorage({
            salary_hub_push_state: JSON.stringify({ enabled: true, endpoint: ENDPOINT_A }),
            salary_hub_ot_prompt_config: JSON.stringify({ enabled: true, time: '17:00' })
        });
        const vm = loadAppVm({
            elements,
            storage,
            permission: 'granted',
            serviceWorker: {
                ready: Promise.resolve({
                    pushManager: {
                        getSubscription: async () => sub.subscription,
                        subscribe: async () => sub.subscription
                    }
                }),
                addEventListener(type, fn) { if (type === 'message') messageListeners.push(fn); }
            }
        });
        vm.sandbox.loadDataFromLocalStorage();
        vm.sandbox.initPushNotificationListeners();
        await new Promise((resolve) => setTimeout(resolve, 20));
        assert.ok(messageListeners.length > 0, 'SW message listener must be registered');
        messageListeners[0]({ data: { type: 'salaryhub-push-endpoint-changed', oldEndpoint: ENDPOINT_A, endpoint: ENDPOINT_B } });
        assert.equal(vm.helpers.getPushRuntimeState().endpoint, ENDPOINT_B, 'SW message must update stored endpoint');
        assert.deepEqual(JSON.parse(storage.getItem('salary_hub_push_state')), { enabled: true, endpoint: ENDPOINT_B });
        // When disabled, endpoint-change messages must not re-enable/update local state.
        vm.helpers.savePushLocalState({ enabled: false, endpoint: null });
        messageListeners[0]({ data: { type: 'salaryhub-push-endpoint-changed', oldEndpoint: ENDPOINT_B, endpoint: ENDPOINT_C } });
        assert.equal(vm.helpers.isPushEnabledLocally(), false);
        assert.deepEqual(JSON.parse(storage.getItem('salary_hub_push_state')), { enabled: false, endpoint: null });
    }

    {
        // SW endpoint-changed message during an in-flight reconcile: seq bump cancels stale save, response A must not overwrite B, reconcile reruns with B, no stale unsubscribe of A.
        const messageListeners = [];
        const elements = {
            pushStatusPill: makeFakeElement(),
            pushStatusLabel: makeFakeElement(),
            pushStatusText: makeFakeElement(),
            btnTogglePush: makeFakeElement(),
            pushToggleLabel: makeFakeElement(),
            btnTestPushNotification: makeFakeElement()
        };
        const subA = makeFakeSubscription(ENDPOINT_A);
        const subB = makeFakeSubscription(ENDPOINT_B);
        let currentSub = subA.subscription;
        const subscribeBodies = [];
        let releaseFirst = null;
        const firstGate = new Promise((resolve) => { releaseFirst = resolve; });
        const storage = createStorage({
            salary_hub_push_state: JSON.stringify({ enabled: true, endpoint: ENDPOINT_A }),
            salary_hub_ot_prompt_config: JSON.stringify({ enabled: true, time: '17:00' })
        });
        const vm = loadAppVm({
            elements,
            storage,
            permission: 'granted',
            fetchImpl: async (url, fetchOptions) => {
                if (url === '/api/push/public-key') return makeOkJson({ ok: true, publicKey: Buffer.from([1, 2, 3, 4, 250, 251, 252]).toString('base64url') });
                if (url === '/api/push/subscribe') {
                    subscribeBodies.push(JSON.parse(fetchOptions.body));
                    if (subscribeBodies.length === 1) await firstGate;
                    return makeOkJson({ ok: true });
                }
                return makeOkJson({ ok: true });
            },
            serviceWorker: {
                ready: Promise.resolve({
                    pushManager: {
                        getSubscription: async () => currentSub,
                        subscribe: async () => subB.subscription
                    }
                }),
                addEventListener(type, fn) { if (type === 'message') messageListeners.push(fn); }
            }
        });
        vm.sandbox.loadDataFromLocalStorage();
        vm.sandbox.initPushNotificationListeners();
        await new Promise((resolve) => setTimeout(resolve, 25));
        assert.ok(messageListeners.length > 0, 'SW message listener must be registered');
        assert.equal(subscribeBodies.length, 1, 'initial reconcile must already be in flight for A');
        assert.equal(subscribeBodies[0].subscription.endpoint, ENDPOINT_A);
        assert.equal(vm.helpers.getPushRuntimeState().busy, true, 'reconcile holds busy lock while A request is in flight');

        // Browser rotation lands (SW resubscribed A->B) while the old A response is still pending.
        currentSub = subB.subscription;
        messageListeners[0]({ data: { type: 'salaryhub-push-endpoint-changed', oldEndpoint: ENDPOINT_A, endpoint: ENDPOINT_B } });
        assert.equal(vm.helpers.getPushRuntimeState().endpoint, ENDPOINT_B);
        assert.deepEqual(JSON.parse(storage.getItem('salary_hub_push_state')), { enabled: true, endpoint: ENDPOINT_B });

        // Old A response resolves OK afterwards: stale seq must not save A and must not unsubscribe A (would revoke B via lineage).
        releaseFirst();
        await new Promise((resolve) => setTimeout(resolve, 100));
        assert.equal(vm.helpers.getPushRuntimeState().endpoint, ENDPOINT_B, 'stale A response must not overwrite B');
        assert.deepEqual(JSON.parse(storage.getItem('salary_hub_push_state')), { enabled: true, endpoint: ENDPOINT_B });
        assert.equal(vm.helpers.getPushRuntimeState().busy, false);
        assert.equal(vm.helpers.getPushRuntimeState().pending, false);
        assert.equal(subA.calls.unsubscribe, 0, 'stale reconcile must not unsubscribe A');
        assert.equal(vm.fetchCalls.some((c) => c.url === '/api/push/unsubscribe'), false, 'no unsubscribe request from stale reconcile');
        assert.ok(subscribeBodies.length >= 2, 'endpoint change must trigger a fresh reconcile');
        assert.equal(subscribeBodies[subscribeBodies.length - 1].subscription.endpoint, ENDPOINT_B);
        assert.equal(subscribeBodies.slice(1).some((b) => b.subscription.endpoint === ENDPOINT_A), false, 'A must not be re-sent after switching to B');
    }

    {
        // Disable with localStorage failures: local state save failure is reported; server unsubscribe is still attempted; pending opt-out stays in memory for session retry and clears on success.
        const makeUiWithToast = () => ({
            appToast: { style: {}, classList: { add() {}, remove() {}, toggle() {} } },
            toastMessage: { textContent: '' },
            toastIcon: { attrs: {}, setAttribute(key, value) { this.attrs[key] = String(value); } },
            pushStatusPill: makeFakeElement(),
            pushStatusLabel: makeFakeElement(),
            pushStatusText: makeFakeElement(),
            btnTogglePush: makeFakeElement(),
            pushToggleLabel: makeFakeElement(),
            btnTestPushNotification: makeFakeElement()
        });

        // Case 1: both state and outbox keys fail to persist; server unsubscribe succeeds.
        {
            const elements = makeUiWithToast();
            const base = createStorage({
                salary_hub_push_state: JSON.stringify({ enabled: true, endpoint: ENDPOINT_A }),
                salary_hub_ot_prompt_config: JSON.stringify({ enabled: true, time: '17:00' })
            });
            const failKeys = new Set(['salary_hub_push_state', 'salary_hub_push_pending_unsubs']);
            const storage = {
                getItem: (key) => base.getItem(key),
                removeItem: (key) => base.removeItem(key),
                setItem: (key, value) => {
                    if (failKeys.has(key)) throw new Error('quota exceeded');
                    base.setItem(key, value);
                }
            };
            const attempted = [];
            const vm = loadAppVm({
                elements,
                storage,
                permission: 'granted',
                fetchImpl: async (url, fetchOptions) => {
                    if (url === '/api/push/unsubscribe') {
                        attempted.push(JSON.parse(fetchOptions.body).endpoint);
                        return makeOkJson({ ok: true });
                    }
                    return makeOkJson({ ok: true });
                },
                serviceWorker: {
                    ready: Promise.resolve({ pushManager: { getSubscription: async () => null, subscribe: async () => null } })
                }
            });
            vm.sandbox.loadDataFromLocalStorage();
            await vm.helpers.disablePushNotifications();
            assert.equal(vm.helpers.isPushEnabledLocally(), false);
            assert.deepEqual(attempted, [ENDPOINT_A], 'server unsubscribe must still be sent when localStorage save fails');
            assert.match(elements.toastMessage.textContent, /บันทึกสถานะในเครื่องไม่สำเร็จ/, 'must warn that local persistence failed');
            assert.deepEqual(pendingUnsubsOf(vm), [], 'successful server opt-out clears in-memory pending');
            assert.equal(elements.pushStatusLabel.textContent, 'ปิดอยู่');
        }

        // Case 2: state save works, outbox persist fails, server unsubscribe fails -> pending kept in memory for session retry.
        {
            const elements = makeUiWithToast();
            const base = createStorage({
                salary_hub_push_state: JSON.stringify({ enabled: true, endpoint: ENDPOINT_A }),
                salary_hub_ot_prompt_config: JSON.stringify({ enabled: true, time: '17:00' })
            });
            const flags = { failOutboxPersist: true, failServer: true };
            const storage = {
                getItem: (key) => base.getItem(key),
                removeItem: (key) => base.removeItem(key),
                setItem: (key, value) => {
                    if (flags.failOutboxPersist && key === 'salary_hub_push_pending_unsubs') throw new Error('quota exceeded');
                    base.setItem(key, value);
                }
            };
            const attempts = [];
            const vm = loadAppVm({
                elements,
                storage,
                permission: 'granted',
                fetchImpl: async (url, fetchOptions) => {
                    if (url === '/api/push/unsubscribe') {
                        attempts.push(JSON.parse(fetchOptions.body).endpoint);
                        if (flags.failServer) return makeOkJson({ ok: false, error: 'not_configured' }, 503);
                        return makeOkJson({ ok: true });
                    }
                    return makeOkJson({ ok: true });
                },
                serviceWorker: {
                    ready: Promise.resolve({ pushManager: { getSubscription: async () => null, subscribe: async () => null } })
                }
            });
            vm.sandbox.loadDataFromLocalStorage();
            await vm.helpers.disablePushNotifications();
            assert.deepEqual(JSON.parse(storage.getItem('salary_hub_push_state')), { enabled: false, endpoint: null });
            assert.deepEqual(attempts, [ENDPOINT_A], 'server unsubscribe attempted despite outbox persist failure');
            assert.deepEqual(pendingUnsubsOf(vm), [ENDPOINT_A], 'pending opt-out preserved in memory when localStorage persist fails');
            assert.match(elements.toastMessage.textContent, /บันทึกสถานะในเครื่องไม่สำเร็จ/);
            assert.equal(elements.pushStatusLabel.textContent, 'รอซิงก์การปิด');
            assert.match(elements.pushStatusText.textContent, /ยังแจ้งเซิร์ฟเวอร์ไม่สำเร็จ|ไม่สำเร็จ/);

            // Session retry: localStorage writable again and server reachable -> clears memory + storage.
            flags.failOutboxPersist = false;
            flags.failServer = false;
            attempts.length = 0;
            assert.equal(await vm.helpers.flushPendingPushUnsubs(), true);
            assert.deepEqual(attempts, [ENDPOINT_A]);
            assert.deepEqual(pendingUnsubsOf(vm), []);
            assert.equal(storage.getItem('salary_hub_push_pending_unsubs'), null);
            assert.equal(elements.pushStatusLabel.textContent, 'ปิดอยู่');
        }
    }

    {
        // Stored endpoint A + browser subscription B (SW pushsubscriptionchange failed before server resubscribe).
        // Reconcile/sync must rotate A->B through /api/push/resubscribe, never create a second record B while A stays enabled.
        const makeMigrationVm = (mode) => {
            const elements = {
                pushStatusPill: makeFakeElement(),
                pushStatusLabel: makeFakeElement(),
                pushStatusText: makeFakeElement(),
                btnTogglePush: makeFakeElement(),
                pushToggleLabel: makeFakeElement(),
                btnTestPushNotification: makeFakeElement()
            };
            const subA = makeFakeSubscription(ENDPOINT_A);
            const subB = makeFakeSubscription(ENDPOINT_B);
            const serverSubs = new Set(mode === 'fallback404' ? [] : [ENDPOINT_A]);
            const calls = [];
            const storage = createStorage({
                salary_hub_push_state: JSON.stringify({ enabled: true, endpoint: ENDPOINT_A }),
                salary_hub_ot_prompt_config: JSON.stringify({ enabled: true, time: '17:00' })
            });
            const vm = loadAppVm({
                elements,
                storage,
                permission: 'granted',
                fetchImpl: async (url, fetchOptions) => {
                    const body = fetchOptions && fetchOptions.body ? JSON.parse(fetchOptions.body) : null;
                    calls.push({ url, body });
                    if (url === '/api/push/public-key') return makeOkJson({ ok: true, publicKey: Buffer.from([1, 2, 3, 4, 250, 251, 252]).toString('base64url') });
                    if (url === '/api/push/resubscribe') {
                        if (mode === 'serverError') return makeOkJson({ ok: false, error: 'not_configured' }, 503);
                        if (mode === 'fallback404') return makeOkJson({ ok: false, error: 'not_found' }, 404);
                        if (mode === 'fallback410') return makeOkJson({ ok: false, error: 'unsubscribed' }, 410);
                        if (body && body.oldEndpoint === ENDPOINT_A && serverSubs.has(ENDPOINT_A) &&
                            body.subscription && body.subscription.endpoint === ENDPOINT_B) {
                            serverSubs.delete(ENDPOINT_A);
                            serverSubs.add(ENDPOINT_B);
                            return makeOkJson({ ok: true });
                        }
                        return makeOkJson({ ok: false, error: 'not_found' }, 404);
                    }
                    if (url === '/api/push/unsubscribe') {
                        if (body && body.endpoint) serverSubs.delete(body.endpoint);
                        return makeOkJson({ ok: true });
                    }
                    if (url === '/api/push/subscribe') {
                        if (body && body.subscription && body.subscription.endpoint) serverSubs.add(body.subscription.endpoint);
                        return makeOkJson({ ok: true });
                    }
                    return makeOkJson({ ok: true });
                },
                serviceWorker: {
                    ready: Promise.resolve({
                        pushManager: {
                            getSubscription: async () => subB.subscription,
                            subscribe: async () => subB.subscription
                        }
                    }),
                    addEventListener() {}
                }
            });
            return { vm, calls, serverSubs, storage, elements, subA, subB };
        };

        // Reconcile: resubscribe 200 migrates A->B with no extra subscribe record.
        {
            const { vm, calls, serverSubs, storage } = makeMigrationVm('ok');
            vm.sandbox.loadDataFromLocalStorage();
            vm.sandbox.initPushNotificationListeners();
            await new Promise((resolve) => setTimeout(resolve, 80));
            const resubCalls = calls.filter((c) => c.url === '/api/push/resubscribe');
            assert.equal(resubCalls.length, 1, 'reconcile must call resubscribe when stored endpoint differs from browser endpoint');
            assert.equal(resubCalls[0].body.oldEndpoint, ENDPOINT_A);
            assert.equal(resubCalls[0].body.subscription.endpoint, ENDPOINT_B);
            assert.equal(calls.some((c) => c.url === '/api/push/subscribe'), false, '200 resubscribe must not create a second record via subscribe');
            assert.deepEqual(Array.from(serverSubs), [ENDPOINT_B], 'server must hold only rotated B record');
            assert.deepEqual(JSON.parse(storage.getItem('salary_hub_push_state')), { enabled: true, endpoint: ENDPOINT_B });
            assert.equal(vm.helpers.getPushRuntimeState().pending, false);
        }

        // Reconcile: resubscribe 404 falls back to subscribe (old endpoint expired/missing).
        {
            const { vm, calls, serverSubs, storage } = makeMigrationVm('fallback404');
            vm.sandbox.loadDataFromLocalStorage();
            vm.sandbox.initPushNotificationListeners();
            await new Promise((resolve) => setTimeout(resolve, 80));
            const urls = calls.map((c) => c.url).filter((u) => u.startsWith('/api/push/'));
            assert.deepEqual(urls, ['/api/push/resubscribe', '/api/push/subscribe'], '404 resubscribe must fall back to subscribe B');
            const subCall = calls.find((c) => c.url === '/api/push/subscribe');
            assert.equal(subCall.body.subscription.endpoint, ENDPOINT_B);
            assert.deepEqual(Array.from(serverSubs), [ENDPOINT_B]);
            assert.deepEqual(JSON.parse(storage.getItem('salary_hub_push_state')), { enabled: true, endpoint: ENDPOINT_B });
            assert.equal(vm.helpers.getPushRuntimeState().pending, false);
        }

        // Reconcile: resubscribe 410 clears any leftover old record then subscribes B (never leaves A enabled).
        {
            const { vm, calls, serverSubs, storage } = makeMigrationVm('fallback410');
            vm.sandbox.loadDataFromLocalStorage();
            vm.sandbox.initPushNotificationListeners();
            await new Promise((resolve) => setTimeout(resolve, 80));
            const urls = calls.map((c) => c.url).filter((u) => u.startsWith('/api/push/'));
            assert.deepEqual(urls, ['/api/push/resubscribe', '/api/push/unsubscribe', '/api/push/subscribe'], '410 resubscribe must clean leftover old then subscribe B');
            const unsubCall = calls.find((c) => c.url === '/api/push/unsubscribe');
            assert.equal(unsubCall.body.endpoint, ENDPOINT_A);
            assert.deepEqual(Array.from(serverSubs), [ENDPOINT_B], 'only B active after 410 fallback');
            assert.deepEqual(JSON.parse(storage.getItem('salary_hub_push_state')), { enabled: true, endpoint: ENDPOINT_B });
            assert.equal(vm.helpers.getPushRuntimeState().pending, false);
        }

        // Reconcile: resubscribe 5xx/network failure must NOT create B; keep stored A + pending sync state.
        {
            const { vm, calls, serverSubs, storage, elements } = makeMigrationVm('serverError');
            vm.sandbox.loadDataFromLocalStorage();
            vm.sandbox.initPushNotificationListeners();
            await new Promise((resolve) => setTimeout(resolve, 80));
            assert.equal(calls.filter((c) => c.url === '/api/push/resubscribe').length, 1);
            assert.equal(calls.some((c) => c.url === '/api/push/subscribe'), false, 'failed resubscribe must not create a new B record');
            assert.deepEqual(Array.from(serverSubs), [ENDPOINT_A], 'server keeps only old A; no duplicate B');
            assert.deepEqual(JSON.parse(storage.getItem('salary_hub_push_state')), { enabled: true, endpoint: ENDPOINT_A });
            assert.equal(vm.helpers.getPushRuntimeState().pending, true, 'failed migration keeps pending sync visible');
            assert.equal(elements.pushStatusLabel.textContent, 'รอซิงก์');
        }

        // syncPushSubscriptionTime with stored A + browser B: resubscribe A->B then subscribe B to refresh schedule.
        {
            const { vm, calls, serverSubs, storage } = makeMigrationVm('ok');
            vm.sandbox.loadDataFromLocalStorage();
            const ok = await vm.helpers.syncPushSubscriptionTime();
            assert.equal(ok, true);
            const urls = calls.map((c) => c.url).filter((u) => u.startsWith('/api/push/'));
            assert.deepEqual(urls, ['/api/push/resubscribe', '/api/push/subscribe'], 'time sync after rotation must migrate then refresh schedule');
            assert.equal(calls.find((c) => c.url === '/api/push/resubscribe').body.oldEndpoint, ENDPOINT_A);
            assert.equal(calls.find((c) => c.url === '/api/push/subscribe').body.subscription.endpoint, ENDPOINT_B);
            assert.deepEqual(Array.from(serverSubs), [ENDPOINT_B]);
            assert.deepEqual(JSON.parse(storage.getItem('salary_hub_push_state')), { enabled: true, endpoint: ENDPOINT_B });
            assert.equal(vm.helpers.getPushRuntimeState().pending, false);
        }
    }

    {
        // SW endpoint-changed message with localStorage failure: in-memory B kept, pending flag set and user warned reload may show stale A.
        const messageListeners = [];
        const elements = {
            appToast: { style: {}, classList: { add() {}, remove() {}, toggle() {} } },
            toastMessage: { textContent: '' },
            toastIcon: { attrs: {}, setAttribute(key, value) { this.attrs[key] = String(value); } },
            pushStatusPill: makeFakeElement(),
            pushStatusLabel: makeFakeElement(),
            pushStatusText: makeFakeElement(),
            btnTogglePush: makeFakeElement(),
            pushToggleLabel: makeFakeElement(),
            btnTestPushNotification: makeFakeElement()
        };
        const storage = createStorage({
            salary_hub_push_state: JSON.stringify({ enabled: false, endpoint: null }),
            salary_hub_ot_prompt_config: JSON.stringify({ enabled: true, time: '17:00' })
        }, { throwOnKey: 'salary_hub_push_state' });
        const vm = loadAppVm({
            elements,
            storage,
            permission: 'granted',
            fetchImpl: async (url) => {
                if (url === '/api/push/public-key') return makeOkJson({ ok: true, publicKey: Buffer.from([1, 2, 3, 4]).toString('base64url') });
                return makeOkJson({ ok: true });
            },
            serviceWorker: {
                ready: Promise.resolve({
                    pushManager: {
                        getSubscription: async () => makeFakeSubscription(ENDPOINT_B).subscription,
                        subscribe: async () => makeFakeSubscription(ENDPOINT_B).subscription
                    }
                }),
                addEventListener(type, fn) { if (type === 'message') messageListeners.push(fn); }
            }
        });
        vm.sandbox.loadDataFromLocalStorage();
        vm.sandbox.initPushNotificationListeners();
        assert.ok(messageListeners.length > 0);
        // localStorage throws but in-memory state becomes enabled with A.
        assert.equal(vm.helpers.savePushLocalState({ enabled: true, endpoint: ENDPOINT_A }), false);
        assert.equal(vm.helpers.getPushRuntimeState().enabled, true);
        messageListeners[0]({ data: { type: 'salaryhub-push-endpoint-changed', oldEndpoint: ENDPOINT_A, endpoint: ENDPOINT_B } });
        assert.equal(vm.helpers.getPushRuntimeState().endpoint, ENDPOINT_B, 'in-memory endpoint still updates to B');
        assert.equal(vm.helpers.getPushRuntimeState().pending, true, 'persist failure must set pending sync flag');
        assert.match(elements.toastMessage.textContent, /บันทึกสถานะในเครื่องไม่สำเร็จ/, 'user must be warned persistence failed');
        assert.equal(elements.pushStatusLabel.textContent, 'รอซิงก์');
        assert.deepEqual(JSON.parse(storage.getItem('salary_hub_push_state')), { enabled: false, endpoint: null },
            'persisted state stays stale (reload may show old state until retry succeeds)');
        await new Promise((resolve) => setTimeout(resolve, 50));
        assert.equal(vm.helpers.getPushRuntimeState().pending, true, 'scheduled reconcile also keeps pending when storage still fails');
    }

    {
        // Pending opt-out + enable: unsubscribe old A must finish (fast/slow) before subscribing B; failed flush must not subscribe.
        const runPendingEnableCase = async (mode) => {
            const elements = {
                pushStatusPill: makeFakeElement(),
                pushStatusLabel: makeFakeElement(),
                pushStatusText: makeFakeElement(),
                btnTogglePush: makeFakeElement(),
                pushToggleLabel: makeFakeElement(),
                btnTestPushNotification: makeFakeElement()
            };
            const subB = makeFakeSubscription(ENDPOINT_B);
            const serverSubs = new Set([ENDPOINT_A]);
            const calls = [];
            let releaseUnsub = null;
            const unsubGate = new Promise((resolve) => { releaseUnsub = resolve; });
            const storage = createStorage({
                salary_hub_push_state: JSON.stringify({ enabled: false, endpoint: null }),
                salary_hub_push_pending_unsubs: JSON.stringify([ENDPOINT_A]),
                salary_hub_ot_prompt_config: JSON.stringify({ enabled: true, time: '00:00' })
            });
            const vm = loadAppVm({
                elements,
                storage,
                permission: 'granted',
                fetchImpl: async (url, fetchOptions) => {
                    const body = fetchOptions && fetchOptions.body ? JSON.parse(fetchOptions.body) : null;
                    calls.push({ url, body });
                    if (url === '/api/push/public-key') return makeOkJson({ ok: true, publicKey: Buffer.from([1, 2, 3, 4]).toString('base64url') });
                    if (url === '/api/push/unsubscribe') {
                        if (mode === 'slow') await unsubGate;
                        if (mode === 'fail') return makeOkJson({ ok: false, error: 'not_configured' }, 503);
                        serverSubs.delete(body.endpoint);
                        return makeOkJson({ ok: true });
                    }
                    if (url === '/api/push/subscribe') {
                        serverSubs.add(body.subscription.endpoint);
                        return makeOkJson({ ok: true });
                    }
                    return makeOkJson({ ok: true });
                },
                serviceWorker: {
                    ready: Promise.resolve({
                        pushManager: {
                            subscribe: async () => subB.subscription,
                            getSubscription: async () => subB.subscription
                        }
                    })
                }
            });
            vm.sandbox.loadDataFromLocalStorage();
            const enablePromise = vm.helpers.enablePushNotifications();
            if (mode === 'slow') {
                await new Promise((resolve) => setTimeout(resolve, 10));
                assert.equal(calls.some((c) => c.url === '/api/push/unsubscribe'), true, 'pending opt-out flush starts before subscribe');
                assert.equal(calls.some((c) => c.url === '/api/push/subscribe'), false, 'must wait for old unsubscribe before subscribing B');
                assert.equal(vm.helpers.getPushRuntimeState().busy, true);
                assert.equal(elements.btnTogglePush.disabled, true, 'toggle disabled while pending opt-out flush is in flight');
                releaseUnsub();
            }
            await enablePromise;
            if (mode === 'fail') {
                assert.equal(calls.some((c) => c.url === '/api/push/subscribe'), false, 'failed old unsubscribe must not subscribe B');
                assert.deepEqual(Array.from(serverSubs), [ENDPOINT_A], 'server still only has old A after failed flush');
                assert.deepEqual(JSON.parse(storage.getItem('salary_hub_push_state')), { enabled: false, endpoint: null });
                assert.deepEqual(pendingUnsubsOf(vm), [ENDPOINT_A], 'pending opt-out retained when flush fails');
                assert.equal(elements.pushStatusLabel.textContent, 'รอซิงก์การปิด');
                assert.equal(vm.helpers.getPushRuntimeState().busy, false);
                return;
            }
            const unsubIdx = calls.findIndex((c) => c.url === '/api/push/unsubscribe');
            const subIdx = calls.findIndex((c) => c.url === '/api/push/subscribe');
            assert.ok(unsubIdx >= 0 && subIdx > unsubIdx, 'old unsubscribe must complete before new subscribe');
            assert.equal(calls[unsubIdx].body.endpoint, ENDPOINT_A);
            assert.equal(calls[subIdx].body.subscription.endpoint, ENDPOINT_B);
            assert.deepEqual(Array.from(serverSubs), [ENDPOINT_B], 'server ends with only new B, no stale A');
            assert.deepEqual(JSON.parse(storage.getItem('salary_hub_push_state')), { enabled: true, endpoint: ENDPOINT_B });
            assert.deepEqual(pendingUnsubsOf(vm), []);
            assert.equal(vm.helpers.getPushRuntimeState().pending, false);
            assert.equal(vm.helpers.getPushRuntimeState().busy, false);
            await new Promise((resolve) => setTimeout(resolve, 30));
        };
        await runPendingEnableCase('fast');
        await runPendingEnableCase('slow');
        await runPendingEnableCase('fail');
    }

    // Helper: drive real lib/push.js handlers as a client fetch() mock so server state is authoritative.
    const callBackendHandler = async (handler, url, fetchOptions, log, ip) => {
        const bodyText = fetchOptions && typeof fetchOptions.body === 'string' ? fetchOptions.body : '';
        log.push({ url, body: bodyText ? JSON.parse(bodyText) : null });
        const res = createResponse();
        await handler({
            method: (fetchOptions && fetchOptions.method) || 'POST',
            headers: { 'x-forwarded-for': ip },
            body: bodyText
        }, res);
        return {
            ok: res.statusCode >= 200 && res.statusCode < 300,
            status: res.statusCode,
            json: async () => JSON.parse(res.body),
            text: async () => res.body
        };
    };

    {
        // Stored A + browser B with SW resubscribe failed; tapping test must migrate A->B via resubscribe first, never leave A active.
        const elements = {
            pushStatusPill: makeFakeElement(),
            pushStatusLabel: makeFakeElement(),
            pushStatusText: makeFakeElement(),
            btnTogglePush: makeFakeElement(),
            pushToggleLabel: makeFakeElement(),
            btnTestPushNotification: makeFakeElement()
        };
        const idA = push.hashEndpoint(ENDPOINT_A);
        const idB = push.hashEndpoint(ENDPOINT_B);
        const srvFake = makeFake(stateFromRecords(makeRecord(ENDPOINT_A)));
        const webpush = makeWebpush();
        const serverOpts = { blob: srvFake.api, env: freshEnv(), now: () => NOW };
        const routeHandlers = {
            '/api/push/resubscribe': push.createResubscribeHandler(serverOpts),
            '/api/push/subscribe': push.createSubscribeHandler(serverOpts),
            '/api/push/unsubscribe': push.createUnsubscribeHandler(serverOpts),
            '/api/push/test': push.createTestNotificationHandler({ ...serverOpts, webpush })
        };
        const log = [];
        let ipSeq = 0;
        const subB = makeFakeSubscription(ENDPOINT_B);
        const storage = createStorage({
            salary_hub_push_state: JSON.stringify({ enabled: true, endpoint: ENDPOINT_A }),
            salary_hub_ot_prompt_config: JSON.stringify({ enabled: true, time: '00:00' })
        });
        const vm = loadAppVm({
            elements,
            storage,
            permission: 'granted',
            fetchImpl: async (url, fetchOptions) => {
                const handler = routeHandlers[url];
                if (!handler) return makeOkJson({ ok: true });
                return callBackendHandler(handler, url, fetchOptions, log, `198.18.251.${++ipSeq}`);
            },
            serviceWorker: {
                ready: Promise.resolve({ pushManager: { getSubscription: async () => subB.subscription, subscribe: async () => subB.subscription } })
            }
        });
        vm.sandbox.loadDataFromLocalStorage();
        const ok = await vm.helpers.sendTestPushNotification();
        assert.equal(ok, true);
        assert.deepEqual(log.map((c) => c.url), ['/api/push/resubscribe', '/api/push/subscribe', '/api/push/test'],
            'test must migrate A->B via resubscribe before saving B and testing');
        assert.equal(log[0].body.oldEndpoint, ENDPOINT_A);
        assert.equal(log[0].body.subscription.endpoint, ENDPOINT_B);
        assert.equal(webpush.calls.length, 1);
        assert.equal(webpush.calls[0].subscription.endpoint, ENDPOINT_B);
        const serverState = srvFake.readState();
        assert.deepEqual(Object.keys(serverState.subs), [idB], 'only B remains active on server (no duplicate A)');
        assert.equal(serverState.subs[idA], undefined);
        assert.equal(serverState.tombstones[idA], NOW.toISOString(), 'old A tombstoned by rotation');
        assert.equal(serverState.tombstones[idB], undefined, 'B must not be tombstoned');
        assert.deepEqual(serverState.lineage, {}, 'lineage cleared when refreshing B');
        assert.deepEqual(JSON.parse(storage.getItem('salary_hub_push_state')), { enabled: true, endpoint: ENDPOINT_B });
        assert.equal(vm.helpers.getPushRuntimeState().pending, false);
    }

    {
        // Server already has both A and B (lineage A->B): reconcile gets 409, refreshes B (clears lineage into B), unsubscribes leftover A,
        // so B stays active, A removed+tombstoned, no tombstone on B, and dispatch sends only B.
        const elements = {
            pushStatusPill: makeFakeElement(),
            pushStatusLabel: makeFakeElement(),
            pushStatusText: makeFakeElement(),
            btnTogglePush: makeFakeElement(),
            pushToggleLabel: makeFakeElement(),
            btnTestPushNotification: makeFakeElement()
        };
        const idA = push.hashEndpoint(ENDPOINT_A);
        const idB = push.hashEndpoint(ENDPOINT_B);
        const srvFake = makeFake(fullState({
            subs: { [idA]: makeRecord(ENDPOINT_A), [idB]: makeRecord(ENDPOINT_B) },
            lineage: { [idA]: { newHash: idB, createdAt: '2026-12-10T00:00:00.000Z' } }
        }));
        const serverOpts = { blob: srvFake.api, env: freshEnv(), now: () => NOW };
        const routeHandlers = {
            '/api/push/resubscribe': push.createResubscribeHandler(serverOpts),
            '/api/push/subscribe': push.createSubscribeHandler(serverOpts),
            '/api/push/unsubscribe': push.createUnsubscribeHandler(serverOpts)
        };
        const log = [];
        let ipSeq = 0;
        const subB = makeFakeSubscription(ENDPOINT_B);
        const storage = createStorage({
            salary_hub_push_state: JSON.stringify({ enabled: true, endpoint: ENDPOINT_A }),
            salary_hub_ot_prompt_config: JSON.stringify({ enabled: true, time: '00:00' })
        });
        const vm = loadAppVm({
            elements,
            storage,
            permission: 'granted',
            fetchImpl: async (url, fetchOptions) => {
                const handler = routeHandlers[url];
                if (!handler) return makeOkJson({ ok: true });
                return callBackendHandler(handler, url, fetchOptions, log, `198.18.252.${++ipSeq}`);
            },
            serviceWorker: {
                ready: Promise.resolve({ pushManager: { getSubscription: async () => subB.subscription, subscribe: async () => subB.subscription } })
            }
        });
        vm.sandbox.loadDataFromLocalStorage();
        vm.sandbox.initPushNotificationListeners();
        await new Promise((resolve) => setTimeout(resolve, 120));
        assert.deepEqual(log.map((c) => c.url), ['/api/push/resubscribe', '/api/push/subscribe', '/api/push/unsubscribe'],
            '409 path must refresh B first (clears lineage into B), then remove leftover A');
        const serverState = srvFake.readState();
        assert.deepEqual(Object.keys(serverState.subs), [idB], 'only B remains active');
        assert.equal(serverState.subs[idA], undefined, 'leftover A removed');
        assert.equal(serverState.tombstones[idA], NOW.toISOString(), 'A tombstoned');
        assert.equal(serverState.tombstones[idB], undefined, 'B must NOT be tombstoned (lineage cleared before unsubscribing A)');
        assert.deepEqual(serverState.lineage, {}, 'lineage cleared');
        assert.deepEqual(JSON.parse(storage.getItem('salary_hub_push_state')), { enabled: true, endpoint: ENDPOINT_B });
        assert.equal(vm.helpers.getPushRuntimeState().pending, false);

        // Dispatch next day sends only B (checked 1, sent 1).
        const dispatchWebpush = makeWebpush();
        const dispatchRes = await invoke(push.createDispatchHandler({
            blob: srvFake.api,
            env: freshEnv(),
            webpush: dispatchWebpush,
            now: () => new Date('2026-12-17T10:00:00.000Z')
        }), { method: 'POST', headers: AUTH_HEADER });
        assert.equal(dispatchRes.status, 200);
        assert.deepEqual(dispatchRes.json, { ok: true, checked: 1, sent: 1, removed: 0, failed: 0, processed: 1, remaining: 0 });
        assert.equal(dispatchWebpush.calls.length, 1);
        assert.equal(dispatchWebpush.calls[0].subscription.endpoint, ENDPOINT_B, 'dispatch must send only to B');
    }

    {
        // Disabled-reason hint must not duplicate the guide: only adds new info, bound to actually-disabled button(s).
        const makeHintUi = () => ({
            pushStatusPill: makeFakeElement(),
            pushStatusLabel: makeFakeElement(),
            pushStatusText: makeFakeElement(),
            btnTogglePush: makeFakeElement(),
            pushToggleLabel: makeFakeElement(),
            btnTestPushNotification: makeFakeElement(),
            pushDisabledHint: makeFakeElement(),
            otSummaryPushStatus: { textContent: '' }
        });
        const loadHintVm = (storage, fetchImpl, serviceWorker) => {
            const elements = makeHintUi();
            const vm = loadAppVm({
                elements, storage, permission: 'granted',
                fetchImpl: fetchImpl || (async () => makeOkJson({ ok: true })),
                serviceWorker: serviceWorker || {
                    ready: Promise.resolve({ pushManager: { getSubscription: async () => null, subscribe: async () => null } })
                }
            });
            vm.sandbox.loadDataFromLocalStorage();
            vm.sandbox.syncOtPromptSettingsUI();
            return { vm, elements };
        };

        // Disabled push with in-app reminder enabled: guide explains default, hint adds why test is disabled and binds only to test.
        {
            const { elements } = loadHintVm(createStorage({
                salary_hub_push_state: JSON.stringify({ enabled: false, endpoint: null }),
                salary_hub_ot_prompt_config: JSON.stringify({ enabled: true, time: '17:00' })
            }));
            assert.equal(elements.btnTogglePush.disabled, false);
            assert.equal(elements.btnTestPushNotification.disabled, true);
            assert.equal(elements.pushDisabledHint.hidden, false);
            assert.equal(elements.pushDisabledHint.textContent, 'เปิดแจ้งเตือนนอกแอปก่อน จึงจะทดสอบได้');
            assert.equal(elements.btnTogglePush.attrs['aria-describedby'], 'pushStatusText');
            assert.equal(elements.btnTestPushNotification.attrs['aria-describedby'], 'pushStatusText pushDisabledHint');
        }

        // In-app reminder off: guide already explains "เปิดเตือนในแอป", so hint stays hidden and both buttons reference only guide.
        {
            const { elements } = loadHintVm(createStorage({
                salary_hub_push_state: JSON.stringify({ enabled: false, endpoint: null }),
                salary_hub_ot_prompt_config: JSON.stringify({ enabled: false, time: '17:00' })
            }));
            assert.equal(elements.btnTogglePush.disabled, true);
            assert.equal(elements.btnTestPushNotification.disabled, true);
            assert.equal(elements.pushDisabledHint.hidden, true);
            assert.equal(elements.pushDisabledHint.textContent, '');
            assert.match(elements.pushStatusText.textContent, /เปิด "เตือนในแอป" ด้านบนก่อน/);
            assert.equal(elements.btnTogglePush.attrs['aria-describedby'], 'pushStatusText');
            assert.equal(elements.btnTestPushNotification.attrs['aria-describedby'], 'pushStatusText');
        }

        // Pending sync (saved locally, server sync failed): hint explains accurate wait reason for test button only.
        {
            const subA = makeFakeSubscription(ENDPOINT_A);
            const { vm, elements } = loadHintVm(
                createStorage({
                    salary_hub_push_state: JSON.stringify({ enabled: true, endpoint: ENDPOINT_A }),
                    salary_hub_ot_prompt_config: JSON.stringify({ enabled: true, time: '17:00' })
                }),
                async (url) => {
                    if (url === '/api/push/subscribe') return makeOkJson({ ok: false, error: 'not_configured' }, 503);
                    return makeOkJson({ ok: true });
                },
                { ready: Promise.resolve({ pushManager: { getSubscription: async () => subA.subscription, subscribe: async () => subA.subscription } }) }
            );
            await vm.helpers.reconcilePushSubscription();
            assert.equal(vm.helpers.getPushRuntimeState().pending, true);
            assert.match(elements.pushStatusText.textContent, /ยังซิงก์กับเซิร์ฟเวอร์ไม่สำเร็จ/);
            assert.equal(elements.pushDisabledHint.hidden, false);
            assert.equal(elements.pushDisabledHint.textContent, 'รอซิงก์กับเซิร์ฟเวอร์ก่อน จึงจะทดสอบได้');
            assert.equal(elements.btnTogglePush.disabled, false);
            assert.equal(elements.btnTestPushNotification.disabled, true);
            assert.equal(elements.btnTogglePush.attrs['aria-describedby'], 'pushStatusText');
            assert.equal(elements.btnTestPushNotification.attrs['aria-describedby'], 'pushStatusText pushDisabledHint');
        }

        // Busy state: hint adds "กำลังทำงาน" and binds to both disabled buttons only while busy.
        {
            const { vm, elements } = loadHintVm(
                createStorage({
                    salary_hub_push_state: JSON.stringify({ enabled: false, endpoint: null }),
                    salary_hub_ot_prompt_config: JSON.stringify({ enabled: true, time: '17:00' })
                }),
                async (url) => {
                    if (url === '/api/push/public-key') return makeOkJson({ ok: false, error: 'not_configured' }, 503);
                    return makeOkJson({ ok: true });
                }
            );
            const pendingEnable = vm.helpers.enablePushNotifications();
            assert.equal(vm.helpers.getPushRuntimeState().busy, true);
            assert.equal(elements.btnTogglePush.disabled, true);
            assert.equal(elements.btnTestPushNotification.disabled, true);
            assert.equal(elements.pushDisabledHint.hidden, false);
            assert.equal(elements.pushDisabledHint.textContent, 'กำลังทำงาน กรุณารอสักครู่');
            assert.equal(elements.btnTogglePush.attrs['aria-describedby'], 'pushStatusText pushDisabledHint');
            assert.equal(elements.btnTestPushNotification.attrs['aria-describedby'], 'pushStatusText pushDisabledHint');
            await pendingEnable;
        }
    }

    console.log('OK client VM flows: save failure, timeouts, busy lock/UI disable, rollback, bounded disable cleanup, outbox pending/retry online+visibility+init, pending-opt-out enable ordering (fast/slow/fail), test-click A->B rotation, 409 A+B cleanup + dispatch, 404 resync, SW endpoint message, endpoint-change during reconcile, A->B resubscribe migration (200/404/410/5xx) + sync time, disable persist failures, message persist failure, reconcile/pending, disabled-hint states, time sync verified');

    // ------------------------------------------------------------------
    // 16. Deploy config, workflow hardening, lockfile, secret hygiene
    // ------------------------------------------------------------------
    {
        const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
        assert.equal(vercel.installCommand, 'npm ci --omit=dev');
        assert.equal(vercel.functions['api/push/dispatch.js'].maxDuration, 30);
        assert.ok(Array.isArray(vercel.headers) && vercel.headers.length > 0, 'static headers preserved');
        assert.equal(vercel.cleanUrls, true);
        assert.equal(vercel.outputDirectory, '.');
        assert.equal(vercel.buildCommand, 'echo "Static site - no build required"');

        const ignoreLines = fs.readFileSync(path.join(ROOT, '.vercelignore'), 'utf8').split(/\r?\n/).map((line) => line.trim());
        assert.equal(ignoreLines.includes('package-lock.json'), false, 'lockfile must be uploaded for npm ci');
        for (const mustKeep of ['package.json', 'package-lock.json', 'api', 'lib']) {
            assert.equal(ignoreLines.includes(mustKeep), false, `${mustKeep} must not be ignored`);
        }
        assert.equal(ignoreLines.includes('.github'), true, '.github (workflow) must not be served/uploaded as static output');
        assert.equal(fs.existsSync(path.join(ROOT, 'www', '.github')), false, 'static www build must not contain .github workflow files');

        const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
        assert.ok(pkg.dependencies['web-push']);
        assert.ok(pkg.dependencies['@vercel/blob']);
        assert.ok(fs.existsSync(path.join(ROOT, 'package-lock.json')), 'package-lock.json must exist');
        const routeFiles = [
            'api/push/public-key.js', 'api/push/subscribe.js', 'api/push/unsubscribe.js',
            'api/push/test.js', 'api/push/dispatch.js', 'api/push/resubscribe.js', 'lib/push.js'
        ];
        for (const file of routeFiles) {
            assert.ok(fs.existsSync(path.join(ROOT, file)), `${file} must exist`);
            const code = fs.readFileSync(path.join(ROOT, file), 'utf8');
            assert.equal(code.includes('VAPID_PRIVATE_KEY_PLACEHOLDER'), false);
        }
        const resubWrapper = fs.readFileSync(path.join(ROOT, 'api/push/resubscribe.js'), 'utf8');
        assert.match(resubWrapper, /createResubscribeHandler/);

        const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/push-dispatch.yml'), 'utf8');
        assert.match(workflow, /cron:\s*'\*\/15 \* \* \* \*'/);
        assert.match(workflow, /workflow_dispatch:/);
        assert.match(workflow, /permissions:\s*\{\s*\}/);
        assert.match(workflow, /concurrency:\s*\n\s*group:\s*push-dispatch\s*\n\s*cancel-in-progress:\s*false/);
        assert.match(workflow, /timeout-minutes:\s*\d+/);
        assert.match(workflow, /env:\s*\n\s*PUSH_DISPATCH_SECRET:\s*\$\{\{\s*secrets\.PUSH_DISPATCH_SECRET\s*\}\}/, 'secret must be passed via env');
        assert.match(workflow, /-X POST/);
        assert.match(workflow, /--max-time 45/);
        assert.match(workflow, /Authorization: Bearer \$PUSH_DISPATCH_SECRET/, 'curl must reference env secret, not raw expression');
        assert.equal(/Authorization: Bearer \$\{\{\s*secrets\./.test(workflow), false, 'secret must not be interpolated directly into shell line');
        assert.equal(/GET/.test(workflow), false);

        const libCode = fs.readFileSync(path.join(ROOT, 'lib/push.js'), 'utf8');
        assert.equal(libCode.includes('subscriptions.json'), false, 'single shared JSON store must not be used');
        assert.ok(libCode.includes("salaryhub/push/state.json"), 'state must live in one private state.json blob');
        assert.equal(/salaryhub\/push\/(subs|claims|locks|tombstones|ratelimit)\//.test(libCode), false, 'no per-record/claim/lock/tombstone/ratelimit blobs');
        assert.equal(/createClaim|tryAcquireLock|getTombstone|cleanupOldClaims|listAllClaims/.test(libCode), false, 'old multi-blob lock/claim helpers must be gone');
        assert.match(libCode, /result\.blob/, 'ETag must be read from result.blob.etag');
        assert.match(libCode, /ifMatch:\s*strongEtag/, 'state overwrites must use strong ifMatch ETag CAS');
        assert.match(libCode, /normalizeStrongEtag/, 'weak Vercel Blob GET ETags must be normalized to strong before ifMatch');
        assert.match(libCode, /replace\(\/\^W\\\/\/i,\s*''\)/, 'weak ETag W/ prefix must be stripped');
        assert.equal(libCode.includes("require('web-push')") || libCode.includes('require("web-push")'), false, 'must not require() the ESM web-push package');
        assert.match(libCode, /import\('web-push'\)/, 'web-push must be loaded with dynamic import()');
        assert.match(libCode, /loadWebPush\(options\)/, 'test and dispatch handlers must use the async loadWebPush helper');
        assert.match(libCode, /allowOverwrite:\s*false/);
        assert.match(libCode, /allowOverwrite:\s*true/);
        assert.equal(libCode.includes('lastNotifiedDate'), false, 'records must not store lastNotifiedDate');
        assert.ok(libCode.includes('lastClaimDate'), 'records use lastClaimDate');
        assert.ok(libCode.includes('tombstones') && libCode.includes('lineage'), 'state holds tombstones + lineage');
        assert.ok(libCode.includes('rateLimits'), 'state holds shared rate limits');
        assert.ok(!libCode.includes('addRandomSuffix: true'), 'state writes must disable random suffix');

        const scanFiles = [
            'app.js', 'sw.js', 'lib/push.js', 'vercel.json', '.github/workflows/push-dispatch.yml',
            'index.html', 'api/push/public-key.js', 'api/push/subscribe.js', 'api/push/unsubscribe.js',
            'api/push/test.js', 'api/push/dispatch.js', 'api/push/resubscribe.js'
        ];
        const privateKeyLiteral = /VAPID_PRIVATE_KEY\s*[:=]\s*['"][A-Za-z0-9_-]{16,}['"]/;
        for (const file of scanFiles) {
            const content = fs.readFileSync(path.join(ROOT, file), 'utf8');
            assert.equal(privateKeyLiteral.test(content), false, `${file} must not contain a private key literal`);
            if (file !== 'api/push/dispatch.js') {
                assert.equal(content.includes('unit-test-vapid-private-key'), false, `${file} must not contain test secret`);
            }
        }
        assert.ok(fs.readFileSync(path.join(ROOT, 'lib/push.js'), 'utf8').includes('env.VAPID_PRIVATE_KEY'), 'server must read VAPID_PRIVATE_KEY from env only');
        assert.equal(libCode.includes('unit-test-dispatch-secret'), false);
        for (const envFile of ['.env', '.env.local']) {
            assert.equal(fs.existsSync(path.join(ROOT, envFile)), false, `${envFile} must not be committed/exist`);
        }
        console.log('OK vercel.json/vercelignore/workflow hardening (env secret, permissions, concurrency, timeout, POST, curl --max-time 45), single-state CAS code and secret hygiene verified');
    }

    console.log('All Web Push assertions PASSED successfully!');
}

runMain().catch((err) => {
    console.error('Test failed:', err);
    process.exit(1);
});
