'use strict';

const crypto = require('node:crypto');
const { promisify } = require('node:util');

const scrypt = promisify(crypto.scrypt);

const SCHEMA_VERSION = 1;

const MAJORITIES = Object.freeze({
  simple: {
    id: 'simple',
    label: '简单多数',
    short: '过半数赞成（弃权不计）',
    description: '赞成票多于反对票即可通过，弃权不计入基数。',
  },
  absolute: {
    id: 'absolute',
    label: '绝对多数',
    short: '全体出席议员过半数赞成',
    description: '赞成票须超过本次会议全体出席议员人数的二分之一。',
  },
  two_thirds: {
    id: 'two_thirds',
    label: '三分之二多数',
    short: '全体出席议员三分之二赞成',
    description: '赞成票须达到本次会议全体出席议员人数的三分之二。',
  },
});

const CHOICES = Object.freeze({
  for: { id: 'for', label: '赞成', tone: 'for' },
  against: { id: 'against', label: '反对', tone: 'against' },
  abstain: { id: 'abstain', label: '弃权', tone: 'abstain' },
});

const TOPIC_STATUS = Object.freeze({
  queued: '待审议',
  current: '辩论中',
  voting: '投票中',
  passed: '已通过',
  rejected: '已否决',
  invalid: '表决无效',
  withdrawn: '已撤回',
  deferred: '未审议',
});

const RESERVED_NAMES = new Set([
  'admin',
  'administrator',
  'root',
  'system',
  'moderator',
  'speaker',
  '后台',
  '管理员',
  '主席',
  '主持人',
  '议长',
  '系统',
  '主席台',
  '议事厅',
]);

const AVATAR_COLORS = [
  '#9a6b3f',
  '#3f6b57',
  '#4a5f8a',
  '#8a4a55',
  '#75603c',
  '#496b72',
  '#6e5478',
  '#7a573f',
  '#4f6b3f',
  '#6b4a3f',
];

function iso(date = new Date()) {
  return date.toISOString();
}

function uid(prefix) {
  return `${prefix}_${crypto.randomBytes(9).toString('base64url')}`;
}

function cleanText(raw, maxLength) {
  if (typeof raw !== 'string') return '';
  // Preserve full-width punctuation and the writer's original characters.
  // Normalization is only applied to role names, where it aids matching.
  return raw
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, maxLength);
}

