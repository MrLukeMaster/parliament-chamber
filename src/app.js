'use strict';

const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const { JsonStore } = require('./store');
const {
  MAJORITIES,
  CHOICES,
  TOPIC_STATUS,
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
} = require('./domain');
const {
  COOKIE_ADMIN,
  COOKIE_MEMBER,
  issueAdminToken,
  issueMemberToken,
  verifyAdminToken,
  verifyToken,
  parseCookies,
  serializeCookie,
  clearCookie,
  constantTimeEqual,
  generateSetupCode,
  ADMIN_TTL_SECONDS,
  MEMBER_TTL_SECONDS,
} = require('./auth');

const MAX_BODY_BYTES = 128 * 1024;
const APP_VERSION = '1.0.0';
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

function getOpenSession(state) {
  return state.sessions.find((session) => session.status === 'open') || null;
}

function findSession(state, id) {
  return state.sessions.find((session) => session.id === id) || null;
}

function findTopic(state, id) {
  return state.topics.find((topic) => topic.id === id) || null;
}

function findMember(state, id) {
  return state.members.find((member) => member.id === id) || null;
}

function attendanceIds(session) {
  if (!session || !Array.isArray(session.attendance)) return [];
  return session.attendance.map((entry) => entry.memberId);
}

function addAttendance(session, member) {
  if (!session || !member || member.bannedAt) return false;
  if (session.attendance.some((entry) => entry.memberId === member.id)) return false;
  session.attendance.push({
    memberId: member.id,
    roleName: member.roleName,
    joinedAt: iso(),
  });
  if (member.stats && typeof member.stats.sessions === 'number') {
    member.stats.sessions += 1;
  }
  return true;
}

function addAudit(state, actor, action, detail) {
  state.audit.unshift({
    id: uid('log'),
    at: iso(),
    actor,
    action,
    detail,
  });
  if (state.audit.length > 400) state.audit.length = 400;
}

function topicResultSummary(topic) {
  if (!topic || !topic.result) return null;
  return {
    outcome: topic.result.outcome,
    passed: topic.result.passed,
    for: topic.result.for,
    against: topic.result.against,
    abstain: topic.result.abstain,
    eligible: topic.result.eligible,
    cast: topic.result.cast,
    quorum: topic.result.quorum,
    quorumMet: topic.result.quorumMet,
    turnout: topic.result.turnout,
    majority: topic.result.majority,
    majorityLabel: topic.result.majorityLabel,
    detail: topic.result.detail,
    decidedAt: topic.result.decidedAt,
    endedBy: topic.result.endedBy,
  };
}

function topicView(state, topic, { admin = false, memberId = null, session = null } = {}) {
  if (!topic) return null;
  const eligibleIds = Array.isArray(topic.eligibleIds) ? topic.eligibleIds : [];
  const votes = state.votes[topic.id] || {};
  const tally = computeTally(topic, votes, eligibleIds);
  const isVoting = topic.status === 'voting';
  const isDecided = ['passed', 'rejected', 'invalid'].includes(topic.status);
  const view = {
    id: topic.id,
    serial: topic.serial,
    title: topic.title,
    summary: topic.summary,
    proposerName: topic.proposerName || '主席团',
    majority: topic.majority,
    majorityLabel: MAJORITIES[topic.majority]?.label || topic.majority,
    majorityShort: MAJORITIES[topic.majority]?.short || '',
    quorum: Number(topic.quorum) || 0,
    secret: Boolean(topic.secret),
    status: topic.status,
    statusLabel: topicStatusLabel(topic.status),
    createdAt: topic.createdAt,
    becameCurrentAt: topic.becameCurrentAt || null,
    voteStartedAt: topic.voteStartedAt || null,
    voteEndsAt: topic.voteEndsAt || null,
    voteEndedAt: topic.voteEndedAt || null,
    eligible: isVoting || isDecided ? eligibleIds.length : attendanceIds(session).length,
    cast: isVoting || isDecided ? tally.cast : 0,
    turnout: isVoting || isDecided ? tally.turnout : 0,
    youEligible: memberId ? eligibleIds.includes(memberId) : null,
    myVote: memberId && votes[memberId] ? votes[memberId].choice : null,
    myVoteAt: memberId && votes[memberId] ? votes[memberId].at : null,
  };
  if (isVoting) {
    view.vote = {
      startedAt: topic.voteStartedAt,
      endsAt: topic.voteEndsAt,
      cast: tally.cast,
      eligible: tally.eligible,
      turnout: tally.turnout,
      secret: Boolean(topic.secret),
    };
    if (admin) {
      view.tally = {
        for: tally.counts.for,
        against: tally.counts.against,
        abstain: tally.counts.abstain,
        cast: tally.cast,
        eligible: tally.eligible,
        turnout: tally.turnout,
      };
    }
  }
  if (isDecided || topic.result) {
    view.result = topicResultSummary(topic);
  }
  return view;
}

function sessionView(state, session, { admin = false } = {}) {
  if (!session) return null;
  const topics = (session.topicIds || [])
    .map((id) => findTopic(state, id))
    .filter(Boolean)
    .map((topic) => ({
      id: topic.id,
      serial: topic.serial,
      title: topic.title,
      status: topic.status,
      statusLabel: topicStatusLabel(topic.status),
      proposerName: topic.proposerName,
      majorityLabel: MAJORITIES[topic.majority]?.label || topic.majority,
      result: topicResultSummary(topic),
    }));
  return {
    id: session.id,
    number: session.number,
    title: session.title,
    status: session.status,
    startedAt: session.startedAt,
    endedAt: session.endedAt || null,
    attendanceCount: attendanceIds(session).length,
    topics,
  };
}

function speakerView(state, session, memberId) {
  if (!session) {
    return { current: null, queue: [], myPosition: null, requested: false };
  }
  const current = state.speaker.current;
  const queue = state.speaker.queue || [];
  const queueView = queue.map((entry, index) => ({
    roleName: entry.roleName,
    requestedAt: entry.requestedAt,
    position: index + 1,
    isMe: memberId ? entry.memberId === memberId : false,
  }));
  const myIndex = memberId ? queue.findIndex((entry) => entry.memberId === memberId) : -1;
  return {
    current: current
      ? {
          roleName: current.roleName,
          since: current.since,
          isMe: memberId ? current.memberId === memberId : false,
        }
      : null,
    queue: queueView,
    myPosition: myIndex >= 0 ? myIndex + 1 : null,
    requested: myIndex >= 0 || (current && memberId && current.memberId === memberId) || false,
  };
}

function announcementView(entry) {
  return {
    id: entry.id,
    text: entry.text,
    at: entry.at,
    by: entry.by || '主席台',
    kind: entry.kind || 'notice',
  };
}

function makeLastResult(topic) {
  if (!topic || !topic.result) return null;
  return {
    topicId: topic.id,
    title: topic.title,
    serial: topic.serial,
    ...topicResultSummary(topic),
  };
}

function myVoteHistory(state, member) {
  const items = [];
  for (const topic of state.topics) {
    const vote = state.votes[topic.id] && state.votes[topic.id][member.id];
    if (!vote || !topic.result) continue;
    const session = findSession(state, topic.sessionId);
    items.push({
      topicId: topic.id,
      title: topic.title,
      sessionNumber: session ? session.number : null,
      sessionTitle: session ? session.title : '',
      choice: vote.choice,
      choiceLabel: CHOICES[vote.choice]?.label || vote.choice,
      outcome: topic.result.outcome,
      outcomeLabel: TOPIC_STATUS[topic.status] || topic.status,
      decidedAt: topic.result.decidedAt,
      majorityLabel: topic.result.majorityLabel,
    });
  }
  items.sort((a, b) => String(b.decidedAt).localeCompare(String(a.decidedAt)));
  return items.slice(0, 40);
}

function createServer(options = {}) {
  return createServerAsync(options);
}

