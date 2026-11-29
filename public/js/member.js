import { el, icon } from './util.js';
import {
  avatar,
  brand,
  connectionPill,
  emptyState,
  fmtDate,
  fmtDateTime,
  fmtRelative,
  fmtTime,
  historySessionCard,
  metaChip,
  outcomeLabel,
  pct,
  resultSummary,
  sectionHeading,
  statusPill,
} from './components.js';

const CHOICE_LABELS = { for: '赞成', against: '反对', abstain: '弃权' };
const CHOICE_ICONS = { for: 'check', against: 'x', abstain: 'minus' };

function topbar(ctx) {
  const { state } = ctx;
  const me = state.me;
  return el(
    'header',
    { class: 'topbar member-topbar' },
    el(
      'div',
      { class: 'topbar-left' },
      brand({ compact: true, tone: 'light', role: '议员' }),
    ),
    el(
      'div',
      { class: 'topbar-center' },
      el('span', { class: 'topbar-room', text: state.room.name }),
      statusPill(
        state.conference ? 'open' : 'closed',
        state.conference ? '会议进行中' : '休会中',
      ),
    ),
    el(
      'div',
      { class: 'topbar-right' },
      connectionPill(ctx.connected),
      el(
        'span',
        { class: 'user-chip member-chip' },
        avatar(me, 30),
        el('span', { class: 'user-chip-name', text: me.roleName }),
      ),
      el(
        'button',
        {
          class: 'icon-btn topbar-logout',
          type: 'button',
          attrs: { title: '退出房间', 'aria-label': '退出房间' },
          onclick: () => ctx.actions.logout(),
        },
        icon('logout'),
      ),
    ),
  );
}

function memberTabs(ctx) {
  return el(
    'nav',
    { class: 'tabbar member-tabbar', attrs: { 'aria-label': '议员功能' } },
    el(
      'button',
      {
        class: `tab ${ctx.ui.memberTab === 'chamber' ? 'is-active' : ''}`,
        type: 'button',
        onclick: () => ctx.actions.setMemberTab('chamber'),
      },
      icon('gavel'),
      el('span', { text: '本次会议' }),
    ),
    el(
      'button',
      {
        class: `tab ${ctx.ui.memberTab === 'history' ? 'is-active' : ''}`,
        type: 'button',
        onclick: () => ctx.actions.setMemberTab('history'),
      },
      icon('history'),
      el('span', { text: '会议记录' }),
      ctx.state.myHistory?.length
        ? el('span', { class: 'tab-count', text: String(ctx.state.myHistory.length) })
        : null,
    ),
  );
}

function waitingHero(ctx) {
  const { state } = ctx;
  const hasSession = Boolean(state.conference);
  return el(
    'section',
    { class: 'member-waiting' },
    el(
      'div',
      { class: 'waiting-seal' },
      el('span', { class: 'waiting-ring ring-a' }),
      el('span', { class: 'waiting-ring ring-b' }),
      el('span', { class: 'waiting-glyph', text: '议' }),
    ),
    el('span', { class: 'eyebrow', text: hasSession ? 'THE SESSION IS OPEN' : 'AWAITING THE SESSION' }),
    el('h1', {
      text: hasSession ? '会议进行中，等待议程' : '静候会议开始',
    }),
    el('p', {
      text: hasSession
        ? '主席台正在准备下一项议程。议题提交后，它会实时出现在这里。'
        : '你已进入房间。主席台宣布开始会议后，你将自动签到并看到当前议程。',
    }),
    el(
      'div',
      { class: 'waiting-status' },
      el(
        'div',
        {},
        el('span', { class: 'waiting-status-label', text: '房间' }),
        el('strong', { text: state.room.name }),
      ),
      el(
        'div',
        {},
        el('span', { class: 'waiting-status-label', text: '议员' }),
        el('strong', { text: `${state.onlineCount} 人在线` }),
      ),
      el(
        'div',
        {},
        el('span', { class: 'waiting-status-label', text: '你的身份' }),
        el('strong', { text: state.me.roleName }),
      ),
    ),
    !hasSession
      ? el(
          'div',
          { class: 'waiting-note' },
          icon('bell'),
          el('span', { text: '请保持页面打开。会议开始时，此页面会自动更新。' }),
        )
      : null,
  );
}

