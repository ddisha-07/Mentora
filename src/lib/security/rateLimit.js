"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.applyRateLimit = applyRateLimit;
const server_1 = require("next/server");
const buckets = new Map();
const MAX_BUCKETS = 2000;
function extractClientIp(request) {
    const xff = request.headers.get('x-forwarded-for');
    if (xff) {
        const first = xff.split(',')[0]?.trim();
        if (first)
            return first;
    }
    const realIp = request.headers.get('x-real-ip')?.trim();
    if (realIp)
        return realIp;
    return 'local';
}
function pruneOldBuckets(now, maxWindow) {
    if (buckets.size < MAX_BUCKETS)
        return;
    for (const [k, timestamps] of buckets.entries()) {
        const valid = timestamps.filter((t) => now - t < maxWindow);
        if (valid.length === 0)
            buckets.delete(k);
        else
            buckets.set(k, valid);
    }
}
/**
 * In-memory sliding-window rate limiter per route key + caller IP/UID.
 * Returns a 429 NextResponse when the quota is exceeded, or null when allowed.
 */
function applyRateLimit(request, options) {
    const now = Date.now();
    const id = options.identifier || extractClientIp(request);
    const bucketKey = `${options.key}:${id}`;
    pruneOldBuckets(now, options.windowMs);
    const existing = buckets.get(bucketKey) || [];
    const active = existing.filter((t) => now - t < options.windowMs);
    if (active.length >= options.limit) {
        const oldest = active[0] || now;
        const retryAfterSec = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
        return server_1.NextResponse.json({
            error: 'Too many requests. Please wait a moment and try again.',
            retryAfterSeconds: retryAfterSec,
        }, {
            status: 429,
            headers: {
                'Retry-After': String(retryAfterSec),
                'X-RateLimit-Limit': String(options.limit),
                'X-RateLimit-Remaining': '0',
            },
        });
    }
    active.push(now);
    buckets.set(bucketKey, active);
    return null;
}
