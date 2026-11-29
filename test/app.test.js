'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const { createServer } = require('../src/app');

const SETUP_CODE = '246810';
const ADMIN_PASSWORD = 'admin-pass-123';
const ROOM_PASSWORD = 'room-pass-123';

const silentLogger = {
  info() {},
  warn() {},
  error() {},
};

async function startApp(dataDir) {
  const dir = dataDir || (await fs.mkdtemp(path.join(os.tmpdir(), 'parliament-test-')));
  const app = await createServer({
    dataDir: dir,
    setupCode: SETUP_CODE,
    logger: silentLogger,
  });
  const address = await app.listen(0, '127.0.0.1');
  return {
    app,
    dir,
    base: `http://127.0.0.1:${address.port}`,
  };
}

function cookieFrom(response) {
  const values =
    typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : [response.headers.get('set-cookie')].filter(Boolean);
  return values
    .map((value) => String(value).split(';')[0])
    .filter(Boolean)
    .join('; ');
}

async function api(base, endpoint, { method = 'GET', body, cookie } = {}) {
  const headers = {
    'X-Requested-With': 'ParliamentClient',
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const response = await fetch(`${base}${endpoint}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  return { response, data, cookie: cookieFrom(response) };
}

async function setupAdmin(base) {
  const result = await api(base, '/api/admin/setup', {
    method: 'POST',
    body: {
      setupCode: SETUP_CODE,
      adminPassword: ADMIN_PASSWORD,
      roomPassword: ROOM_PASSWORD,
      roomName: '测试议会厅',
    },
  });
  assert.equal(result.response.status, 200, JSON.stringify(result.data));
  assert.ok(result.cookie.includes('pc_admin='));
  return result.cookie;
}

async function joinMember(base, roleName = '林议员') {
  const result = await api(base, '/api/member/join', {
    method: 'POST',
    body: { roleName, password: ROOM_PASSWORD },
  });
  assert.equal(result.response.status, 200, JSON.stringify(result.data));
  assert.ok(result.cookie.includes('pc_member='));
  return { cookie: result.cookie, data: result.data };
}

async function startSession(base, adminCookie) {
  const result = await api(base, '/api/admin/session/start', {
    method: 'POST',
    cookie: adminCookie,
    body: { title: '第一届测试会议' },
  });
  assert.equal(result.response.status, 200, JSON.stringify(result.data));
  return result.data.sessionId;
}

async function createTopic(base, adminCookie, options = {}) {
  const result = await api(base, '/api/admin/topics', {
    method: 'POST',
    cookie: adminCookie,
    body: {
      title: '关于测试议会程序的动议',
      summary: '用于验证议题分配、表决与结果广播。',
      majority: 'simple',
      quorum: 1,
      ...options,
    },
  });
  assert.equal(result.response.status, 200, JSON.stringify(result.data));
  return result.data.topicId;
}

test('完整的议会流程：设置、加入、议题、表决、结果广播', async (t) => {
  const { app, base } = await startApp();
  t.after(() => app.close());

  const bootstrap = await api(base, '/api/bootstrap');
  assert.equal(bootstrap.response.status, 200);
  assert.equal(bootstrap.data.configured, false);

  const adminCookie = await setupAdmin(base);
  const adminState = await api(base, '/api/admin/state', { cookie: adminCookie });
  assert.equal(adminState.response.status, 200, JSON.stringify(adminState.data));
  assert.equal(adminState.data.room.name, '测试议会厅');
  assert.equal(adminState.data.members.length, 0);

  await startSession(base, adminCookie);
  const member = await joinMember(base);
  assert.equal(member.data.created, true);

  const afterJoin = await api(base, '/api/admin/state', { cookie: adminCookie });
  assert.equal(afterJoin.data.members.length, 1);
  assert.equal(afterJoin.data.members[0].roleName, '林议员');
  assert.equal(afterJoin.data.members[0].presentInSession, true);
  assert.equal(afterJoin.data.stats.sessionAttendance, 1);

  const topicId = await createTopic(base, adminCookie);
  const memberState = await api(base, '/api/member/state', { cookie: member.cookie });
  assert.equal(memberState.data.topic.id, topicId);
  assert.equal(memberState.data.topic.status, 'current');
  assert.equal(memberState.data.conference.youAttended, true);

  const startVote = await api(base, '/api/admin/vote/start', {
    method: 'POST',
    cookie: adminCookie,
    body: { durationSec: 300 },
  });
  assert.equal(startVote.response.status, 200, JSON.stringify(startVote.data));

  const vote = await api(base, '/api/member/vote', {
    method: 'POST',
    cookie: member.cookie,
    body: { choice: 'for' },
  });
  assert.equal(vote.response.status, 200, JSON.stringify(vote.data));
  assert.equal(vote.data.topic, undefined);

  const votingState = await api(base, '/api/member/state', { cookie: member.cookie });
  assert.equal(votingState.data.topic.myVote, 'for');
  assert.equal(votingState.data.topic.cast, 1);
  assert.equal(votingState.data.topic.tally, undefined);

  const adminVoting = await api(base, '/api/admin/state', { cookie: adminCookie });
  assert.equal(adminVoting.data.topic.tally.for, 1);
  assert.equal(adminVoting.data.members[0].vote.voted, true);

  const endVote = await api(base, '/api/admin/vote/end', {
    method: 'POST',
    cookie: adminCookie,
  });
  assert.equal(endVote.response.status, 200, JSON.stringify(endVote.data));
  assert.equal(endVote.data.result.outcome, 'passed');
  assert.equal(endVote.data.result.for, 1);
  assert.equal(endVote.data.result.against, 0);

  const finalMemberState = await api(base, '/api/member/state', { cookie: member.cookie });
  assert.equal(finalMemberState.data.topic.status, 'passed');
  assert.equal(finalMemberState.data.topic.result.outcome, 'passed');
  assert.equal(finalMemberState.data.lastResult.topicId, topicId);
  assert.equal(finalMemberState.data.myHistory.length, 1);
  assert.equal(finalMemberState.data.myHistory[0].choice, 'for');

  const closed = await api(base, '/api/admin/session/end', {
    method: 'POST',
    cookie: adminCookie,
  });
  assert.equal(closed.response.status, 200, JSON.stringify(closed.data));

  const historyState = await api(base, '/api/admin/state', { cookie: adminCookie });
  assert.equal(historyState.data.conference, null);
  assert.equal(historyState.data.history.length, 1);
  assert.equal(historyState.data.history[0].topics[0].result.outcome, 'passed');
});

test('口令校验、踢出与解除、数据持久化', async (t) => {
  const first = await startApp();
  const adminCookie = await setupAdmin(first.base);
  await startSession(first.base, adminCookie);
  const member = await joinMember(first.base, '周议员');

  const badJoin = await api(first.base, '/api/member/join', {
    method: 'POST',
    body: { roleName: '闯入者', password: 'wrong-password' },
  });
  assert.equal(badJoin.response.status, 401);

  const kick = await api(first.base, '/api/admin/members/' + member.data.member.id + '/kick', {
    method: 'POST',
    cookie: adminCookie,
  });
  assert.equal(kick.response.status, 200, JSON.stringify(kick.data));

  const kickedState = await api(first.base, '/api/member/state', { cookie: member.cookie });
  assert.equal(kickedState.response.status, 403);

  const blockedJoin = await api(first.base, '/api/member/join', {
    method: 'POST',
    body: { roleName: '周议员', password: ROOM_PASSWORD },
  });
  assert.equal(blockedJoin.response.status, 403);

  const unban = await api(first.base, '/api/admin/members/' + member.data.member.id + '/unban', {
    method: 'POST',
    cookie: adminCookie,
  });
  assert.equal(unban.response.status, 200, JSON.stringify(unban.data));

  const rejoined = await joinMember(first.base, '周议员');
  assert.equal(rejoined.data.created, false);

  await first.app.close();
  const second = await startApp(first.dir);
  t.after(() => second.app.close());

  const login = await api(second.base, '/api/admin/login', {
    method: 'POST',
    body: { password: ADMIN_PASSWORD },
  });
  assert.equal(login.response.status, 200, JSON.stringify(login.data));
  const persisted = await api(second.base, '/api/admin/state', { cookie: login.cookie });
  assert.equal(persisted.data.members.length, 1);
  assert.equal(persisted.data.members[0].roleName, '周议员');
  assert.equal(persisted.data.history.length, 0);
  assert.equal(persisted.data.conference.title, '第一届测试会议');
});

test('法定人数不足时表决无效，计时器自动截止', async (t) => {
  const { app, base } = await startApp();
  t.after(() => app.close());
  const adminCookie = await setupAdmin(base);
  await startSession(base, adminCookie);
  await joinMember(base, '顾议员');
  const topicId = await createTopic(base, adminCookie, { quorum: 1 });

  const start = await api(base, '/api/admin/vote/start', {
    method: 'POST',
    cookie: adminCookie,
    body: { durationSec: 120 },
  });
  assert.equal(start.response.status, 200, JSON.stringify(start.data));

  await app.store.update((draft) => {
    const topic = draft.topics.find((item) => item.id === topicId);
    topic.voteEndsAt = new Date(Date.now() - 500).toISOString();
  });

  await new Promise((resolve) => setTimeout(resolve, 1600));

  const state = await api(base, '/api/admin/state', { cookie: adminCookie });
  assert.equal(state.data.topic.status, 'invalid');
  assert.equal(state.data.topic.result.quorumMet, false);
  assert.equal(state.data.topic.result.endedBy, 'timer');
  assert.equal(state.data.lastResult.outcome, 'invalid');
});

test('修改管理密码会轮换会话并保留新登录态', async (t) => {
  const { app, base } = await startApp();
  t.after(() => app.close());
  const oldCookie = await setupAdmin(base);

  const changed = await api(base, '/api/admin/settings', {
    method: 'PATCH',
    cookie: oldCookie,
    body: {
      currentPassword: ADMIN_PASSWORD,
      adminPassword: 'new-admin-pass-456',
    },
  });
  assert.equal(changed.response.status, 200, JSON.stringify(changed.data));
  assert.ok(changed.cookie.includes('pc_admin='));
  assert.notEqual(changed.cookie, oldCookie);

  const oldSession = await api(base, '/api/admin/state', { cookie: oldCookie });
  assert.equal(oldSession.response.status, 401);

  const newSession = await api(base, '/api/admin/state', { cookie: changed.cookie });
  assert.equal(newSession.response.status, 200);

  const oldLogin = await api(base, '/api/admin/login', {
    method: 'POST',
    body: { password: ADMIN_PASSWORD },
  });
  assert.equal(oldLogin.response.status, 401);

  const newLogin = await api(base, '/api/admin/login', {
    method: 'POST',
    body: { password: 'new-admin-pass-456' },
  });
  assert.equal(newLogin.response.status, 200, JSON.stringify(newLogin.data));
});

test('未登录请求会被拒绝，初始化代码错误无法设置', async (t) => {
  const { app, base } = await startApp();
  t.after(() => app.close());

  const unauth = await api(base, '/api/admin/state');
  assert.equal(unauth.response.status, 401);

  const wrongCode = await api(base, '/api/admin/setup', {
    method: 'POST',
    body: {
      setupCode: '000000',
      adminPassword: ADMIN_PASSWORD,
      roomPassword: ROOM_PASSWORD,
      roomName: '测试议会厅',
    },
  });
  assert.equal(wrongCode.response.status, 403);

  const noCsrf = await fetch(`${base}/api/admin/setup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(noCsrf.status, 403);
});