function topicHeader(ctx, topic) {
  const { state } = ctx;
  return el(
    'header',
    { class: 'member-topic-head' },
    el(
      'div',
      { class: 'member-topic-topline' },
      el(
        'span',
        { class: 'eyebrow' },
        `第 ${state.conference.number} 届会议 · 议题 #${topic.serial}`,
      ),
      statusPill(topic.status, topic.statusLabel),
    ),
    el('h1', { class: 'member-topic-title', text: topic.title }),
    topic.summary
      ? el('p', { class: 'member-topic-summary', text: topic.summary })
      : el('p', { class: 'member-topic-summary is-empty', text: '本议题没有附加说明。' }),
    el(
      'div',
      { class: 'meta-row member-meta' },
      metaChip('提案人', topic.proposerName, 'user'),
      metaChip('规则', topic.majorityLabel, 'ballot'),
      metaChip('法定人数', topic.quorum > 0 ? `${topic.quorum} 人` : '无门槛', 'shield'),
      metaChip('方式', topic.secret ? '无记名' : '记名', topic.secret ? 'lock' : 'eye'),
    ),
  );
}

function votingPanel(ctx, topic) {
  const myVote = topic.myVote;
  const selection = ctx.ui.voteSelection || myVote || null;
  const eligible = topic.youEligible !== false;
  const canChange = eligible;
  const changed = Boolean(myVote) && selection !== myVote;
  return el(
    'div',
    { class: 'member-vote' },
    el(
      'div',
      { class: 'member-vote-head' },
      el(
        'div',
        {},
        el('span', { class: 'eyebrow', text: 'CAST YOUR VOTE' }),
        el('h2', { text: myVote ? '你已投出这一票' : '请做出你的选择' }),
        el('p', {
          text: myVote
            ? '在表决截止前，你仍可以更改选择；最终结果以截止时的记录为准。'
            : '选择一种立场，然后确认。表决截止前可以更改。',
        }),
      ),
      el(
        'div',
        { class: 'member-vote-clock' },
        icon('clock'),
        el('span', { class: 'vote-countdown', dataset: { countdown: topic.voteEndsAt } }, '—'),
        el('small', { text: '后截止' }),
      ),
    ),
    el(
      'div',
      { class: 'member-turnout' },
      el('span', { text: `${topic.cast} / ${topic.eligible} 名议员已投票` }),
      el(
        'span',
        { class: 'turnout-pill' },
        `${pct(topic.cast / Math.max(1, topic.eligible))}% 投票率`,
      ),
    ),
    el(
      'div',
      { class: 'member-progress' },
      el('span', {
        style: { width: `${pct(topic.cast / Math.max(1, topic.eligible))}%` },
      }),
    ),
    eligible
      ? el(
          'div',
          { class: 'vote-options' },
          ['for', 'against', 'abstain'].map((choice) =>
            el(
              'button',
              {
                class: `vote-option vote-${choice} ${selection === choice ? 'is-selected' : ''} ${
                  myVote === choice ? 'is-current' : ''
                }`,
                type: 'button',
                onclick: () => ctx.actions.selectVote(choice),
                attrs: { 'aria-pressed': selection === choice ? 'true' : 'false' },
              },
              el('span', { class: 'vote-option-icon' }, icon(CHOICE_ICONS[choice])),
              el(
                'span',
                { class: 'vote-option-text' },
                el('strong', { text: CHOICE_LABELS[choice] }),
                el('small', {
                  text:
                    choice === 'for'
                      ? '支持本议题'
                      : choice === 'against'
                        ? '反对本议题'
                        : '不表达立场',
                }),
              ),
              myVote === choice ? el('span', { class: 'vote-current-mark', text: '当前' }) : null,
            ),
          ),
        )
      : el(
          'div',
          { class: 'form-alert form-alert-warn' },
          icon('info'),
          el('span', {
            text: '你不在本次表决的出席名单中，因此无法投票。可在下次会议开始前加入房间。',
          }),
        ),
    eligible
      ? el(
          'div',
          { class: 'member-vote-actions' },
          el(
            'button',
            {
              class: 'btn btn-primary btn-large',
              type: 'button',
              disabled: !selection || !canChange || (myVote && selection === myVote) || ctx.busy,
              onclick: () => ctx.actions.castVote(selection),
            },
            icon('ballot'),
            myVote ? (changed ? '确认更改投票' : '已记录你的选择') : '确认投票',
          ),
          el('span', {
            class: 'vote-footnote',
            text: topic.secret
              ? '无记名表决：具体选择不会向其他议员或主席台展示，只公布汇总结果。'
              : '记名表决：主席台可查看实时汇总；议员端在截止前只显示投票人数。',
          }),
        )
      : null,
    el(
      'div',
      { class: 'member-vote-rule' },
      icon('shield'),
      el('span', { text: `${topic.majorityLabel}：${topic.majorityShort}` }),
    ),
  );
}

