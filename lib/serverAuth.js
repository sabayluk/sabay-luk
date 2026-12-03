import crypto from 'crypto';
import { NextResponse } from 'next/server';

export const SESSION_COOKIE_NAME = 'sabay_admin_session';
const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days

// Derive deterministic signing key from server-side secrets (never exposed to browser!)
function getSigningKey() {
  const rawSecret =
    process.env.AUTH_SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.ADMIN_SECRET ||
    process.env.RESEND_API_KEY ||
    'sabayluk_server_fallback_hmac_key_change_in_env';
  return crypto.createHash('sha256').update(`sabayluk_session_v2:${rawSecret}`).digest();
}

export function timingSafeEqualStr(a, b) {
  const strA = String(a ?? '');
  const strB = String(b ?? '');
  const bufA = Buffer.from(strA, 'utf8');
  const bufB = Buffer.from(strB, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function isHashedSecret(val) {
  return typeof val === 'string' && val.startsWith('scrypt$');
}

export function isWeakDefaultPassword(val) {
  const clean = String(val ?? '').trim().toLowerCase();
  const weakSet = new Set(['1234', '12345', '123456', '0000', '000000', '1111', 'password', 'admin', 'qwerty']);
  return weakSet.has(clean);
}

/**
 * Hash a password or PIN with a per-secret random 16-byte salt using scrypt (N=16384, r=8, p=1).
 */
export function hashPasswordScrypt(plainSecret) {
  const clean = String(plainSecret ?? '').trim();
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(clean, salt, 32).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

/**
 * Verify a candidate input against either a `scrypt$salt$hash` secret or a legacy plaintext secret.
 */
export function verifyPasswordSecret(plainInput, storedSecret) {
  const candidate = String(plainInput ?? '').trim();
  const stored = String(storedSecret ?? '').trim();
  if (!candidate || !stored) return false;
  if (stored === '__VAULT__' || stored === '__PROTECTED_IN_VAULT__' || stored === '__HASHED__') {
    return false;
  }
  if (stored.startsWith('scrypt$')) {
    const parts = stored.split('$');
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    if (!salt || !expectedHex) return false;
    try {
      const derived = crypto.scryptSync(candidate, salt, 32);
      const expected = Buffer.from(expectedHex, 'hex');
      if (derived.length !== expected.length) return false;
      return crypto.timingSafeEqual(derived, expected);
    } catch {
      return false;
    }
  }
  return timingSafeEqualStr(candidate, stored);
}

export function signSessionPayload(payload) {
  const exp = payload.exp || Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const fullPayload = { ...payload, exp, iat: Math.floor(Date.now() / 1000) };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningKey()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', getSigningKey()).update(encoded).digest('base64url');
  if (!timingSafeEqualStr(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.exp && Math.floor(Date.now() / 1000) > Number(parsed.exp)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function getVerifiedSessionFromRequest(request) {
  try {
    const cookieVal = request.cookies?.get?.(SESSION_COOKIE_NAME)?.value;
    if (cookieVal) {
      const verified = verifySessionToken(cookieVal);
      if (verified) return verified;
    }
    const rawCookieHeader = request.headers.get('cookie') || '';
    const match = rawCookieHeader.match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE_NAME}=([^;]+)`));
    if (match && match[1]) {
      return verifySessionToken(decodeURIComponent(match[1]));
    }
  } catch (_) {}
  return null;
}

export function attachSessionCookie(response, payload) {
  const token = signSessionPayload(payload);
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: token,
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
    secure: process.env.NODE_ENV === 'production'
  });
  return response;
}

export function clearSessionCookie(response) {
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: '',
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
    secure: process.env.NODE_ENV === 'production'
  });
  return response;
}

// 🛡️ In-Memory Brute-Force Rate Limiter (5 attempts -> 5 minute cooldown) 🛡️
const authAttemptsMap = new Map();
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 5 * 60 * 1000;

export function getClientIp(request) {
  const xff = request.headers.get('x-forwarded-for') || '';
  return xff.split(',')[0].trim() || request.headers.get('x-real-ip') || 'unknown';
}

export function checkAuthRateLimit(key) {
  const now = Date.now();
  const entry = authAttemptsMap.get(key);
  if (!entry) return { allowed: true, remaining: MAX_ATTEMPTS };

  if (entry.lockedUntil && now < entry.lockedUntil) {
    const retryAfterSec = Math.ceil((entry.lockedUntil - now) / 1000);
    return { allowed: false, retryAfterSec, remaining: 0 };
  }
  if (entry.lockedUntil && now >= entry.lockedUntil) {
    authAttemptsMap.delete(key);
    return { allowed: true, remaining: MAX_ATTEMPTS };
  }
  return { allowed: true, remaining: Math.max(0, MAX_ATTEMPTS - entry.count) };
}

export function recordAuthFailure(key) {
  const now = Date.now();
  const entry = authAttemptsMap.get(key) || { count: 0, firstAt: now, lockedUntil: 0 };
  if (now - entry.firstAt > LOCKOUT_MS) {
    entry.count = 0;
    entry.firstAt = now;
    entry.lockedUntil = 0;
  }
  entry.count += 1;
  if (entry.count >= MAX_ATTEMPTS) {
    entry.lockedUntil = now + LOCKOUT_MS;
  }
  authAttemptsMap.set(key, entry);
  return {
    count: entry.count,
    locked: Boolean(entry.lockedUntil && now < entry.lockedUntil),
    retryAfterSec: entry.lockedUntil ? Math.ceil((entry.lockedUntil - now) / 1000) : 0
  };
}

export function clearAuthFailures(key) {
  authAttemptsMap.delete(key);
}