function normalizeRoleName(raw) {
  if (typeof raw !== 'string') {
    return { ok: false, error: '请输入角色名。' };
  }
  const value = raw.normalize('NFKC').trim().replace(/\s+/g, ' ');
  const length = Array.from(value).length;
  if (length < 2) return { ok: false, error: '角色名至少需要 2 个字符。' };
  if (length > 24) return { ok: false, error: '角色名不能超过 24 个字符。' };
  if (!/^[\p{L}\p{N}][\p{L}\p{N}\p{M} \-·・._'’]{0,23}$/u.test(value)) {
    return { ok: false, error: '角色名只能包含文字、数字、空格及 · - _ . 等符号，且需以文字或数字开头。' };
  }
  const key = value.toLocaleLowerCase('zh-CN');
  if (RESERVED_NAMES.has(key)) {
    return { ok: false, error: '该名称为系统保留名称，请使用其他角色名。' };
  }
  return { ok: true, value, key };
}

function validatePassword(password, kind) {
  if (typeof password !== 'string') return { ok: false, error: '请输入密码。' };
  const min = kind === 'admin' ? 8 : 6;
  if (password.length < min) {
    return { ok: false, error: `密码至少需要 ${min} 个字符。` };
  }
  if (password.length > 128) {
    return { ok: false, error: '密码不能超过 128 个字符。' };
  }
  return { ok: true };
}

async function hashSecret(secret) {
  const salt = crypto.randomBytes(16);
  const N = 16384;
  const r = 8;
  const p = 1;
  const key = await scrypt(secret, salt, 64, {
    N,
    r,
    p,
    maxmem: 64 * 1024 * 1024,
  });
  return `scrypt$${N}$${r}$${p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

async function verifySecret(secret, encoded) {
  if (typeof encoded !== 'string') return false;
  const parts = encoded.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  if (![N, r, p].every(Number.isInteger) || N < 1024 || r < 1 || p < 1) return false;
  let salt;
  let expected;
  try {
    salt = Buffer.from(parts[4], 'base64');
    expected = Buffer.from(parts[5], 'base64');
  } catch {
    return false;
  }
  try {
    const actual = await scrypt(secret, salt, expected.length, {
      N,
      r,
      p,
      maxmem: 128 * 1024 * 1024,
    });
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function colorFor(name) {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.codePointAt(0)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

function initialsFor(name) {
  const chars = Array.from(name.trim());
  if (!chars.length) return '议';
  if (/^[\p{Script=Han}]/u.test(chars[0])) {
    return chars.slice(0, 2).join('');
  }
  const words = name.trim().split(/\s+/);
  if (words.length > 1) return (words[0][0] + words[1][0]).toUpperCase();
  return chars.slice(0, 2).join('').toUpperCase();
}

function publicMember(member, online = false) {
  return {
    id: member.id,
    roleName: member.roleName,
    color: member.color,
    initials: initialsFor(member.roleName),
    online,
    joinedAt: member.joinedAt,
    lastJoinedAt: member.lastJoinedAt,
    stats: member.stats,
    banned: Boolean(member.bannedAt),
  };
}

function computeTally(topic, topicVotes, eligibleIds) {
  const counts = { for: 0, against: 0, abstain: 0 };
  let cast = 0;
  for (const memberId of eligibleIds) {
    const vote = topicVotes && topicVotes[memberId];
    if (vote && CHOICES[vote.choice]) {
      counts[vote.choice] += 1;
      cast += 1;
    }
  }
  const eligible = eligibleIds.length;
  const quorum = Number.isInteger(topic.quorum) && topic.quorum > 0 ? topic.quorum : 0;
  const quorumMet = eligible > 0 && cast >= quorum;
  const turnout = eligible > 0 ? cast / eligible : 0;
  let passed = false;
  let detail = '';

  if (!quorumMet) {
    detail = `参与表决 ${cast} 人，未达到法定人数 ${quorum} 人。`;
  } else if (topic.majority === 'simple') {
    passed = counts.for > counts.against && counts.for > 0;
    detail = `赞成 ${counts.for} 票、反对 ${counts.against} 票；简单多数要求赞成多于反对。`;
  } else if (topic.majority === 'absolute') {
    passed = counts.for * 2 > eligible;
    detail = `赞成 ${counts.for} 票；绝对多数要求超过全体出席议员 ${eligible} 人的半数。`;
  } else if (topic.majority === 'two_thirds') {
    passed = counts.for * 3 >= eligible * 2;
    detail = `赞成 ${counts.for} 票；三分之二多数要求达到全体出席议员 ${eligible} 人的三分之二。`;
  } else {
    detail = '未知的表决规则。';
  }

  const outcome = !quorumMet ? 'invalid' : passed ? 'passed' : 'rejected';
  return {
    outcome,
    passed,
    eligible,
    cast,
    counts,
    quorum,
    quorumMet,
    turnout,
    detail,
  };
}

function resultFromTally(topic, tally, endedBy, at = iso()) {
  return {
    outcome: tally.outcome,
    passed: tally.passed,
    for: tally.counts.for,
    against: tally.counts.against,
    abstain: tally.counts.abstain,
    eligible: tally.eligible,
    cast: tally.cast,
    quorum: tally.quorum,
    quorumMet: tally.quorumMet,
    turnout: tally.turnout,
    majority: topic.majority,
    majorityLabel: MAJORITIES[topic.majority]?.label || topic.majority,
    detail: tally.detail,
    endedBy,
    decidedAt: at,
  };
}

function topicStatusLabel(status) {
  return TOPIC_STATUS[status] || status;
}

function clampNumber(value, min, max, fallback) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.round(parsed)));
}

module.exports = {
  SCHEMA_VERSION,
  MAJORITIES,
  CHOICES,
  TOPIC_STATUS,
  RESERVED_NAMES,
  iso,
  uid,
  cleanText,
  normalizeRoleName,
  validatePassword,
  hashSecret,
  verifySecret,
  colorFor,
  initialsFor,
  publicMember,
  computeTally,
  resultFromTally,
  topicStatusLabel,
  clampNumber,
};