function debatePanel(ctx, topic) {
  const speakers = ctx.state.speakers || { current: null, queue: [] };
  const me = ctx.state.me;
  const isSpeaking = speakers.current?.isMe;
  const position = speakers.myPosition;
  const requested = speakers.requested;
  return el(
    'div',
    { class: 'member-debate' },
    el(
      'div',
      { class: 'member-debate-main' },
      el('span', { class: 'eyebrow', text: 'DEBATE IS OPEN' }),
      el('h2', { text: isSpeaking ? '现在轮到你发言' : '辩论阶段' }),
      el('p', {
        text: isSpeaking
          ? '请围绕当前议题陈述立场。发言结束后，主席台将请下一位议员。'
          : '议员可以登记发言。主席台按登记顺序请发言人，表决开始后发言登记关闭。',
      }),
      el(
        'div',
        { class: 'speaker-now-card' },
        icon('speaker'),
        speakers.current
          ? el(
              'div',
              {},
              el('span', { class: 'eyebrow', text: 'SPEAKING NOW' }),
              el('strong', { text: speakers.current.isMe ? '你正在发言' : speakers.current.roleName }),
            )
          : el('div', {}, el('span', { class: 'eyebrow', text: 'THE FLOOR' }), el('strong', { text: '等待发言登记' })),
        speakers.queue.length
          ? el('span', { class: 'queue-count', text: `${speakers.queue.length} 人排队` })
          : null,
      ),
      isSpeaking
        ? el('div', { class: 'speaking-wave' }, el('i'), el('i'), el('i'), el('i'), el('i'))
        : null,
    ),
    el(
      'div',
      { class: 'member-debate-actions' },
      isSpeaking
        ? el('span', { class: 'speaking-note' }, icon('check'), '主席台已请你发言，请围绕当前议题陈述。')
        : position
          ? el(
              'div',
              { class: 'requested-state' },
              el('span', { class: 'position-badge', text: `第 ${position} 位` }),
              el('div', {}, el('strong', { text: '已登记发言' }), el('small', { text: '请等待主席台示意。' })),
              el(
                'button',
                {
                  class: 'text-btn tiny',
                  type: 'button',
                  onclick: () => ctx.actions.unspeak(),
                },
                '取消登记',
              ),
            )
          : requested
            ? el('span', { class: 'speaking-note' }, icon('check'), '你已在发言队列中。')
            : el(
                'button',
                {
                  class: 'btn btn-primary',
                  type: 'button',
                  disabled: !me.present || ctx.busy,
                  onclick: () => ctx.actions.speak(),
                },
                icon('speaker'),
                '申请发言',
              ),
      !me.present
        ? el('span', { class: 'muted-note', text: '你未出席本次会议，无法登记发言。' })
        : null,
    ),
    speakers.queue.length
      ? el(
          'div',
          { class: 'member-speaker-queue' },
          el('span', { class: 'eyebrow', text: 'SPEAKING ORDER' }),
          el(
            'ol',
            {},
            speakers.queue.map((entry) =>
              el(
                'li',
                { class: entry.isMe ? 'is-me' : '' },
                el('span', { text: String(entry.position).padStart(2, '0') }),
                el('strong', { text: entry.roleName }),
                entry.isMe ? el('span', { class: 'you-tag', text: '你' }) : null,
              ),
            ),
          ),
        )
      : null,
  );
}

