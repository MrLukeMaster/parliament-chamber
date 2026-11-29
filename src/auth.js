'use strict';

const crypto = require('node:crypto');

const COOKIE_ADMIN = 'pc_admin';
const COOKIE_MEMBER = 'pc_member';
const ADMIN_TTL_SECONDS = 12 * 60 * 60;
const MEMBER_TTL_SECONDS = 7 * 24 * 60 * 60;

function base64url(value) {
  return Buffer.from(value).toString('base64url');
}

function signToken(secret, payload) {
  const body = base64url(JSON.stringify(payload));
  const signature = crypto
    .createHmac('sha256', secret)
    .update(`v1.${body}`)
    .digest('base64url');
  return `v1.${body}.${signature}`;
}

function verifyToken(secret, token) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return null;
  try {
    const expected = crypto
      .createHmac('sha256', secret)
      .update(`v1.${parts[1]}`)
      .digest();
    const actual = Buffer.from(parts[2], 'base64url');
    if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (!payload || typeof payload !== 'object') return null;
    if (!Number.isFinite(payload.e) || payload.e < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

function issueAdminToken(secret, admin) {
  return signToken(secret, {
    r: 'admin',
    s: 'admin',
    v: admin.tokenVersion,
    e: Math.floor(Date.now() / 1000) + ADMIN_TTL_SECONDS,
    i: crypto.randomBytes(8).toString('base64url'),
  });
}

function issueMemberToken(secret, member) {
  return signToken(secret, {
    r: 'member',
    s: member.id,
    v: member.tokenVersion,
    e: Math.floor(Date.now() / 1000) + MEMBER_TTL_SECONDS,
    i: crypto.randomBytes(8).toString('base64url'),
  });
}

function verifyAdminToken(secret, token, admin) {
  const payload = verifyToken(secret, token);
  if (!payload || payload.r !== 'admin' || payload.s !== 'admin') return null;
  if (payload.v !== admin.tokenVersion) return null;
  return payload;
}

function verifyMemberToken(secret, token, member) {
  const payload = verifyToken(secret, token);
  if (!payload || payload.r !== 'member' || payload.s !== member.id) return null;
  if (payload.v !== member.tokenVersion) return null;
  return payload;
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const chunk of String(header).split(';')) {
    const index = chunk.indexOf('=');
    if (index === -1) continue;
    const name = chunk.slice(0, index).trim();
    const raw = chunk.slice(index + 1).trim();
    if (!name) continue;
    try {
      out[name] = decodeURIComponent(raw);
    } catch {
      out[name] = raw;
    }
  }
  return out;
}

function serializeCookie(name, value, { maxAge, secure = false, path = '/' } = {}) {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${path}`,
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (Number.isFinite(maxAge)) parts.push(`Max-Age=${Math.floor(maxAge)}`);
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

function clearCookie(name, { secure = false } = {}) {
  const parts = [`${name}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

function constantTimeEqual(a, b) {
  const left = Buffer.from(String(a ?? ''));
  const right = Buffer.from(String(b ?? ''));
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

function generateSetupCode() {
  return String(crypto.randomInt(100000, 1000000));
}

module.exports = {
  COOKIE_ADMIN,
  COOKIE_MEMBER,
  ADMIN_TTL_SECONDS,
  MEMBER_TTL_SECONDS,
  signToken,
  verifyToken,
  issueAdminToken,
  issueMemberToken,
  verifyAdminToken,
  verifyMemberToken,
  parseCookies,
  serializeCookie,
  clearCookie,
  constantTimeEqual,
  generateSetupCode,
};
