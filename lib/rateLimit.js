import { NextResponse } from 'next/server';

const buckets = new Map();
let lastCleanup = Date.now();
const MAX_BUCKETS = 10000;

export function getClientIp(request) {
  try {
    const xff = request.headers.get('x-forwarded-for');
    if (xff) return xff.split(',')[0].trim() || 'unknown';
    const realIp = request.headers.get('x-real-ip');
    if (realIp) return realIp.trim() || 'unknown';
  } catch {}
  return 'unknown';
}

function pruneBuckets(now) {
  if (now - lastCleanup < 60_000 && buckets.size < MAX_BUCKETS) return;
  lastCleanup = now;
  for (const [key, entry] of buckets) {
    if (entry.resetAt <= now) {
      buckets.delete(key);
    }
  }
  if (buckets.size > MAX_BUCKETS) {
    const overflow = buckets.size - MAX_BUCKETS;
    let removed = 0;
    for (const key of buckets.keys()) {
      buckets.delete(key);
      removed++;
      if (removed >= overflow) break;
    }
  }
}

/**
 * Lightweight in-memory fixed-window rate limiter per IP + route key.
 */
export function checkRateLimit(request, { key = 'default', limit = 30, windowMs = 60_000 } = {}) {
  const now = Date.now();
  pruneBuckets(now);

  const ip = getClientIp(request);
  const bucketKey = `${key}:${ip}`;
  let entry = buckets.get(bucketKey);

  if (!entry || entry.resetAt <= now) {
    entry = { count: 1, resetAt: now + windowMs };
    buckets.set(bucketKey, entry);
    return { allowed: true, remaining: Math.max(0, limit - 1), retryAfterSec: 0 };
  }

  entry.count += 1;
  if (entry.count > limit) {
    const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  return { allowed: true, remaining: Math.max(0, limit - entry.count), retryAfterSec: 0 };
}

export function rateLimitResponse(retryAfterSec = 60) {
  return NextResponse.json(
    { ok: false, success: false, error: 'Too many requests. Please try again shortly.' },
    {
      status: 429,
      headers: {
        'Retry-After': String(retryAfterSec),
      },
    }
  );
}
