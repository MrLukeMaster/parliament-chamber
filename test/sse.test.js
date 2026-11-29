'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const { createServer } = require('../src/app');

const SETUP_CODE = '135790';
const ADMIN_PASSWORD = 'admin-pass-123';
const ROOM_PASSWORD = 'room-pass-123';
const silentLogger = { info() {}, warn() {}, error() {} };

async function startApp(options = {}) {
  const dir = options.dataDir || (await fs.mkdtemp(path.join(os.tmpdir(), 'parliament-sse-')));
  const app = await createServer({
    dataDir: dir,
    setupCode: SETUP_CODE,
    logger: silentLogger,
    ...options,
  });
  const address = await app.listen(0, '127.0.0.1');
  return { app, dir, base: `http://127.0.0.1:${address.port}` };
}

function cookieFrom(response) {
  const values =
    typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : [response.headers.get('set-cookie')].filter(Boolean);
  return values.map((value) => String(value).split(';')[0]).join('; ');
}

async function api(base, endpoint, { method = 'GET', body, cookie, headers = {} } = {}) {
  const requestHeaders = { 'X-Requested-With': 'ParliamentClient', ...headers };
  if (body !== undefined) requestHeaders['Content-Type'] = 'application/json';
  if (cookie) requestHeaders.Cookie = cookie;
  const response = await fetch(`${base}${endpoint}`, {
    method,
    headers: requestHeaders,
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

async function setupAndJoin(base) {
  const setup = await api(base, '/api/admin/setup', {
    method: 'POST',
    body: {
      setupCode: SETUP_CODE,
      adminPassword: ADMIN_PASSWORD,
      roomPassword: ROOM_PASSWORD,
      roomName: '流式测试议会厅',
    },
  });
  assert.equal(setup.response.status, 200, JSON.stringify(setup.data));
  const adminCookie = setup.cookie;
  const session = await api(base, '/api/admin/session/start', {
    method: 'POST',
    cookie: adminCookie,
    body: { title: '实时会议' },
  });
  assert.equal(session.response.status, 200, JSON.stringify(session.data));
  const member = await api(base, '/api/member/join', {
    method: 'POST',
    body: { roleName: '实时议员', password: ROOM_PASSWORD },
  });
  assert.equal(member.response.status, 200, JSON.stringify(member.data));
  const topic = await api(base, '/api/admin/topics', {
    method: 'POST',
    cookie: adminCookie,
    body: {
      title: '实时表决测试议题',
      summary: '验证 SSE 广播。',
      majority: 'simple',
      quorum: 1,
    },
  });
  assert.equal(topic.response.status, 200, JSON.stringify(topic.data));
  return { adminCookie, memberCookie: member.cookie, topicId: topic.data.topicId };
}

function openSse(base, cookie, view = 'member') {
  const controller = new AbortController();
  let buffer = '';
  let closed = false;
  const decoder = new TextDecoder();
  const readerPromise = fetch(`${base}/api/events?view=${view}`, {
    headers: { Cookie: cookie, Accept: 'text/event-stream' },
    signal: controller.signal,
  }).then((response) => {
    assert.equal(response.status, 200);
    return response.body.getReader();
  });

  async function next(timeoutMs = 3500) {
    const deadline = Date.now() + timeoutMs;
    let reader = await readerPromise;
    while (Date.now() < deadline) {
      const index = buffer.indexOf('\n\n');
      if (index >= 0) {
        const raw = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        if (!raw || raw.startsWith(':')) continue;
        let event = 'message';
        const dataLines = [];
        for (const line of raw.split('\n')) {
          if (line.startsWith('event:')) event = line.slice(6).trim();
          if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
        }
        if (!dataLines.length) continue;
        return { event, data: JSON.parse(dataLines.join('\n')) };
      }
      const result = await Promise.race([
        reader.read(),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('SSE timeout')), Math.max(1, deadline - Date.now())),
        ),
      ]);
      if (result.done) throw new Error('SSE stream ended');
      buffer += decoder.decode(result.value, { stream: true });
    }
    throw new Error('SSE timeout');
  }

  async function waitForState(predicate) {
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      const message = await next(Math.max(1, deadline - Date.now()));
      if (message.event === 'state' && predicate(message.data)) return message.data;
    }
    throw new Error('Expected state was not broadcast');
  }

  return {
    next,
    waitForState,
    close() {
      if (closed) return;
      closed = true;
      controller.abort();
    },
  };
}

test('SSE 实时广播：议题、投票与结果', async (t) => {
  const { app, base } = await startApp();
  t.after(() => app.close());
  const { adminCookie, memberCookie } = await setupAndJoin(base);
  const stream = openSse(base, memberCookie);
  t.after(() => stream.close());

  const initial = await stream.next();
  assert.equal(initial.event, 'state');
  assert.equal(initial.data.topic.status, 'current');

  const start = await api(base, '/api/admin/vote/start', {
    method: 'POST',
    cookie: adminCookie,
    body: { durationSec: 120 },
  });
  assert.equal(start.response.status, 200, JSON.stringify(start.data));
  const voting = await stream.waitForState((state) => state.topic?.status === 'voting');
  assert.equal(voting.topic.youEligible, true);

  const vote = await api(base, '/api/member/vote', {
    method: 'POST',
    cookie: memberCookie,
    body: { choice: 'against' },
  });
  assert.equal(vote.response.status, 200, JSON.stringify(vote.data));
  const voted = await stream.waitForState((state) => state.topic?.myVote === 'against');
  assert.equal(voted.topic.cast, 1);

  const end = await api(base, '/api/admin/vote/end', {
    method: 'POST',
    cookie: adminCookie,
  });
  assert.equal(end.response.status, 200, JSON.stringify(end.data));
  const result = await stream.waitForState((state) => state.lastResult?.outcome === 'rejected');
  assert.equal(result.lastResult.against, 1);
  assert.equal(result.topic.status, 'rejected');
});

test('来自代理的远程请求必须提供初始化代码', async (t) => {
  const { app, base } = await startApp({ trustProxy: true });
  t.after(() => app.close());
  const forwarded = { 'X-Forwarded-For': '203.0.113.9', 'X-Forwarded-Proto': 'https' };

  const bootstrap = await api(base, '/api/bootstrap', { headers: forwarded });
  assert.equal(bootstrap.data.configured, false);
  assert.equal(bootstrap.data.setupCodeRequired, true);

  const withoutCode = await api(base, '/api/admin/setup', {
    method: 'POST',
    headers: forwarded,
    body: {
      adminPassword: ADMIN_PASSWORD,
      roomPassword: ROOM_PASSWORD,
      roomName: '远程议会厅',
    },
  });
  assert.equal(withoutCode.response.status, 403);

  const withCode = await api(base, '/api/admin/setup', {
    method: 'POST',
    headers: forwarded,
    body: {
      setupCode: SETUP_CODE,
      adminPassword: ADMIN_PASSWORD,
      roomPassword: ROOM_PASSWORD,
      roomName: '远程议会厅',
    },
  });
  assert.equal(withCode.response.status, 200, JSON.stringify(withCode.data));
  const cookie = withCode.cookie;
  assert.match(cookie, /pc_admin=/);
  const state = await api(base, '/api/admin/state', { cookie, headers: forwarded });
  assert.equal(state.response.status, 200);
});