async function createServerAsync(options = {}) {
  const dataDir = path.resolve(options.dataDir || path.join(process.cwd(), 'data'));
  const publicDir = path.resolve(
    options.publicDir || path.join(__dirname, '..', 'public'),
  );
  const trustProxy = options.trustProxy ?? process.env.TRUST_PROXY === '1';
  const explicitSetupCode = Boolean(options.setupCode || process.env.SETUP_CODE);
  const setupCode = String(options.setupCode || process.env.SETUP_CODE || generateSetupCode());
  const logger = options.logger || console;
  const store = new JsonStore({ dataDir });
  await store.init();

  const sseClients = new Map();
  const rateBuckets = new Map();
  const startedAt = Date.now();
  let httpServer = null;
  let heartbeatTimer = null;
  let voteTimer = null;
  let rateTimer = null;
  let broadcastScheduled = false;
  let closing = false;

  function state() {
    return store.get();
  }

  function isSecure(req) {
    return (
      trustProxy &&
      String(req.headers['x-forwarded-proto'] || '')
        .split(',')[0]
        .trim() === 'https'
    );
  }

  function clientIp(req) {
    if (trustProxy) {
      const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
      if (forwarded) return forwarded;
    }
    return req.socket.remoteAddress || '';
  }

  function isLoopback(req) {
    const ip = clientIp(req).replace(/^::ffff:/, '');
    return ip === '127.0.0.1' || ip === '::1' || ip === 'localhost';
  }

  function setupCodeRequired(req) {
    if (explicitSetupCode) return true;
    return !isLoopback(req);
  }

  function checkSetupCode(req, provided) {
    if (!setupCodeRequired(req)) return true;
    return constantTimeEqual(provided, setupCode);
  }

  function hitRate(key, limit, windowMs) {
    const now = Date.now();
    let bucket = rateBuckets.get(key);
    if (!bucket || now >= bucket.resetAt) {
      bucket = { count: 0, resetAt: now + windowMs };
      rateBuckets.set(key, bucket);
    }
    bucket.count += 1;
    if (bucket.count > limit) {
      return {
        ok: false,
        retryAfter: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
      };
    }
    return { ok: true };
  }

  function clearRate(key) {
    rateBuckets.delete(key);
  }

  function getAdmin(req) {
    const cookies = parseCookies(req.headers.cookie);
    const current = state();
    return verifyAdminToken(current.authSecret, cookies[COOKIE_ADMIN], current.admin);
  }

  function getMember(req) {
    const cookies = parseCookies(req.headers.cookie);
    const current = state();
    const token = cookies[COOKIE_MEMBER];
    if (!token) return null;
    const payload = verifyToken(current.authSecret, token);
    if (!payload || payload.r !== 'member') return null;
    const member = findMember(current, payload.s);
    if (!member) return null;
    if (member.bannedAt) return { banned: true, member };
    if (payload.v !== member.tokenVersion) return null;
    return { member, payload };
  }

  function requireAdmin(req) {
    const payload = getAdmin(req);
    if (!payload) throw new HttpError(401, '请先进入主席台。', 'unauthorized');
    return payload;
  }

  function requireMember(req) {
    const result = getMember(req);
    if (!result) throw new HttpError(401, '请先以议员身份加入房间。', 'unauthorized');
    if (result.banned) throw new HttpError(403, '你已被移出房间。', 'banned');
    return result.member;
  }

  function secureCookie(req) {
    return isSecure(req) || options.secureCookies === true;
  }

  function setAdminCookie(req, res, token) {
    res.setHeader(
      'Set-Cookie',
      serializeCookie(COOKIE_ADMIN, token, {
        maxAge: ADMIN_TTL_SECONDS,
        secure: secureCookie(req),
      }),
    );
  }

  function setMemberCookie(req, res, token) {
    res.setHeader(
      'Set-Cookie',
      serializeCookie(COOKIE_MEMBER, token, {
        maxAge: MEMBER_TTL_SECONDS,
        secure: secureCookie(req),
      }),
    );
  }

  function onlineMemberIds() {
    const set = new Set();
    for (const client of sseClients.values()) {
      if (client.role === 'member') set.add(client.memberId);
    }
    return set;
  }

  function buildBootstrap(req) {
    const current = state();
    const session = getOpenSession(current);
    const configured = Boolean(current.room.passwordHash && current.admin.passwordHash);
    return {
      ok: true,
      configured,
      roomName: current.room.name,
      joinOpen: Boolean(current.room.joinOpen),
      sessionOpen: Boolean(session),
      onlineCount: onlineMemberIds().size,
      setupCodeRequired: configured ? false : setupCodeRequired(req),
      setupCodeHint:
        !configured && !explicitSetupCode && isLoopback(req) ? setupCode : null,
      devMode: process.env.DEV_MODE === '1',
      serverTime: iso(),
      version: APP_VERSION,
    };
  }

  function buildPublicState(member = null) {
    const current = state();
    const session = getOpenSession(current);
    const online = onlineMemberIds();
    const currentTopic = session ? findTopic(current, session.currentTopicId) : null;
    const attendance = attendanceIds(session);
    const configured = Boolean(current.room.passwordHash && current.admin.passwordHash);
    const history = current.sessions
      .filter((item) => item.status === 'closed')
      .slice()
      .sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)))
      .slice(0, 12)
      .map((item) => sessionView(current, item));
    const announcements = current.announcements
      .slice(-10)
      .reverse()
      .map(announcementView);
    const base = {
      ok: true,
      configured,
      serverTime: iso(),
      room: {
        name: current.room.name,
        joinOpen: Boolean(current.room.joinOpen),
      },
      conference: session
        ? {
            id: session.id,
            number: session.number,
            title: session.title,
            status: session.status,
            startedAt: session.startedAt,
            attendanceCount: attendance.length,
            youAttended: member ? attendance.includes(member.id) : false,
          }
        : null,
      nextSessionNumber: Number(current.counters.session || 0) + 1,
      topic: currentTopic
        ? topicView(current, currentTopic, {
            memberId: member ? member.id : null,
            session,
          })
        : null,
      speakers: speakerView(current, session, member ? member.id : null),
      onlineCount: online.size,
      announcements,
      history,
      lastResult: current.lastResult || null,
      rules: Object.values(MAJORITIES).map((rule) => ({
        id: rule.id,
        label: rule.label,
        short: rule.short,
        description: rule.description,
      })),
    };
    if (member) {
      base.me = {
        id: member.id,
        roleName: member.roleName,
        color: member.color,
        initials: initialsFor(member.roleName),
        joinedAt: member.joinedAt,
        lastJoinedAt: member.lastJoinedAt,
        stats: {
          sessions: member.stats?.sessions || 0,
          votes: member.stats?.votes || 0,
        },
        attendanceCount: current.sessions.filter((item) =>
          attendanceIds(item).includes(member.id),
        ).length,
        present: Boolean(session && attendance.includes(member.id)),
        online: online.has(member.id),
      };
      base.myHistory = myVoteHistory(current, member);
    }
    return base;
  }

  function buildAdminState() {
    const current = state();
    const session = getOpenSession(current);
    const online = onlineMemberIds();
    const currentTopic = session ? findTopic(current, session.currentTopicId) : null;
    const attendance = attendanceIds(session);
    const votes = currentTopic && currentTopic.status === 'voting'
      ? current.votes[currentTopic.id] || {}
      : {};
    const memberViews = current.members.map((member) => {
      const view = publicMember(member, online.has(member.id));
      view.lastSeenAt = member.lastSeenAt || null;
      view.bannedAt = member.bannedAt || null;
      view.presentInSession = Boolean(session && attendance.includes(member.id));
      if (currentTopic && currentTopic.status === 'voting') {
        const vote = votes[member.id];
        view.vote = {
          voted: Boolean(vote),
          at: vote ? vote.at : null,
          choice: vote && !currentTopic.secret ? vote.choice : null,
        };
      } else {
        view.vote = null;
      }
      return view;
    });
    memberViews.sort((a, b) => {
      if (a.online !== b.online) return a.online ? -1 : 1;
      if (a.banned !== b.banned) return a.banned ? 1 : -1;
      return String(a.joinedAt).localeCompare(String(b.joinedAt));
    });
    const queue = session
      ? current.topics
          .filter((topic) => topic.sessionId === session.id && topic.status === 'queued')
          .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
          .map((topic) => topicView(current, topic, { admin: true, session }))
      : [];
    const topicsInSession = session
      ? current.topics.filter((topic) => topic.sessionId === session.id)
      : [];
    const history = current.sessions
      .filter((item) => item.status === 'closed')
      .slice()
      .sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)))
      .slice(0, 40)
      .map((item) => sessionView(current, item, { admin: true }));
    return {
      ok: true,
      serverTime: iso(),
      room: {
        name: current.room.name,
        joinOpen: Boolean(current.room.joinOpen),
        updatedAt: current.room.updatedAt || null,
      },
      conference: session
        ? {
            ...sessionView(current, session, { admin: true }),
            currentTopicId: session.currentTopicId || null,
            topicCount: topicsInSession.length,
            decidedCount: topicsInSession.filter((topic) =>
              ['passed', 'rejected', 'invalid'].includes(topic.status),
            ).length,
            attendanceCount: attendance.length,
          }
        : null,
      nextSessionNumber: Number(current.counters.session || 0) + 1,
      topic: currentTopic
        ? topicView(current, currentTopic, { admin: true, session })
        : null,
      queue,
      speakers: speakerView(current, session, null),
      members: memberViews,
      stats: {
        memberCount: current.members.length,
        onlineCount: online.size,
        sessionAttendance: attendance.length,
        decidedTopics: topicsInSession.filter((topic) =>
          ['passed', 'rejected', 'invalid'].includes(topic.status),
        ).length,
        pendingTopics: queue.length,
      },
      announcements: current.announcements
        .slice(-10)
        .reverse()
        .map(announcementView),
      history,
      audit: current.audit.slice(0, 40),
      lastResult: current.lastResult || null,
      rules: Object.values(MAJORITIES).map((rule) => ({
        id: rule.id,
        label: rule.label,
        short: rule.short,
        description: rule.description,
      })),
    };
  }

  function writeSse(res, event, payload) {
    res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
  }

  function sendClientState(client) {
    if (client.closed) return;
    try {
      const current = state();
      if (client.role === 'admin') {
        // Changing the admin password rotates tokenVersion. Close old admin
        // streams; the initiating admin reconnects with the new cookie, while
        // other sessions fail re-authentication and return to the login screen.
        if (client.adminVersion !== current.admin.tokenVersion) {
          client.closed = true;
          client.res.end();
          return;
        }
        writeSse(client.res, 'state', buildAdminState());
        return;
      }
      const member = findMember(current, client.memberId);
      if (!member || member.bannedAt || member.tokenVersion !== client.memberVersion) {
        writeSse(client.res, 'kicked', { reason: 'removed' });
        client.closed = true;
        client.res.end();
        return;
      }
      writeSse(client.res, 'state', buildPublicState(member));
    } catch (error) {
      logger.error('[sse] 发送状态失败', error);
      client.closed = true;
      try {
        client.res.end();
      } catch {
        // ignore
      }
    }
  }

  function broadcastNow() {
    broadcastScheduled = false;
    for (const client of [...sseClients.values()]) {
      sendClientState(client);
    }
  }

  function scheduleBroadcast() {
    if (broadcastScheduled || closing) return;
    broadcastScheduled = true;
    setImmediate(broadcastNow);
  }

  function removeClient(client) {
    if (!sseClients.has(client.id)) return;
    sseClients.delete(client.id);
    scheduleBroadcast();
  }

  function addAnnouncement(stateDraft, text, actor = '主席台', kind = 'notice') {
    const session = getOpenSession(stateDraft);
    const entry = {
      id: uid('notice'),
      text,
      at: iso(),
      by: actor,
      kind,
      sessionId: session ? session.id : null,
    };
    stateDraft.announcements.push(entry);
    if (stateDraft.announcements.length > 120) {
      stateDraft.announcements.splice(0, stateDraft.announcements.length - 120);
    }
    return entry;
  }

  function finishVoteInState(stateDraft, topic, endedBy) {
    if (!topic || topic.status !== 'voting') return null;
    const eligible = Array.isArray(topic.eligibleIds) ? topic.eligibleIds : [];
    const tally = computeTally(topic, stateDraft.votes[topic.id] || {}, eligible);
    const endedAt = iso();
    const result = resultFromTally(topic, tally, endedBy, endedAt);
    topic.status = result.outcome;
    topic.voteEndedAt = endedAt;
    topic.result = result;
    topic.resultBroadcastAt = endedAt;
    stateDraft.lastResult = makeLastResult(topic);
    const session = findSession(stateDraft, topic.sessionId);
    if (session) {
      session.currentTopicId = topic.id;
    }
    stateDraft.speaker = { current: null, queue: [] };
    addAudit(
      stateDraft,
      '系统',
      'vote.end',
      `议题《${topic.title}》表决结束：${TOPIC_STATUS[topic.status] || topic.status}`,
    );
    return result;
  }

  async function closeExpiredVote() {
    const current = state();
    const session = getOpenSession(current);
    const topic = session ? findTopic(current, session.currentTopicId) : null;
    if (!topic || topic.status !== 'voting' || !topic.voteEndsAt) return;
    if (Date.parse(topic.voteEndsAt) > Date.now()) return;
    try {
      await store.update((draft) => {
        const draftTopic = findTopic(draft, topic.id);
        if (!draftTopic || draftTopic.status !== 'voting') return;
        if (Date.parse(draftTopic.voteEndsAt) > Date.now()) return;
        finishVoteInState(draft, draftTopic, 'timer');
        addAnnouncement(draft, `《${draftTopic.title}》的表决已自动截止。`, '主席台', 'result');
      });
      scheduleBroadcast();
    } catch (error) {
      logger.error('[vote] 自动截止失败', error);
    }
  }

  function baseHeaders() {
    return {
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'X-Frame-Options': 'DENY',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
      'Content-Security-Policy':
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    };
  }

  function sendJson(res, status, payload, extraHeaders = {}) {
    const body = Buffer.from(JSON.stringify(payload));
    res.writeHead(status, {
      ...baseHeaders(),
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': body.length,
      'Cache-Control': 'no-store',
      ...extraHeaders,
    });
    res.end(body);
  }

  function sendError(res, error) {
    if (error instanceof HttpError) {
      sendJson(res, error.status, { ok: false, error: error.message, code: error.code });
      return;
    }
    logger.error('[server]', error);
    sendJson(res, 500, { ok: false, error: '服务器处理请求时发生错误。' });
  }

  async function readJson(req) {
    const length = Number(req.headers['content-length'] || 0);
    if (length > MAX_BODY_BYTES) {
      req.destroy();
      throw new HttpError(413, '请求内容过大。');
    }
    const chunks = [];
    let total = 0;
    for await (const chunk of req) {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        req.destroy();
        throw new HttpError(413, '请求内容过大。');
      }
      chunks.push(chunk);
    }
    if (!total) return {};
    const contentType = String(req.headers['content-type'] || '');
    if (!contentType.toLowerCase().includes('application/json')) {
      throw new HttpError(415, '请求必须使用 application/json。');
    }
    try {
      const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('not an object');
      }
      return parsed;
    } catch {
      throw new HttpError(400, '请求 JSON 格式无效。');
    }
  }

  function requireCsrf(req) {
    if (String(req.headers['x-requested-with'] || '') !== 'ParliamentClient') {
      throw new HttpError(403, '请求来源校验失败，请刷新页面后重试。', 'csrf');
    }
  }

  function parseBodyText(body, field, max, label) {
    const value = cleanText(body[field], max);
    if (!value) throw new HttpError(400, `请填写${label}。`);
    return value;
  }

  function validateMajority(value) {
    if (!MAJORITIES[value]) throw new HttpError(400, '请选择有效的表决规则。');
    return value;
  }

  function validateQuorum(value) {
    if (value === undefined || value === null || value === '') return 0;
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 10000) {
      throw new HttpError(400, '法定人数必须是 0 到 10000 之间的整数。');
    }
    return parsed;
  }

  async function handleSetup(req, res, body) {
    const current = state();
    if (current.room.passwordHash || current.admin.passwordHash) {
      throw new HttpError(409, '议会已经初始化，请直接登录。');
    }
    const limit = hitRate(`setup:${clientIp(req)}`, 8, 10 * 60 * 1000);
    if (!limit.ok) {
      throw new HttpError(429, `尝试次数过多，请 ${limit.retryAfter} 秒后再试。`);
    }
    if (setupCodeRequired(req) && !checkSetupCode(req, body.setupCode)) {
      throw new HttpError(403, '初始化代码不正确，请查看服务器启动日志。', 'setup_code');
    }
    const adminCheck = validatePassword(body.adminPassword, 'admin');
    if (!adminCheck.ok) throw new HttpError(400, adminCheck.error);
    const roomCheck = validatePassword(body.roomPassword, 'room');
    if (!roomCheck.ok) throw new HttpError(400, roomCheck.error);
    const roomName = cleanText(body.roomName, 40) || '第一议会厅';
    if (Array.from(roomName).length < 2) {
      throw new HttpError(400, '房间名称至少需要 2 个字符。');
    }
    const adminHash = await hashSecret(body.adminPassword);
    const roomHash = await hashSecret(body.roomPassword);
    let token = null;
    await store.update((draft) => {
      if (draft.room.passwordHash || draft.admin.passwordHash) {
        throw new HttpError(409, '议会已经初始化，请直接登录。');
      }
      draft.room.name = roomName;
      draft.room.passwordHash = roomHash;
      draft.room.joinOpen = true;
      draft.room.updatedAt = iso();
      draft.admin.passwordHash = adminHash;
      draft.admin.updatedAt = iso();
      draft.admin.tokenVersion = 1;
      addAudit(draft, '主席台', 'setup', `初始化议会「${roomName}」`);
      token = issueAdminToken(draft.authSecret, draft.admin);
    });
    clearRate(`setup:${clientIp(req)}`);
    setAdminCookie(req, res, token);
    sendJson(res, 200, { ok: true, redirect: 'admin' });
    scheduleBroadcast();
  }

  async function handleAdminLogin(req, res, body) {
    const current = state();
    if (!current.admin.passwordHash) {
      throw new HttpError(409, '议会尚未初始化。', 'not_configured');
    }
    const limit = hitRate(`admin-login:${clientIp(req)}`, 8, 10 * 60 * 1000);
    if (!limit.ok) {
      throw new HttpError(429, `尝试次数过多，请 ${limit.retryAfter} 秒后再试。`);
    }
    const password = typeof body.password === 'string' ? body.password : '';
    const valid = await verifySecret(password, current.admin.passwordHash);
    if (!valid) {
      throw new HttpError(401, '管理密码不正确。', 'bad_password');
    }
    clearRate(`admin-login:${clientIp(req)}`);
    const token = issueAdminToken(current.authSecret, current.admin);
    setAdminCookie(req, res, token);
    sendJson(res, 200, { ok: true });
  }

  function handleAdminLogout(req, res) {
    res.setHeader('Set-Cookie', clearCookie(COOKIE_ADMIN, { secure: secureCookie(req) }));
    sendJson(res, 200, { ok: true });
  }

  async function handleMemberJoin(req, res, body) {
    const current = state();
    if (!current.room.passwordHash) {
      throw new HttpError(409, '议会尚未初始化，请等待主持人完成设置。', 'not_configured');
    }
    if (!current.room.joinOpen) {
      throw new HttpError(403, '房间暂未开放加入，请联系主持人。', 'join_closed');
    }
    const limit = hitRate(`join:${clientIp(req)}`, 15, 10 * 60 * 1000);
    if (!limit.ok) {
      throw new HttpError(429, `尝试次数过多，请 ${limit.retryAfter} 秒后再试。`);
    }
    const name = normalizeRoleName(body.roleName);
    if (!name.ok) throw new HttpError(400, name.error);
    const password = typeof body.password === 'string' ? body.password : '';
    const valid = await verifySecret(password, current.room.passwordHash);
    if (!valid) {
      throw new HttpError(401, '房间口令不正确。', 'bad_password');
    }
    clearRate(`join:${clientIp(req)}`);
    let member = current.members.find((item) => item.key === name.key) || null;
    if (member && member.bannedAt) {
      throw new HttpError(403, '该角色已被移出房间，请联系主持人。', 'banned');
    }
    let token = null;
    let created = false;
    await store.update((draft) => {
      if (!draft.room.joinOpen) {
        throw new HttpError(403, '房间暂未开放加入，请联系主持人。');
      }
      let target = draft.members.find((item) => item.key === name.key);
      if (target && target.bannedAt) {
        throw new HttpError(403, '该角色已被移出房间，请联系主持人。');
      }
      if (!target) {
        created = true;
        draft.counters.member = Number(draft.counters.member || 0) + 1;
        target = {
          id: uid('mem'),
          roleName: name.value,
          key: name.key,
          color: colorFor(name.value),
          joinedAt: iso(),
          lastJoinedAt: iso(),
          lastSeenAt: iso(),
          joinCount: 1,
          tokenVersion: 1,
          bannedAt: null,
          stats: { sessions: 0, votes: 0 },
        };
        draft.members.push(target);
        addAudit(draft, '主席台', 'member.join', `${target.roleName} 首次加入房间`);
      } else {
        target.roleName = name.value;
        target.key = name.key;
        target.lastJoinedAt = iso();
        target.lastSeenAt = iso();
        target.joinCount = Number(target.joinCount || 0) + 1;
      }
      const session = getOpenSession(draft);
      if (session) addAttendance(session, target);
      token = issueMemberToken(draft.authSecret, target);
      member = target;
    });
    setMemberCookie(req, res, token);
    sendJson(res, 200, {
      ok: true,
      created,
      member: {
        id: member.id,
        roleName: member.roleName,
        color: member.color,
      },
    });
    scheduleBroadcast();
  }

  function handleMemberLogout(req, res) {
    res.setHeader('Set-Cookie', clearCookie(COOKIE_MEMBER, { secure: secureCookie(req) }));
    sendJson(res, 200, { ok: true });
  }

  async function handleMemberVote(req, res, body) {
    const member = requireMember(req);
    const choice = body.choice;
    if (!CHOICES[choice]) throw new HttpError(400, '请选择赞成、反对或弃权。');
    await store.update((draft) => {
      const session = getOpenSession(draft);
      const topic = session ? findTopic(draft, session.currentTopicId) : null;
      if (!topic || topic.status !== 'voting') {
        throw new HttpError(409, '当前没有正在进行的表决。', 'not_voting');
      }
      if (topic.voteEndsAt && Date.parse(topic.voteEndsAt) <= Date.now()) {
        throw new HttpError(409, '表决已经截止。', 'vote_closed');
      }
      const eligible = Array.isArray(topic.eligibleIds) ? topic.eligibleIds : [];
      if (!eligible.includes(member.id)) {
        throw new HttpError(403, '你不在本次表决的出席名单中。', 'not_eligible');
      }
      const targetMember = findMember(draft, member.id);
      if (!targetMember || targetMember.bannedAt) {
        throw new HttpError(403, '你已被移出房间。', 'banned');
      }
      if (!draft.votes[topic.id]) draft.votes[topic.id] = {};
      const existing = draft.votes[topic.id][member.id];
      draft.votes[topic.id][member.id] = { choice, at: iso() };
      if (!existing && targetMember.stats) targetMember.stats.votes += 1;
    });
    sendJson(res, 200, { ok: true });
    scheduleBroadcast();
  }

  async function handleMemberSpeak(req, res) {
    const member = requireMember(req);
    await store.update((draft) => {
      const session = getOpenSession(draft);
      if (!session) throw new HttpError(409, '会议尚未开始。', 'no_session');
      const topic = findTopic(draft, session.currentTopicId);
      if (!topic || topic.status !== 'current') {
        throw new HttpError(409, '当前没有处于辩论阶段的议题。', 'not_debating');
      }
      if (!attendanceIds(session).includes(member.id)) {
        throw new HttpError(403, '你未出席本次会议。', 'not_attending');
      }
      const targetMember = findMember(draft, member.id);
      if (!targetMember || targetMember.bannedAt) {
        throw new HttpError(403, '你已被移出房间。', 'banned');
      }
      if (draft.speaker.current && draft.speaker.current.memberId === member.id) {
        throw new HttpError(409, '你正在发言。', 'already_speaking');
      }
      if (draft.speaker.queue.some((entry) => entry.memberId === member.id)) {
        throw new HttpError(409, '你已在发言队列中。', 'already_queued');
      }
      draft.speaker.queue.push({
        memberId: member.id,
        roleName: member.roleName,
        requestedAt: iso(),
      });
    });
    sendJson(res, 200, { ok: true });
    scheduleBroadcast();
  }

  async function handleMemberUnspeak(req, res) {
    const member = requireMember(req);
    await store.update((draft) => {
      draft.speaker.queue = draft.speaker.queue.filter(
        (entry) => entry.memberId !== member.id,
      );
    });
    sendJson(res, 200, { ok: true });
    scheduleBroadcast();
  }

  async function handleStartSession(req, res, body) {
    requireAdmin(req);
    const current = state();
    if (!current.room.passwordHash) {
      throw new HttpError(409, '请先完成议会初始化。', 'not_configured');
    }
    if (getOpenSession(current)) {
      throw new HttpError(409, '已有会议正在进行。', 'session_open');
    }
    const title = cleanText(body.title, 80) || `第 ${Number(current.counters.session || 0) + 1} 届会议`;
    const online = onlineMemberIds();
    let sessionId = null;
    await store.update((draft) => {
      if (getOpenSession(draft)) throw new HttpError(409, '已有会议正在进行。');
      draft.counters.session = Number(draft.counters.session || 0) + 1;
      const session = {
        id: uid('ses'),
        number: draft.counters.session,
        title,
        status: 'open',
        startedAt: iso(),
        endedAt: null,
        attendance: [],
        topicIds: [],
        currentTopicId: null,
      };
      for (const member of draft.members) {
        if (member.bannedAt) continue;
        if (online.has(member.id)) addAttendance(session, member);
      }
      draft.sessions.push(session);
      draft.speaker = { current: null, queue: [] };
      draft.lastResult = null;
      sessionId = session.id;
      addAudit(draft, '主席台', 'session.start', `开始「${title}」`);
    });
    sendJson(res, 200, { ok: true, sessionId });
    scheduleBroadcast();
  }

  async function handleEndSession(req, res) {
    requireAdmin(req);
    await store.update((draft) => {
      const session = getOpenSession(draft);
      if (!session) throw new HttpError(409, '当前没有进行中的会议。');
      const activeVote = findTopic(draft, session.currentTopicId);
      if (activeVote && activeVote.status === 'voting') {
        throw new HttpError(409, '请先结束当前表决，再结束会议。', 'vote_open');
      }
      for (const topic of draft.topics) {
        if (topic.sessionId !== session.id) continue;
        if (topic.status === 'queued' || topic.status === 'current') {
          topic.status = 'deferred';
          topic.closedAt = iso();
          topic.closedReason = 'session_ended';
        }
      }
      session.status = 'closed';
      session.endedAt = iso();
      session.currentTopicId = null;
      draft.speaker = { current: null, queue: [] };
      addAudit(draft, '主席台', 'session.end', `结束「${session.title}」`);
    });
    sendJson(res, 200, { ok: true });
    scheduleBroadcast();
  }

  async function handleCreateTopic(req, res, body) {
    requireAdmin(req);
    const title = parseBodyText(body, 'title', 120, '议题名称');
    if (Array.from(title).length < 2) throw new HttpError(400, '议题名称至少需要 2 个字符。');
    const summary = cleanText(body.summary, 3000);
    const majority = validateMajority(body.majority || 'simple');
    const quorum = validateQuorum(body.quorum);
    const secret = Boolean(body.secret);
    const current = state();
    const session = getOpenSession(current);
    if (!session) throw new HttpError(409, '请先开始会议，再提交议题。', 'no_session');
    let proposerName = '主席团';
    if (body.proposerId) {
      const proposer = findMember(current, String(body.proposerId));
      if (!proposer) throw new HttpError(400, '提案人不存在。');
      proposerName = proposer.roleName;
    }
    let topicId = null;
    await store.update((draft) => {
      const targetSession = getOpenSession(draft);
      if (!targetSession) throw new HttpError(409, '请先开始会议，再提交议题。');
      draft.counters.topic = Number(draft.counters.topic || 0) + 1;
      const topic = {
        id: uid('top'),
        serial: draft.counters.topic,
        sessionId: targetSession.id,
        title,
        summary,
        proposerMemberId: body.proposerId ? String(body.proposerId) : null,
        proposerName,
        majority,
        quorum,
        secret,
        status: 'queued',
        createdAt: iso(),
        becameCurrentAt: null,
        voteStartedAt: null,
        voteEndsAt: null,
        voteEndedAt: null,
        eligibleIds: [],
        result: null,
      };
      draft.topics.push(topic);
      targetSession.topicIds.push(topic.id);
      if (!targetSession.currentTopicId) {
        targetSession.currentTopicId = topic.id;
        topic.status = 'current';
        topic.becameCurrentAt = iso();
        draft.speaker = { current: null, queue: [] };
      }
      topicId = topic.id;
      addAudit(draft, '主席台', 'topic.create', `提交议题《${title}》`);
    });
    sendJson(res, 200, { ok: true, topicId });
    scheduleBroadcast();
  }

  async function handleUpdateTopic(req, res, topicId, body) {
    requireAdmin(req);
    await store.update((draft) => {
      const topic = findTopic(draft, topicId);
      if (!topic) throw new HttpError(404, '议题不存在。');
      if (!['queued', 'current'].includes(topic.status)) {
        throw new HttpError(409, '表决开始后不能再修改议题。');
      }
      if (body.title !== undefined) {
        const title = cleanText(body.title, 120);
        if (Array.from(title).length < 2) throw new HttpError(400, '议题名称至少需要 2 个字符。');
        topic.title = title;
      }
      if (body.summary !== undefined) topic.summary = cleanText(body.summary, 3000);
      if (body.majority !== undefined) topic.majority = validateMajority(body.majority);
      if (body.quorum !== undefined) topic.quorum = validateQuorum(body.quorum);
      if (body.secret !== undefined) topic.secret = Boolean(body.secret);
      if (body.proposerId !== undefined) {
        if (!body.proposerId) {
          topic.proposerMemberId = null;
          topic.proposerName = '主席团';
        } else {
          const proposer = findMember(draft, String(body.proposerId));
          if (!proposer) throw new HttpError(400, '提案人不存在。');
          topic.proposerMemberId = proposer.id;
          topic.proposerName = proposer.roleName;
        }
      }
      addAudit(draft, '主席台', 'topic.update', `修改议题《${topic.title}》`);
    });
    sendJson(res, 200, { ok: true });
    scheduleBroadcast();
  }

  async function handleDeleteTopic(req, res, topicId) {
    requireAdmin(req);
    await store.update((draft) => {
      const topic = findTopic(draft, topicId);
      if (!topic) throw new HttpError(404, '议题不存在。');
      if (topic.status !== 'queued') {
        throw new HttpError(409, '只能删除待审议的议题。');
      }
      draft.topics = draft.topics.filter((item) => item.id !== topic.id);
      const session = findSession(draft, topic.sessionId);
      if (session) {
        session.topicIds = session.topicIds.filter((id) => id !== topic.id);
        if (session.currentTopicId === topic.id) session.currentTopicId = null;
      }
      delete draft.votes[topic.id];
      addAudit(draft, '主席台', 'topic.delete', `删除议题《${topic.title}》`);
    });
    sendJson(res, 200, { ok: true });
    scheduleBroadcast();
  }

  async function handleSetCurrentTopic(req, res, topicId) {
    requireAdmin(req);
    await store.update((draft) => {
      const session = getOpenSession(draft);
      if (!session) throw new HttpError(409, '请先开始会议。');
      const topic = findTopic(draft, topicId);
      if (!topic || topic.sessionId !== session.id) throw new HttpError(404, '议题不存在。');
      if (topic.status !== 'queued') {
        throw new HttpError(409, '只能将待审议的议题设入议程。');
      }
      const existing = findTopic(draft, session.currentTopicId);
      if (existing && existing.status === 'voting') {
        throw new HttpError(409, '当前议题正在表决，不能切换。', 'vote_open');
      }
      if (existing && existing.status === 'current') {
        existing.status = 'queued';
      }
      session.currentTopicId = topic.id;
      topic.status = 'current';
      topic.becameCurrentAt = iso();
      draft.speaker = { current: null, queue: [] };
      addAudit(draft, '主席台', 'topic.current', `将《${topic.title}》列入当前议程`);
    });
    sendJson(res, 200, { ok: true });
    scheduleBroadcast();
  }

  async function handleWithdrawTopic(req, res, topicId) {
    requireAdmin(req);
    await store.update((draft) => {
      const topic = findTopic(draft, topicId);
      if (!topic) throw new HttpError(404, '议题不存在。');
      if (!['queued', 'current'].includes(topic.status)) {
        throw new HttpError(409, '当前状态不能撤回。');
      }
      topic.status = 'withdrawn';
      topic.closedAt = iso();
      const session = findSession(draft, topic.sessionId);
      if (session && session.currentTopicId === topic.id) {
        session.currentTopicId = null;
        draft.speaker = { current: null, queue: [] };
      }
      addAudit(draft, '主席台', 'topic.withdraw', `撤回议题《${topic.title}》`);
    });
    sendJson(res, 200, { ok: true });
    scheduleBroadcast();
  }

  async function handleStartVote(req, res, body) {
    requireAdmin(req);
    const durationSec = clampNumber(body.durationSec, 60, 3600, 300);
    let topicId = null;
    await store.update((draft) => {
      const session = getOpenSession(draft);
      if (!session) throw new HttpError(409, '请先开始会议。', 'no_session');
      const topic = findTopic(draft, session.currentTopicId);
      if (!topic) throw new HttpError(409, '当前没有议题。');
      if (topic.status !== 'current') {
        throw new HttpError(409, '只有辩论中的议题可以进入表决。', 'not_current');
      }
      const eligible = attendanceIds(session);
      if (!eligible.length) {
        throw new HttpError(409, '尚无出席议员，不能开始表决。', 'no_attendance');
      }
      if (Number(topic.quorum) > eligible.length) {
        throw new HttpError(
          400,
          `法定人数（${topic.quorum}）不能超过出席议员人数（${eligible.length}）。`,
        );
      }
      topic.eligibleIds = [...new Set(eligible)];
      topic.status = 'voting';
      topic.voteStartedAt = iso();
      topic.voteEndsAt = new Date(Date.now() + durationSec * 1000).toISOString();
      topic.voteEndedAt = null;
      topic.result = null;
      topic.majority = topic.majority || 'simple';
      draft.speaker = { current: null, queue: [] };
      addAudit(draft, '主席台', 'vote.start', `《${topic.title}》开始表决`);
      topicId = topic.id;
    });
    sendJson(res, 200, { ok: true, topicId });
    scheduleBroadcast();
  }

  async function handleEndVote(req, res) {
    requireAdmin(req);
    let result = null;
    await store.update((draft) => {
      const session = getOpenSession(draft);
      const topic = session ? findTopic(draft, session.currentTopicId) : null;
      if (!topic || topic.status !== 'voting') {
        throw new HttpError(409, '当前没有正在进行的表决。', 'not_voting');
      }
      result = finishVoteInState(draft, topic, 'admin');
      addAnnouncement(draft, `《${topic.title}》的表决结果已广播。`, '主席台', 'result');
    });
    sendJson(res, 200, { ok: true, result });
    scheduleBroadcast();
  }

  async function handleExtendVote(req, res, body) {
    requireAdmin(req);
    const seconds = clampNumber(body.seconds, 30, 600, 60);
    await store.update((draft) => {
      const session = getOpenSession(draft);
      const topic = session ? findTopic(draft, session.currentTopicId) : null;
      if (!topic || topic.status !== 'voting') {
        throw new HttpError(409, '当前没有正在进行的表决。');
      }
      const base = Math.max(Date.now(), Date.parse(topic.voteEndsAt) || Date.now());
      topic.voteEndsAt = new Date(base + seconds * 1000).toISOString();
      addAudit(draft, '主席台', 'vote.extend', `《${topic.title}》延长表决 ${seconds} 秒`);
    });
    sendJson(res, 200, { ok: true });
    scheduleBroadcast();
  }

  async function handleNextSpeaker(req, res) {
    requireAdmin(req);
    await store.update((draft) => {
      const session = getOpenSession(draft);
      if (!session) throw new HttpError(409, '会议尚未开始。');
      if (draft.speaker.queue.length) {
        const next = draft.speaker.queue.shift();
        draft.speaker.current = {
          memberId: next.memberId,
          roleName: next.roleName,
          since: iso(),
        };
      } else {
        draft.speaker.current = null;
      }
    });
    sendJson(res, 200, { ok: true });
    scheduleBroadcast();
  }

  async function handleClearSpeakers(req, res) {
    requireAdmin(req);
    await store.update((draft) => {
      draft.speaker = { current: null, queue: [] };
    });
    sendJson(res, 200, { ok: true });
    scheduleBroadcast();
  }

  async function handleAnnouncement(req, res, body) {
    requireAdmin(req);
    const text = parseBodyText(body, 'text', 500, '通知内容');
    await store.update((draft) => {
      addAnnouncement(draft, text);
      addAudit(draft, '主席台', 'announcement', text);
    });
    sendJson(res, 200, { ok: true });
    scheduleBroadcast();
  }

  async function handleKickMember(req, res, memberId) {
    requireAdmin(req);
    await store.update((draft) => {
      const member = findMember(draft, memberId);
      if (!member) throw new HttpError(404, '议员不存在。');
      if (member.bannedAt) throw new HttpError(409, '该议员已被移出房间。');
      member.bannedAt = iso();
      member.tokenVersion = Number(member.tokenVersion || 1) + 1;
      if (draft.speaker.current && draft.speaker.current.memberId === member.id) {
        draft.speaker.current = null;
      }
      draft.speaker.queue = draft.speaker.queue.filter(
        (entry) => entry.memberId !== member.id,
      );
      addAudit(draft, '主席台', 'member.kick', `将 ${member.roleName} 移出房间`);
    });
    sendJson(res, 200, { ok: true });
    scheduleBroadcast();
  }

  async function handleUnbanMember(req, res, memberId) {
    requireAdmin(req);
    await store.update((draft) => {
      const member = findMember(draft, memberId);
      if (!member) throw new HttpError(404, '议员不存在。');
      if (!member.bannedAt) throw new HttpError(409, '该议员未被移出房间。');
      member.bannedAt = null;
      member.tokenVersion = Number(member.tokenVersion || 1) + 1;
      addAudit(draft, '主席台', 'member.unban', `恢复 ${member.roleName} 的加入权限`);
    });
    sendJson(res, 200, { ok: true });
    scheduleBroadcast();
  }

  async function handleSettings(req, res, body) {
    requireAdmin(req);
    const current = state();
    const wantsAdminPassword = typeof body.adminPassword === 'string' && body.adminPassword.length > 0;
    const wantsRoomPassword = typeof body.roomPassword === 'string' && body.roomPassword.length > 0;
    let validatedAdminHash = null;
    let validatedRoomHash = null;
    if (wantsAdminPassword) {
      const check = validatePassword(body.adminPassword, 'admin');
      if (!check.ok) throw new HttpError(400, check.error);
      if (!body.currentPassword || !(await verifySecret(body.currentPassword, current.admin.passwordHash))) {
        throw new HttpError(403, '当前管理密码不正确。', 'bad_password');
      }
      validatedAdminHash = await hashSecret(body.adminPassword);
    }
    if (wantsRoomPassword) {
      const check = validatePassword(body.roomPassword, 'room');
      if (!check.ok) throw new HttpError(400, check.error);
      validatedRoomHash = await hashSecret(body.roomPassword);
    }
    let newAdminToken = null;
    await store.update((draft) => {
      if (body.roomName !== undefined) {
        const name = cleanText(body.roomName, 40);
        if (Array.from(name).length < 2) throw new HttpError(400, '房间名称至少需要 2 个字符。');
        draft.room.name = name;
        draft.room.updatedAt = iso();
      }
      if (body.joinOpen !== undefined) {
        draft.room.joinOpen = Boolean(body.joinOpen);
        draft.room.updatedAt = iso();
      }
      if (validatedRoomHash) {
        draft.room.passwordHash = validatedRoomHash;
        draft.room.updatedAt = iso();
      }
      if (validatedAdminHash) {
        draft.admin.passwordHash = validatedAdminHash;
        draft.admin.updatedAt = iso();
        draft.admin.tokenVersion = Number(draft.admin.tokenVersion || 1) + 1;
        newAdminToken = issueAdminToken(draft.authSecret, draft.admin);
      }
      addAudit(draft, '主席台', 'settings.update', '更新房间设置');
    });
    if (newAdminToken) setAdminCookie(req, res, newAdminToken);
    sendJson(res, 200, { ok: true, adminPasswordChanged: Boolean(validatedAdminHash) });
    scheduleBroadcast();
  }

  function exportJson() {
    const current = structuredClone(state());
    delete current.authSecret;
    delete current.admin.passwordHash;
    delete current.room.passwordHash;
    return current;
  }

  function exportCsv() {
    const current = state();
    const rows = [
      [
        '会议届次',
        '会议名称',
        '议题编号',
        '议题',
        '提案人',
        '表决规则',
        '状态',
        '赞成',
        '反对',
        '弃权',
        '出席人数',
        '投票人数',
        '投票率',
        '法定人数',
        '结果',
        '开始时间',
        '结束时间',
      ],
    ];
    for (const topic of current.topics) {
      const session = findSession(current, topic.sessionId);
      const result = topic.result || {};
      rows.push([
        session ? session.number : '',
        session ? session.title : '',
        topic.serial,
        topic.title,
        topic.proposerName,
        MAJORITIES[topic.majority]?.label || topic.majority,
        topicStatusLabel(topic.status),
        result.for ?? '',
        result.against ?? '',
        result.abstain ?? '',
        result.eligible ?? '',
        result.cast ?? '',
        result.turnout !== undefined ? `${Math.round(result.turnout * 100)}%` : '',
        result.quorum ?? topic.quorum ?? '',
        result.outcome ? TOPIC_STATUS[result.outcome] || result.outcome : '',
        topic.voteStartedAt || '',
        topic.voteEndedAt || '',
      ]);
    }
    const escape = (value) => {
      const text = String(value ?? '');
      return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    return `\uFEFF${rows.map((row) => row.map(escape).join(',')).join('\r\n')}\r\n`;
  }

  function exportMembersCsv() {
    const current = state();
    const rows = [['角色名', '加入时间', '最近加入', '加入次数', '出席会议数', '投票数', '状态']];
    for (const member of current.members) {
      rows.push([
        member.roleName,
        member.joinedAt,
        member.lastJoinedAt,
        member.joinCount,
        member.stats?.sessions || 0,
        member.stats?.votes || 0,
        member.bannedAt ? '已移出' : '正常',
      ]);
    }
    const escape = (value) => {
      const text = String(value ?? '');
      return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    return `\uFEFF${rows.map((row) => row.map(escape).join(',')).join('\r\n')}\r\n`;
  }

  async function serveStatic(req, res, pathname) {
    let relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    let decoded;
    try {
      decoded = decodeURIComponent(relative);
    } catch {
      throw new HttpError(400, '无效的路径。');
    }
    if (decoded.includes('\0')) throw new HttpError(400, '无效的路径。');
    const target = path.resolve(publicDir, decoded);
    if (target !== publicDir && !target.startsWith(`${publicDir}${path.sep}`)) {
      throw new HttpError(403, '禁止访问。');
    }
    let stat;
    try {
      stat = await fs.stat(target);
    } catch {
      throw new HttpError(404, '页面不存在。');
    }
    if (!stat.isFile()) throw new HttpError(404, '页面不存在。');
    const ext = path.extname(target).toLowerCase();
    const body = await fs.readFile(target);
    const isIndex = path.basename(target) === 'index.html';
    res.writeHead(200, {
      ...baseHeaders(),
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': body.length,
      'Cache-Control': isIndex ? 'no-store' : 'public, max-age=300',
    });
    if (req.method === 'HEAD') {
      res.end();
    } else {
      res.end(body);
    }
  }

  async function handleRequest(req, res) {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      throw new HttpError(400, '无效的路径。');
    }
    const method = req.method || 'GET';

    if (pathname === '/api/events' && method === 'GET') {
      return handleSse(req, res, url);
    }
    if (pathname === '/api/health' && method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        configured: Boolean(state().room.passwordHash),
        uptime: Math.floor((Date.now() - startedAt) / 1000),
        version: APP_VERSION,
        devMode: process.env.DEV_MODE === '1',
      });
    }
    if (pathname === '/api/bootstrap' && method === 'GET') {
      return sendJson(res, 200, buildBootstrap(req));
    }

    if (method !== 'GET' && method !== 'HEAD') {
      requireCsrf(req);
    }

    if (method === 'POST' && pathname === '/api/admin/setup') {
      return handleSetup(req, res, await readJson(req));
    }
    if (method === 'POST' && pathname === '/api/admin/login') {
      return handleAdminLogin(req, res, await readJson(req));
    }
    if (method === 'POST' && pathname === '/api/admin/logout') {
      return handleAdminLogout(req, res);
    }
    if (method === 'POST' && pathname === '/api/member/join') {
      return handleMemberJoin(req, res, await readJson(req));
    }
    if (method === 'POST' && pathname === '/api/member/logout') {
      return handleMemberLogout(req, res);
    }
    if (method === 'GET' && pathname === '/api/member/state') {
      const member = requireMember(req);
      return sendJson(res, 200, buildPublicState(member));
    }
    if (method === 'POST' && pathname === '/api/member/vote') {
      return handleMemberVote(req, res, await readJson(req));
    }
    if (method === 'POST' && pathname === '/api/member/speak') {
      return handleMemberSpeak(req, res);
    }
    if (method === 'DELETE' && pathname === '/api/member/speak') {
      return handleMemberUnspeak(req, res);
    }
    if (method === 'GET' && pathname === '/api/admin/state') {
      requireAdmin(req);
      return sendJson(res, 200, buildAdminState());
    }
    if (method === 'POST' && pathname === '/api/admin/session/start') {
      return handleStartSession(req, res, await readJson(req));
    }
    if (method === 'POST' && pathname === '/api/admin/session/end') {
      return handleEndSession(req, res);
    }
    if (method === 'POST' && pathname === '/api/admin/topics') {
      return handleCreateTopic(req, res, await readJson(req));
    }
    if (method === 'POST' && pathname === '/api/admin/vote/start') {
      return handleStartVote(req, res, await readJson(req));
    }
    if (method === 'POST' && pathname === '/api/admin/vote/end') {
      return handleEndVote(req, res);
    }
    if (method === 'POST' && pathname === '/api/admin/vote/extend') {
      return handleExtendVote(req, res, await readJson(req));
    }
    if (method === 'POST' && pathname === '/api/admin/speakers/next') {
      return handleNextSpeaker(req, res);
    }
    if (method === 'POST' && pathname === '/api/admin/speakers/clear') {
      return handleClearSpeakers(req, res);
    }
    if (method === 'POST' && pathname === '/api/admin/announcements') {
      return handleAnnouncement(req, res, await readJson(req));
    }
    if (method === 'PATCH' && pathname === '/api/admin/settings') {
      return handleSettings(req, res, await readJson(req));
    }
    if (method === 'GET' && pathname === '/api/admin/export.json') {
      requireAdmin(req);
      const body = Buffer.from(JSON.stringify(exportJson(), null, 2));
      res.writeHead(200, {
        ...baseHeaders(),
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="parliament-export-${new Date()
          .toISOString()
          .slice(0, 10)}.json"`,
        'Content-Length': body.length,
        'Cache-Control': 'no-store',
      });
      return res.end(body);
    }
    if (method === 'GET' && pathname === '/api/admin/export.csv') {
      requireAdmin(req);
      const body = Buffer.from(exportCsv(), 'utf8');
      res.writeHead(200, {
        ...baseHeaders(),
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="parliament-results-${new Date()
          .toISOString()
          .slice(0, 10)}.csv"`,
        'Content-Length': body.length,
        'Cache-Control': 'no-store',
      });
      return res.end(body);
    }
    if (method === 'GET' && pathname === '/api/admin/export-members.csv') {
      requireAdmin(req);
      const body = Buffer.from(exportMembersCsv(), 'utf8');
      res.writeHead(200, {
        ...baseHeaders(),
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="parliament-members-${new Date()
          .toISOString()
          .slice(0, 10)}.csv"`,
        'Content-Length': body.length,
        'Cache-Control': 'no-store',
      });
      return res.end(body);
    }

    const topicMatch = pathname.match(/^\/api\/admin\/topics\/([A-Za-z0-9_-]+)(?:\/(current|withdraw))?$/);
    if (topicMatch) {
      const topicId = topicMatch[1];
      const action = topicMatch[2];
      if (action === 'current' && method === 'POST') {
        return handleSetCurrentTopic(req, res, topicId);
      }
      if (action === 'withdraw' && method === 'POST') {
        return handleWithdrawTopic(req, res, topicId);
      }
      if (!action && method === 'PATCH') {
        return handleUpdateTopic(req, res, topicId, await readJson(req));
      }
      if (!action && method === 'DELETE') {
        return handleDeleteTopic(req, res, topicId);
      }
    }
    const memberMatch = pathname.match(/^\/api\/admin\/members\/([A-Za-z0-9_-]+)\/(kick|unban)$/);
    if (memberMatch && method === 'POST') {
      if (memberMatch[2] === 'kick') return handleKickMember(req, res, memberMatch[1]);
      return handleUnbanMember(req, res, memberMatch[1]);
    }

    if (pathname.startsWith('/api/')) {
      throw new HttpError(404, '接口不存在。');
    }
    if (method !== 'GET' && method !== 'HEAD') {
      throw new HttpError(405, '不支持的请求方法。');
    }
    return serveStatic(req, res, pathname);
  }

  function handleSse(req, res, url) {
    const view = url.searchParams.get('view') === 'admin' ? 'admin' : 'member';
    let member = null;
    let admin = null;
    if (view === 'admin') {
      admin = getAdmin(req);
      if (!admin) throw new HttpError(401, '请先进入主席台。');
    } else {
      const result = getMember(req);
      if (!result) throw new HttpError(401, '请先加入房间。');
      if (result.banned) throw new HttpError(403, '你已被移出房间。', 'banned');
      member = result.member;
    }
    res.writeHead(200, {
      ...baseHeaders(),
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 2500\n\n');
    const client = {
      id: uid('sse'),
      res,
      role: view,
      memberId: member ? member.id : null,
      memberVersion: member ? member.tokenVersion : null,
      adminVersion: view === 'admin' ? state().admin.tokenVersion : null,
      closed: false,
    };
    sseClients.set(client.id, client);
    sendClientState(client);
    broadcastScheduled = false;
    scheduleBroadcast();
    req.on('close', () => {
      client.closed = true;
      removeClient(client);
    });
    res.on('error', () => {
      client.closed = true;
      removeClient(client);
    });
  }

  httpServer = http.createServer((req, res) => {
    const requestStarted = Date.now();
    if (process.env.LOG_REQUESTS === '1') {
      res.on('finish', () => {
        const pathOnly = String(req.url || '').split('?')[0];
        logger.info(
          `[http] ${req.method} ${pathOnly} ${res.statusCode} ${Date.now() - requestStarted}ms`,
        );
      });
    }
    Promise.resolve()
      .then(() => handleRequest(req, res))
      .catch((error) => {
        if (res.headersSent) {
          try {
            res.end();
          } catch {
            // ignore
          }
          if (!(error instanceof HttpError)) logger.error('[server]', error);
          return;
        }
        sendError(res, error);
      });
  });
  httpServer.headersTimeout = 20_000;
  httpServer.requestTimeout = 30_000;
  httpServer.keepAliveTimeout = 65_000;

  heartbeatTimer = setInterval(() => {
    for (const client of sseClients.values()) {
      if (client.closed) continue;
      try {
        client.res.write(': heartbeat\n\n');
      } catch {
        client.closed = true;
        removeClient(client);
      }
    }
  }, 20_000);
  heartbeatTimer.unref?.();

  voteTimer = setInterval(() => {
    closeExpiredVote().catch((error) => logger.error('[vote]', error));
  }, 1000);
  voteTimer.unref?.();

  rateTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of rateBuckets) {
      if (now >= bucket.resetAt) rateBuckets.delete(key);
    }
  }, 60_000);
  rateTimer.unref?.();

  function listen(port = 0, host = '127.0.0.1') {
    return new Promise((resolve, reject) => {
      httpServer.once('error', reject);
      httpServer.listen(port, host, () => {
        httpServer.removeListener('error', reject);
        resolve(httpServer.address());
      });
    });
  }

  async function close() {
    if (closing) return;
    closing = true;
    clearInterval(heartbeatTimer);
    clearInterval(voteTimer);
    clearInterval(rateTimer);
    for (const client of sseClients.values()) {
      try {
        client.res.end();
      } catch {
        // ignore
      }
    }
    sseClients.clear();
    if (httpServer.listening) {
      await new Promise((resolve) => httpServer.close(resolve));
    }
  }

  return {
    server: httpServer,
    store,
    listen,
    close,
    setupCode,
    dataDir,
    buildAdminState,
    buildPublicState,
    get setupCodeRequired() {
      return explicitSetupCode;
    },
  };
}

module.exports = {
  createServer,
  HttpError,
  APP_VERSION,
};