function decidedPanel(ctx, topic) {
  return el(
    'div',
    { class: 'member-decided' },
    el(
      'div',
      { class: 'broadcast-banner' },
      icon('bell'),
      el(
        'div',
        {},
        el('span', { class: 'eyebrow', text: 'RESULT BROADCAST' }),
        el('strong', { text: '主席台已广播本次表决结果' }),
        el('small', { text: fmtDateTime(topic.result.decidedAt) }),
      ),
    ),
    resultSummary(topic.result),
    topic.myVote
      ? el(
          'div',
          { class: 'my-vote-record' },
          icon(CHOICE_ICONS[topic.myVote]),
          el('span', { text: '你的选择' }),
          el('strong', { text: CHOICE_LABELS[topic.myVote] }),
        )
      : el('div', { class: 'my-vote-record is-empty' }, icon('minus'), el('span', { text: '本次表决你没有投票' })),
  );
}

function topicSection(ctx) {
  const { state } = ctx;
  const topic = state.topic;
  if (!topic) return waitingHero(ctx);
  return el(
    'section',
    { class: `member-topic status-${topic.status}` },
    topicHeader(ctx, topic),
    topic.status === 'voting'
      ? votingPanel(ctx, topic)
      : topic.status === 'current'
        ? debatePanel(ctx, topic)
        : topic.result
          ? decidedPanel(ctx, topic)
          : el(
              'div',
              { class: 'member-topic-state' },
              icon('info'),
              el('span', { text: `该议题当前状态：${topic.statusLabel}。请等待主席台进一步安排。` }),
            ),
  );
}

function profilePanel(ctx) {
  const me = ctx.state.me;
  return el(
    'section',
    { class: 'panel member-profile-panel' },
    el(
      'div',
      { class: 'profile-head' },
      avatar(me, 58),
      el(
        'div',
        {},
        el('span', { class: 'eyebrow', text: 'MEMBER CARD' }),
        el('h3', { text: me.roleName }),
        el(
          'span',
          { class: `presence-label ${me.online ? 'is-online' : ''}` },
          el('span', { class: 'presence-dot' }),
          me.present ? '已出席本次会议' : '尚未出席',
        ),
      ),
    ),
    el(
      'div',
      { class: 'profile-stats' },
      el('div', {}, el('strong', { text: String(me.stats.sessions) }), el('span', { text: '出席会议' })),
      el('div', {}, el('strong', { text: String(me.stats.votes) }), el('span', { text: '累计投票' })),
      el('div', {}, el('strong', { text: String(me.attendanceCount) }), el('span', { text: '到场记录' })),
    ),
    el(
      'div',
      { class: 'profile-meta' },
      el('span', {}, icon('calendar'), `加入于 ${fmtDate(me.joinedAt)}`),
      el('span', {}, icon('lock'), '身份由房间口令保护'),
    ),
  );
}

function memberSpeakerPanel(ctx) {
  const speakers = ctx.state.speakers || { current: null, queue: [] };
  return el(
    'section',
    { class: 'panel member-speaker-panel' },
    sectionHeading('ORDER OF SPEECH', '发言秩序', null),
    speakers.current
      ? el(
          'div',
          { class: 'mini-speaker current' },
          icon('speaker'),
          el(
            'div',
            {},
            el('span', { text: '正在发言' }),
            el('strong', { text: speakers.current.isMe ? '你' : speakers.current.roleName }),
          ),
          el('span', { class: 'speaking-bars', attrs: { 'aria-hidden': 'true' } }, el('i'), el('i'), el('i')),
        )
      : el('div', { class: 'mini-speaker' }, icon('speaker'), el('span', { text: '暂无正在发言的议员' })),
    speakers.queue.length
      ? el(
          'ol',
          { class: 'mini-queue' },
          speakers.queue.map((entry) =>
            el(
              'li',
              { class: entry.isMe ? 'is-me' : '' },
              el('span', { text: `${entry.position}.` }),
              el('span', { text: entry.roleName }),
              entry.isMe ? el('span', { class: 'you-tag', text: '你' }) : null,
            ),
          ),
        )
      : null,
  );
}

