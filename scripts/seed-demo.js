#!/usr/bin/env node
'use strict';

/**
 * Create a predictable local demo dataset.
 *
 * Usage:
 *   node scripts/seed-demo.js --force       overwrite existing data
 *   node scripts/seed-demo.js --if-empty    seed only when no data exists
 *
 * Demo room:  本地调试议事厅
 * Admin:      admin12345
 * Room code:  room12345
 * Members:    林知远 / 周明 / 顾清和
 */

const fs = require('node:fs');
const path = require('node:path');

const { JsonStore, defaultState } = require('../src/store');
const {
  iso,
  uid,
  colorFor,
  hashSecret,
  computeTally,
  resultFromTally,
  MAJORITIES,
} = require('../src/domain');

const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
const DATA_FILE = path.join(DATA_DIR, 'parliament.json');
const BACKUP_FILE = `${DATA_FILE}.bak`;
const args = new Set(process.argv.slice(2));
const force = args.has('--force');
const ifEmpty = args.has('--if-empty');
const ADMIN_PASSWORD = 'admin12345';
const ROOM_PASSWORD = 'room12345';

function daysAgo(days) {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

function minutesAgo(minutes) {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

function makeMember(name, joinedAt) {
  return {
    id: uid('mem'),
    roleName: name,
    key: name.toLocaleLowerCase('zh-CN'),
    color: colorFor(name),
    joinedAt,
    lastJoinedAt: minutesAgo(30),
    lastSeenAt: minutesAgo(30),
    joinCount: 1,
    tokenVersion: 1,
    bannedAt: null,
    stats: { sessions: 2, votes: 1 },
  };
}

function makeTopic({
  id,
  serial,
  sessionId,
  title,
  summary,
  proposer,
  majority,
  quorum,
  secret,
  status,
  createdAt,
  becameCurrentAt = null,
  voteStartedAt = null,
  voteEndsAt = null,
  voteEndedAt = null,
  eligibleIds = [],
}) {
  return {
    id,
    serial,
    sessionId,
    title,
    summary,
    proposerMemberId: proposer.id,
    proposerName: proposer.roleName,
    majority,
    quorum,
    secret,
    status,
    createdAt,
    becameCurrentAt,
    voteStartedAt,
    voteEndsAt,
    voteEndedAt,
    eligibleIds,
    result: null,
  };
}

async function main() {
  fs.mkdirSync(DATA_DIR, { recursive: true });

  if (fs.existsSync(DATA_FILE)) {
    if (ifEmpty) {
      console.log('已有议会数据，跳过演示数据初始化。');
      return;
    }
    if (!force) {
      console.error('data/parliament.json 已存在。');
      console.error('如需覆盖，请运行：npm run seed');
      process.exitCode = 1;
      return;
    }
    await fs.promises.rm(DATA_FILE, { force: true });
    await fs.promises.rm(BACKUP_FILE, { force: true });
  }

  const base = defaultState();
  const adminHash = await hashSecret(ADMIN_PASSWORD);
  const roomHash = await hashSecret(ROOM_PASSWORD);

  const lin = makeMember('林知远', daysAgo(3));
  const zhou = makeMember('周明', daysAgo(3));
  const gu = makeMember('顾清和', daysAgo(3));

  const session1Id = uid('ses');
  const session2Id = uid('ses');
  const topic1Id = uid('top');
  const topic2Id = uid('top');
  const topic3Id = uid('top');

  const session1Start = daysAgo(2);
  const session1End = new Date(new Date(session1Start).getTime() + 3_600_000).toISOString();
  const session2Start = minutesAgo(30);

  const topic1 = makeTopic({
    id: topic1Id,
    serial: 1,
    sessionId: session1Id,
    title: '关于设立议事规则修订委员会的动议',
    summary:
      '建议设立一个由三名议员组成的议事规则修订委员会，在下一届会议前提交议事规则修订草案。',
    proposer: lin,
    majority: 'simple',
    quorum: 2,
    secret: false,
    status: 'passed',
    createdAt: new Date(new Date(session1Start).getTime() + 5 * 60_000).toISOString(),
    becameCurrentAt: new Date(new Date(session1Start).getTime() + 5 * 60_000).toISOString(),
    voteStartedAt: new Date(new Date(session1Start).getTime() + 20 * 60_000).toISOString(),
    voteEndsAt: new Date(new Date(session1Start).getTime() + 30 * 60_000).toISOString(),
    voteEndedAt: new Date(new Date(session1Start).getTime() + 30 * 60_000).toISOString(),
    eligibleIds: [lin.id, zhou.id, gu.id],
  });

  const topic1Votes = {
    [lin.id]: { choice: 'for', at: new Date(new Date(session1Start).getTime() + 21 * 60_000).toISOString() },
    [zhou.id]: { choice: 'for', at: new Date(new Date(session1Start).getTime() + 22 * 60_000).toISOString() },
    [gu.id]: { choice: 'against', at: new Date(new Date(session1Start).getTime() + 23 * 60_000).toISOString() },
  };
  const topic1Tally = computeTally(topic1, topic1Votes, topic1.eligibleIds);
  topic1.result = resultFromTally(topic1, topic1Tally, 'admin', topic1.voteEndedAt);

  const topic2 = makeTopic({
    id: topic2Id,
    serial: 2,
    sessionId: session2Id,
    title: '关于会议记录公开范围的决议',
    summary:
      '为兼顾议事透明与议员表达的自由，本决议建议将会议表决结果向全体议员公开，同时保留无记名表决的具体选项记录。',
    proposer: zhou,
    majority: 'simple',
    quorum: 1,
    secret: false,
    status: 'current',
    createdAt: new Date(new Date(session2Start).getTime() + 5 * 60_000).toISOString(),
    becameCurrentAt: new Date(new Date(session2Start).getTime() + 5 * 60_000).toISOString(),
  });

  const topic3 = makeTopic({
    id: topic3Id,
    serial: 3,
    sessionId: session2Id,
    title: '关于建立议事厅数字档案的动议',
    summary:
      '建议将每届会议的议题、表决结果与出席记录统一归档，并在会议结束后向全体议员提供可导出的数字副本。',
    proposer: gu,
    majority: 'two_thirds',
    quorum: 2,
    secret: true,
    status: 'queued',
    createdAt: new Date(new Date(session2Start).getTime() + 10 * 60_000).toISOString(),
  });

  const now = iso();
  const demo = {
    ...base,
    createdAt: daysAgo(3),
    updatedAt: now,
    admin: {
      passwordHash: adminHash,
      tokenVersion: 1,
      updatedAt: now,
    },
    room: {
      name: '本地调试议事厅',
      passwordHash: roomHash,
      joinOpen: true,
      updatedAt: now,
    },
    members: [lin, zhou, gu],
    sessions: [
      {
        id: session1Id,
        number: 1,
        title: '第一届演示会议',
        status: 'closed',
        startedAt: session1Start,
        endedAt: session1End,
        attendance: [
          { memberId: lin.id, roleName: lin.roleName, joinedAt: session1Start },
          { memberId: zhou.id, roleName: zhou.roleName, joinedAt: session1Start },
          { memberId: gu.id, roleName: gu.roleName, joinedAt: session1Start },
        ],
        topicIds: [topic1Id],
        currentTopicId: null,
      },
      {
        id: session2Id,
        number: 2,
        title: '第二届演示会议',
        status: 'open',
        startedAt: session2Start,
        endedAt: null,
        attendance: [
          { memberId: lin.id, roleName: lin.roleName, joinedAt: session2Start },
          { memberId: zhou.id, roleName: zhou.roleName, joinedAt: session2Start },
          { memberId: gu.id, roleName: gu.roleName, joinedAt: session2Start },
        ],
        topicIds: [topic2Id, topic3Id],
        currentTopicId: topic2Id,
      },
    ],
    topics: [topic1, topic2, topic3],
    votes: {
      [topic1Id]: topic1Votes,
    },
    speaker: {
      current: { memberId: zhou.id, roleName: zhou.roleName, since: minutesAgo(3) },
      queue: [{ memberId: gu.id, roleName: gu.roleName, requestedAt: minutesAgo(1) }],
    },
    announcements: [
      {
        id: uid('notice'),
        text: '欢迎进入本地调试演示。主席台可直接发起表决，议员可加入后投票。',
        at: minutesAgo(20),
        by: '主席台',
        kind: 'notice',
        sessionId: session2Id,
      },
    ],
    audit: [
      {
        id: uid('log'),
        at: session1Start,
        actor: '主席台',
        action: 'session.start',
        detail: '开始「第一届演示会议」',
      },
      {
        id: uid('log'),
        at: session1End,
        actor: '主席台',
        action: 'session.end',
        detail: '结束「第一届演示会议」',
      },
      {
        id: uid('log'),
        at: session2Start,
        actor: '主席台',
        action: 'session.start',
        detail: '开始「第二届演示会议」',
      },
      {
        id: uid('log'),
        at: minutesAgo(10),
        actor: '主席台',
        action: 'topic.create',
        detail: '提交议题《关于建立议事厅数字档案的动议》',
      },
    ],
    counters: {
      member: 3,
      session: 2,
      topic: 3,
    },
    lastResult: null,
  };

  const store = new JsonStore({ dataDir: DATA_DIR });
  await store.init();
  await store.update((draft) => {
    Object.assign(draft, demo);
  });

  console.log('');
  console.log('  演示数据已就绪');
  console.log('  ─────────────────────────────────────');
  console.log('  议会名称   本地调试议事厅');
  console.log('  主席台密码 admin12345');
  console.log('  房间口令   room12345');
  console.log('  议员角色   林知远 / 周明 / 顾清和');
  console.log('  当前状态   第二届会议进行中，议题 2 处于辩论阶段');
  console.log('  历史记录   第一届会议已归档');
  console.log('  ─────────────────────────────────────');
  console.log('  提示：这是本地演示口令，请勿用于公网部署。');
  console.log('');
  console.log(`  多数规则示例：${MAJORITIES.two_thirds.label}`);
  console.log('');
}

main().catch((error) => {
  console.error('演示数据初始化失败：', error);
  process.exit(1);
});