function memberNotices(ctx) {
  const notices = ctx.state.announcements || [];
  return el(
    'section',
    { class: 'panel member-notice-panel' },
    sectionHeading('FROM THE CHAIR', '主席台通知', null),
    notices.length
      ? el(
          'div',
          { class: 'notice-feed' },
          notices.slice(0, 5).map((notice) =>
            el(
              'div',
              { class: 'notice-item' },
              el('span', { class: 'notice-mark' }, icon('bell')),
              el(
                'div',
                {},
                el('p', { text: notice.text }),
                el('span', { class: 'notice-time', text: fmtRelative(notice.at) }),
              ),
            ),
          ),
        )
      : el('p', { class: 'panel-empty-line', text: '暂无主席台通知。' }),
  );
}

function renderChamber(ctx) {
  const { state } = ctx;
  return el(
    'div',
    { class: 'tab-page member-chamber' },
    el(
      'div',
      { class: 'member-grid' },
      el('div', { class: 'member-main' }, topicSection(ctx)),
      el(
        'aside',
        { class: 'member-side' },
        profilePanel(ctx),
        state.conference ? memberSpeakerPanel(ctx) : null,
        memberNotices(ctx),
      ),
    ),
  );
}

function renderMemberHistory(ctx) {
  const { state } = ctx;
  return el(
    'div',
    { class: 'tab-page member-history-page' },
    el(
      'div',
      { class: 'page-heading' },
      el(
        'div',
        {},
        el('span', { class: 'eyebrow', text: 'YOUR RECORD · 会议记录' }),
        el('h1', { text: '你的议事记录' }),
        el('p', { text: '这里保留你参与过的表决与历次会议结果。离开页面或更换设备后，使用同一角色名即可恢复档案。' }),
      ),
    ),
    el(
      'div',
      { class: 'member-history-grid' },
      el(
        'section',
        { class: 'panel my-record-panel' },
        sectionHeading('MY VOTES', '我的表决', el('span', { class: 'muted-note', text: `${state.myHistory.length} 条` })),
        state.myHistory.length
          ? el(
              'div',
              { class: 'my-record-list' },
              state.myHistory.map((item) =>
                el(
                  'div',
                  { class: 'my-record-row' },
                  el(
                    'div',
                    { class: 'my-record-main' },
                    el('span', { class: 'my-record-session', text: `第 ${item.sessionNumber} 届 · ${fmtDate(item.decidedAt)}` }),
                    el('strong', { text: item.title }),
                  ),
                  el('span', { class: `choice-pill choice-${item.choice}` }, CHOICE_LABELS[item.choice]),
                  el('span', { class: `outcome-text outcome-${item.outcome}` }, outcomeLabel(item.outcome)),
                ),
              ),
            )
          : emptyState({
              iconName: 'ballot',
              title: '还没有表决记录',
              text: '当你在会议中投出第一票后，记录会出现在这里。',
              compact: true,
            }),
      ),
      el(
        'section',
        { class: 'panel archive-panel' },
        sectionHeading('ARCHIVE', '历次会议', null),
        state.history.length
          ? el(
              'div',
              { class: 'member-archive-list' },
              state.history.map((session, index) =>
                historySessionCard(session, { open: index === 0 }),
              ),
            )
          : emptyState({
              iconName: 'history',
              title: '还没有归档会议',
              text: '会议结束后，主席台会将记录归档。',
              compact: true,
            }),
      ),
    ),
  );
}

export function renderMember(ctx) {
  return el(
    'div',
    { class: 'app-shell member-shell' },
    topbar(ctx),
    memberTabs(ctx),
    el(
      'main',
      { class: 'app-main', id: 'main' },
      ctx.ui.memberTab === 'history' ? renderMemberHistory(ctx) : renderChamber(ctx),
    ),
  );
}
