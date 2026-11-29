import { el, icon } from './util.js';
import {
  avatar,
  brand,
  connectionPill,
  emptyState,
  field,
  fmtDateTime,
  fmtRelative,
  fmtTime,
  historySessionCard,
  metaChip,
  modalShell,
  pct,
  resultSummary,
  sectionHeading,
  stat,
  statusPill,
} from './components.js';

const CHOICE_LABELS = { for: '赞成', against: '反对', abstain: '弃权' };

const TABS = [
  { id: 'agenda', label: '议程', icon: 'list' },
  { id: 'members', label: '议员', icon: 'users' },
  { id: 'history', label: '记录', icon: 'history' },
  { id: 'settings', label: '设置', icon: 'settings' },
];

function topbar(ctx) {
  const { state } = ctx;
  return el(
    'header',
    { class: 'topbar' },
    el(
      'div',
      { class: 'topbar-left' },
      brand({ compact: true, tone: 'light', role: '主席台' }),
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
        { class: 'user-chip user-chip-admin' },
        icon('gavel'),
        el('span', { text: '主持人' }),
      ),
      el(
        'button',
        {
          class: 'icon-btn topbar-logout',
          type: 'button',
          attrs: { title: '退出主席台', 'aria-label': '退出主席台' },
          onclick: () => ctx.actions.logout(),
        },
        icon('logout'),
      ),
    ),
  );
}

function tabbar(ctx) {
  const { state, ui } = ctx;
  const counts = {
    agenda: state.queue?.length || 0,
    members: state.members?.length || 0,
    history: state.history?.length || 0,
  };
  return el(
    'nav',
    { class: 'tabbar', attrs: { 'aria-label': '主席台功能' } },
    TABS.map((tab) =>
      el(
        'button',
        {
          class: `tab ${ui.tab === tab.id ? 'is-active' : ''}`,
          type: 'button',
          onclick: () => ctx.actions.setTab(tab.id),
          attrs: { 'aria-current': ui.tab === tab.id ? 'page' : null },
        },
        icon(tab.icon),
        el('span', { text: tab.label }),
        counts[tab.id] ? el('span', { class: 'tab-count', text: String(counts[tab.id]) }) : null,
      ),
    ),
  );
}

function sessionBanner(ctx) {
  const { state } = ctx;
  const session = state.conference;
  if (!session) {
    return el(
      'section',
      { class: 'session-banner session-banner-idle' },
      el(
        'div',
        { class: 'session-banner-main' },
        el('span', { class: 'eyebrow', text: 'BEFORE THE SESSION' }),
        el('h1', { text: '本次会议尚未开始' }),
        el('p', {
          text: `第 ${state.nextSessionNumber} 届会议正在等待主席台宣布开始。议员加入后将自动进入出席名单。`,
        }),
        el(
          'div',
          { class: 'session-banner-actions' },
          el(
            'button',
            {
              class: 'btn btn-gold',
              type: 'button',
              onclick: () => ctx.actions.openModal({ type: 'start-session' }),
            },
            icon('play'),
            '开始会议',
          ),
          el(
            'button',
            {
              class: 'btn btn-ghost',
              type: 'button',
              onclick: () => ctx.actions.setTab('members'),
            },
            icon('users'),
            `查看议员（${state.members.length}）`,
          ),
        ),
      ),
      el(
        'div',
        { class: 'session-banner-emblem' },
        el('span', { class: 'banner-emblem-number', text: String(state.nextSessionNumber) }),
        el('span', { class: 'banner-emblem-label', text: 'NEXT SESSION' }),
      ),
    );
  }
  return el(
    'section',
    { class: 'session-banner' },
    el(
      'div',
      { class: 'session-banner-main' },
      el(
        'div',
        { class: 'session-banner-topline' },
        el('span', { class: 'eyebrow', text: `SESSION NO. ${session.number}` }),
        statusPill('open', '进行中'),
      ),
      el('h1', { text: session.title }),
      el(
        'div',
        { class: 'session-meta' },
        el('span', {}, icon('calendar'), fmtDateTime(session.startedAt)),
        el('span', {}, icon('users'), `${session.attendanceCount} 名出席议员`),
        el('span', {}, icon('list'), `${session.topicCount || 0} 项议题`),
      ),
      el(
        'div',
        { class: 'session-banner-actions' },
        el(
          'button',
          {
            class: 'btn btn-primary',
            type: 'button',
            onclick: () => ctx.actions.openModal({ type: 'add-topic' }),
            disabled: !state.conference,
          },
          icon('plus'),
          '提交议题',
        ),
        el(
          'button',
          {
            class: 'btn btn-ghost-light',
            type: 'button',
            onclick: () => ctx.actions.openModal({ type: 'confirm-end-session' }),
          },
          icon('flag'),
          '结束会议',
        ),
      ),
    ),
    el(
      'div',
      { class: 'session-banner-side' },
      stat(session.decidedCount || 0, '已表决'),
      stat(session.topicCount || 0, '议题'),
      stat(session.attendanceCount || 0, '出席'),
    ),
  );
}

function findMember(ctx, idOrName) {
  return ctx.state.members.find(
    (member) => member.id === idOrName || member.roleName === idOrName,
  );
}

function currentTopicCard(ctx) {
  const { state } = ctx;
  const topic = state.topic;
  if (!topic) {
    return el(
      'section',
      { class: 'panel topic-panel topic-empty' },
      emptyState({
        iconName: 'list',
        title:
          state.queue.length > 0 ? '从待审队列中列入一项议题' : '议程目前为空',
        text:
          !state.conference
            ? '开始会议后即可提交并分配议题。'
            : state.queue.length > 0
              ? '当前没有正在处理的议题。选择一项待审议题，或提交新的议题。'
              : '提交第一项议题后，它会自动成为当前议程。',
        action: state.conference
          ? el(
              'button',
              {
                class: 'btn btn-primary',
                type: 'button',
                onclick: () => ctx.actions.openModal({ type: 'add-topic' }),
              },
              icon('plus'),
              '提交议题',
            )
          : el(
              'button',
              {
                class: 'btn btn-primary',
                type: 'button',
                onclick: () => ctx.actions.openModal({ type: 'start-session' }),
              },
              icon('play'),
              '开始会议',
            ),
      }),
    );
  }
  const isVoting = topic.status === 'voting';
  const isCurrent = topic.status === 'current';
  const isDecided = Boolean(topic.result);
  const rule = state.rules.find((item) => item.id === topic.majority);
  return el(
    'section',
    { class: `panel topic-panel status-${topic.status}` },
    el(
      'div',
      { class: 'panel-head topic-head' },
      el(
        'div',
        {},
        el('span', { class: 'eyebrow', text: `CURRENT AGENDA · 议题 #${topic.serial}` }),
        el('h2', { class: 'topic-title', text: topic.title }),
      ),
      statusPill(topic.status, topic.statusLabel),
    ),
    topic.summary
      ? el('p', { class: 'topic-summary', text: topic.summary })
      : el('p', { class: 'topic-summary topic-summary-empty', text: '本议题没有附加说明。' }),
    el(
      'div',
      { class: 'meta-row' },
      metaChip('提案人', topic.proposerName, 'user'),
      metaChip('表决规则', topic.majorityLabel, 'ballot'),
      metaChip('法定人数', topic.quorum > 0 ? `${topic.quorum} 人` : '无门槛', 'users'),
      metaChip('投票方式', topic.secret ? '无记名' : '记名', topic.secret ? 'lock' : 'eye'),
      isVoting || isDecided ? metaChip('出席人数', `${topic.eligible} 人`, 'users') : null,
    ),
    isVoting ? votingBlock(ctx, topic) : null,
    isCurrent ? debateBlock(ctx, topic) : null,
    isDecided ? decidedBlock(ctx, topic) : null,
    !isVoting && !isCurrent && !isDecided
      ? el('div', { class: 'topic-state-note' }, icon('info'), `该议题当前状态：${topic.statusLabel}`)
      : null,
    rule
      ? el(
          'div',
          { class: 'rule-caption' },
          icon('shield'),
          el('span', { text: `${rule.label}：${rule.description}` }),
        )
      : null,
  );
}

function votingBlock(ctx, topic) {
  const tally = topic.tally || { for: 0, against: 0, abstain: 0, cast: 0, eligible: topic.eligible };
  return el(
    'div',
    { class: 'vote-live' },
    el(
      'div',
      { class: 'vote-live-head' },
      el(
        'div',
        {},
        el('span', { class: 'eyebrow', text: 'BALLOT IN PROGRESS' }),
        el('h3', { text: '表决进行中' }),
      ),
      el(
        'div',
        { class: 'vote-clock' },
        icon('clock'),
        el('span', { class: 'vote-countdown', dataset: { countdown: topic.voteEndsAt } }, '—'),
        el('small', { text: '剩余时间' }),
      ),
    ),
    el(
      'div',
      { class: 'turnout-line' },
      el('span', { text: `已投票 ${tally.cast} / ${tally.eligible} 人` }),
      el('strong', { text: `${pct(tally.cast / Math.max(1, tally.eligible))}%` }),
    ),
    el(
      'div',
      { class: 'turnout-track' },
      el('span', {
        class: 'turnout-fill',
        style: { width: `${pct(tally.cast / Math.max(1, tally.eligible))}%` },
      }),
    ),
    el(
      'div',
      { class: 'live-tally' },
      el('div', { class: 'live-tally-cell cell-for' }, el('strong', { text: String(tally.for) }), el('span', { text: '赞成' })),
      el('div', { class: 'live-tally-cell cell-against' }, el('strong', { text: String(tally.against) }), el('span', { text: '反对' })),
      el('div', { class: 'live-tally-cell cell-abstain' }, el('strong', { text: String(tally.abstain) }), el('span', { text: '弃权' })),
      el('div', { class: 'live-tally-cell cell-eligible' }, el('strong', { text: String(tally.eligible) }), el('span', { text: '出席' })),
    ),
    el(
      'div',
      { class: 'vote-actions' },
      el(
        'button',
        {
          class: 'btn btn-danger',
          type: 'button',
          onclick: () => ctx.actions.openModal({ type: 'confirm-end-vote' }),
        },
        icon('flag'),
        '结束投票并广播结果',
      ),
      el(
        'button',
        {
          class: 'btn btn-ghost',
          type: 'button',
          onclick: () => ctx.actions.extendVote(60),
        },
        icon('clock'),
        '延长 1 分钟',
      ),
      el('span', {
        class: 'vote-note',
        text: topic.secret
          ? '无记名表决：议员端仅显示投票人数，截止后公布汇总结果。'
          : '记名表决：议员端在截止前仅看到投票人数，主席台可见实时汇总。',
      }),
    ),
  );
}

function debateBlock(ctx, topic) {
  const hasAttendance = ctx.state.conference.attendanceCount > 0;
  return el(
    'div',
    { class: 'debate-block' },
    el(
      'div',
      { class: 'debate-copy' },
      icon('speaker'),
      el(
        'div',
        {},
        el('strong', { text: '辩论阶段' }),
        el('p', {
          text: hasAttendance
            ? '议员可在终端登记发言，主席台按队列依次请发言人。准备就绪后发起表决。'
            : '尚无出席议员。请等待议员加入房间后再发起表决。',
        }),
      ),
    ),
    el(
      'div',
      { class: 'debate-actions' },
      el(
        'button',
        {
          class: 'btn btn-primary',
          type: 'button',
          disabled: !hasAttendance,
          onclick: () => ctx.actions.openModal({ type: 'start-vote' }),
        },
        icon('ballot'),
        '发起表决',
      ),
      el(
        'button',
        {
          class: 'btn btn-ghost',
          type: 'button',
          onclick: () => ctx.actions.openModal({ type: 'confirm-withdraw', topic }),
        },
        icon('undo'),
        '撤回议题',
      ),
    ),
  );
}

function decidedBlock(ctx, topic) {
  const hasQueue = ctx.state.queue.length > 0;
  return el(
    'div',
    { class: 'decided-block' },
    resultSummary(topic.result),
    el(
      'div',
      { class: 'decided-actions' },
      hasQueue
        ? el(
            'button',
            {
              class: 'btn btn-primary',
              type: 'button',
              onclick: () => ctx.actions.advanceTopic(),
            },
            icon('arrowRight'),
            `进入下一项（${ctx.state.queue[0].title}）`,
          )
        : el('span', { class: 'muted-note', text: '待审队列为空。可提交新议题继续会议。' }),
      el(
        'button',
        {
          class: 'btn btn-ghost',
          type: 'button',
          onclick: () => ctx.actions.setTab('history'),
        },
        icon('history'),
        '查看归档',
      ),
    ),
  );
}

function queuePanel(ctx) {
  const { state } = ctx;
  return el(
    'section',
    { class: 'panel queue-panel' },
    sectionHeading(
      'PENDING AGENDA',
      '待审议题',
      el(
        'button',
        {
          class: 'btn btn-small btn-ghost',
          type: 'button',
          disabled: !state.conference,
          onclick: () => ctx.actions.openModal({ type: 'add-topic' }),
        },
        icon('plus'),
        '添加',
      ),
    ),
    state.queue.length
      ? el(
          'div',
          { class: 'queue-list' },
          state.queue.map((topic, index) =>
            el(
              'article',
              { class: 'queue-item' },
              el('span', { class: 'queue-index', text: String(index + 1).padStart(2, '0') }),
              el(
                'div',
                { class: 'queue-main' },
                el('h3', { text: topic.title }),
                el(
                  'div',
                  { class: 'queue-meta' },
                  el('span', { text: `#${topic.serial}` }),
                  el('span', { text: topic.proposerName }),
                  el('span', { text: topic.majorityLabel }),
                  el('span', { text: topic.secret ? '无记名' : '记名' }),
                ),
              ),
              el(
                'div',
                { class: 'queue-actions' },
                el(
                  'button',
                  {
                    class: 'btn btn-small btn-primary',
                    type: 'button',
                    onclick: () => ctx.actions.setCurrentTopic(topic.id),
                  },
                  icon('play'),
                  '列入当前',
                ),
                el(
                  'button',
                  {
                    class: 'icon-btn danger',
                    type: 'button',
                    title: '删除议题',
                    attrs: { 'aria-label': `删除议题 ${topic.title}` },
                    onclick: () => ctx.actions.openModal({ type: 'confirm-delete-topic', topic }),
                  },
                  icon('trash'),
                ),
              ),
            ),
          ),
        )
      : el(
          'div',
          { class: 'queue-empty' },
          icon('list'),
          el('span', {
            text: state.conference ? '暂无待审议题。' : '开始会议后可提交议题。',
          }),
          state.conference
            ? el(
                'button',
                {
                  type: 'button',
                  class: 'inline-link',
                  onclick: () => ctx.actions.openModal({ type: 'add-topic' }),
                },
                '提交一项',
              )
            : null,
        ),
  );
}

function speakerPanel(ctx) {
  const { state } = ctx;
  const speakers = state.speakers || { current: null, queue: [] };
  const current = speakers.current ? findMember(ctx, speakers.current.roleName) : null;
  return el(
    'section',
    { class: 'panel speaker-panel' },
    sectionHeading(
      'ORDER OF SPEECH',
      '发言秩序',
      el(
        'div',
        { class: 'inline-actions' },
        el(
          'button',
          {
            class: 'btn btn-small btn-ghost',
            type: 'button',
            onclick: () => ctx.actions.nextSpeaker(),
            disabled: !state.conference || (!speakers.current && !speakers.queue.length),
          },
          icon('play'),
          '请下一位',
        ),
        el(
          'button',
          {
            class: 'icon-btn',
            type: 'button',
            title: '清空发言队列',
            attrs: { 'aria-label': '清空发言队列' },
            disabled: !state.conference || (!speakers.current && !speakers.queue.length),
            onclick: () => ctx.actions.clearSpeakers(),
          },
          icon('x'),
        ),
      ),
    ),
    speakers.current
      ? el(
          'div',
          { class: 'current-speaker' },
          avatar(current || { roleName: speakers.current.roleName, color: '#75603c' }, 44),
          el(
            'div',
            {},
            el('span', { class: 'eyebrow', text: 'SPEAKING NOW' }),
            el('strong', { text: speakers.current.roleName }),
            el('small', { text: `自 ${fmtTime(speakers.current.since)} 起` }),
          ),
          el('span', { class: 'speaking-bars', attrs: { 'aria-hidden': 'true' } }, el('i'), el('i'), el('i')),
        )
      : el('div', { class: 'speaker-empty' }, icon('speaker'), '暂无正在发言的议员'),
    speakers.queue.length
      ? el(
          'ol',
          { class: 'speaker-queue' },
          speakers.queue.map((entry) =>
            el(
              'li',
              {},
              el('span', { class: 'speaker-position', text: String(entry.position).padStart(2, '0') }),
              avatar(findMember(ctx, entry.roleName) || { roleName: entry.roleName, color: '#75603c' }, 30),
              el('span', { class: 'speaker-name', text: entry.roleName }),
              el('span', { class: 'speaker-time', text: fmtRelative(entry.requestedAt) }),
            ),
          ),
        )
      : null,
  );
}

function announcementPanel(ctx) {
  const { state } = ctx;
  const draft = ctx.drafts.announcement || '';
  return el(
    'section',
    { class: 'panel announcement-panel' },
    sectionHeading('BROADCAST', '主席台通知', null),
    el(
      'form',
      {
        class: 'announce-form',
        onsubmit: (event) => {
          event.preventDefault();
          ctx.actions.announce(draft);
        },
      },
      el('input', {
        type: 'text',
        name: 'announcement',
        value: draft,
        maxlength: 500,
        placeholder: '向全体议员广播一条通知…',
        oninput: (event) => ctx.setDraft('announcement', null, event.target.value),
        dataset: { focusKey: 'announcement' },
      }),
      el(
        'button',
        { class: 'btn btn-primary btn-small', type: 'submit', disabled: ctx.busy },
        icon('bell'),
        '广播',
      ),
    ),
    state.announcements.length
      ? el(
          'div',
          { class: 'notice-feed' },
          state.announcements.slice(0, 4).map((notice) =>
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
      : el('p', { class: 'panel-empty-line', text: '还没有广播通知。' }),
  );
}

function membersPanel(ctx, { compact = true } = {}) {
  const { state } = ctx;
  const members = state.members
    .filter((member) => !member.banned)
    .slice()
    .sort((a, b) => {
      if (a.online !== b.online) return a.online ? -1 : 1;
      return String(a.joinedAt).localeCompare(String(b.joinedAt));
    });
  const visible = compact ? members.slice(0, 8) : members;
  return el(
    'section',
    { class: 'panel members-panel' },
    sectionHeading(
      'THE FLOOR',
      '议员席',
      el(
        'button',
        {
          class: 'text-btn tiny',
          type: 'button',
          onclick: () => ctx.actions.setTab('members'),
        },
        `${state.stats.onlineCount}/${state.stats.memberCount}`,
        icon('chevronRight'),
      ),
    ),
    visible.length
      ? el(
          'div',
          { class: 'member-list' },
          visible.map((member) =>
            el(
              'div',
              { class: 'member-row' },
              el('span', { class: `presence-dot ${member.online ? 'is-online' : ''}` }),
              avatar(member, 36),
              el(
                'div',
                { class: 'member-row-main' },
                el('strong', { text: member.roleName }),
                el('span', {
                  text: member.presentInSession
                    ? member.online
                      ? '在线 · 已出席'
                      : '已出席 · 离开设备'
                    : member.online
                      ? '在线 · 未出席'
                      : '离线',
                }),
              ),
              member.vote
                ? el(
                    'span',
                    {
                      class: `vote-badge ${member.vote.voted ? 'is-voted' : ''}`,
                      text: member.vote.voted ? '已投' : '未投',
                    },
                  )
                : null,
            ),
          ),
        )
      : el('div', { class: 'member-empty' }, icon('users'), '等待议员加入…'),
    compact && members.length > visible.length
      ? el(
          'button',
          {
            class: 'panel-wide-link',
            type: 'button',
            onclick: () => ctx.actions.setTab('members'),
          },
          `查看全部 ${members.length} 名议员`,
          icon('arrowRight'),
        )
      : null,
  );
}

function sessionStatsPanel(ctx) {
  const { state } = ctx;
  return el(
    'section',
    { class: 'panel stats-panel' },
    sectionHeading('AT A GLANCE', '本次会议', null),
    el(
      'div',
      { class: 'stats-grid' },
      stat(state.stats.sessionAttendance, '出席'),
      stat(state.stats.decidedTopics, '已表决'),
      stat(state.stats.pendingTopics, '待审议'),
      stat(state.stats.onlineCount, '在线'),
    ),
    el('div', { class: 'stats-divider' }),
    el(
      'div',
      { class: 'stats-line' },
      icon('clock'),
      el('span', {
        text: state.conference ? `开始于 ${fmtTime(state.conference.startedAt)}` : '等待开始',
      }),
    ),
    el(
      'div',
      { class: 'stats-line' },
      icon('shield'),
      el('span', { text: `房间口令保护 · ${state.history.length} 场历史会议` }),
    ),
  );
}

function renderAgenda(ctx) {
  return el(
    'div',
    { class: 'tab-page agenda-page' },
    sessionBanner(ctx),
    el(
      'div',
      { class: 'agenda-grid' },
      el(
        'div',
        { class: 'agenda-main' },
        currentTopicCard(ctx),
        queuePanel(ctx),
        el(
          'div',
          { class: 'dual-grid' },
          speakerPanel(ctx),
          announcementPanel(ctx),
        ),
      ),
      el(
        'aside',
        { class: 'agenda-side' },
        membersPanel(ctx),
        ctx.state.conference ? sessionStatsPanel(ctx) : guidePanel(ctx),
      ),
    ),
  );
}

function guidePanel(ctx) {
  return el(
    'section',
    { class: 'panel guide-panel' },
    sectionHeading('HOW IT WORKS', '会议流程', null),
    el(
      'ol',
      { class: 'guide-list' },
      el('li', {}, el('span', { text: '01' }), el('div', {}, el('strong', { text: '开始会议' }), el('span', { text: '议员加入后自动签到。' }))),
      el('li', {}, el('span', { text: '02' }), el('div', {}, el('strong', { text: '分配议题' }), el('span', { text: '提交议题并列入当前议程。' }))),
      el('li', {}, el('span', { text: '03' }), el('div', {}, el('strong', { text: '发起表决' }), el('span', { text: '设定时长后由议员投票。' }))),
      el('li', {}, el('span', { text: '04' }), el('div', {}, el('strong', { text: '广播结果' }), el('span', { text: '截止后自动计算并同步。' }))),
    ),
  );
}

function renderMembers(ctx) {
  const { state } = ctx;
  const query = String(ctx.drafts.memberSearch || '').trim().toLowerCase();
  const members = state.members.filter((member) => {
    if (!query) return true;
    return member.roleName.toLowerCase().includes(query);
  });
  return el(
    'div',
    { class: 'tab-page members-tab' },
    el(
      'div',
      { class: 'page-heading' },
      el(
        'div',
        {},
        el('span', { class: 'eyebrow', text: 'THE FLOOR · 议员档案' }),
        el('h1', { text: '议员与出席' }),
        el('p', {
          text: '加入房间的角色会在此登记。议员档案、出席与投票次数会随会议记录一同保存。',
        }),
      ),
      el(
        'a',
        {
          class: 'btn btn-ghost',
          href: '/api/admin/export-members.csv',
          download: '',
        },
        icon('download'),
        '导出议员 CSV',
      ),
    ),
    el(
      'div',
      { class: 'summary-strip' },
      stat(state.stats.memberCount, '登记议员'),
      stat(state.stats.onlineCount, '当前在线'),
      stat(state.stats.sessionAttendance, '本次出席'),
      stat(state.members.filter((member) => member.banned).length, '已移出'),
    ),
    el(
      'section',
      { class: 'panel table-panel' },
      el(
        'div',
        { class: 'table-toolbar' },
        el(
          'label',
          { class: 'search-box' },
          icon('search'),
          el('input', {
            type: 'search',
            placeholder: '搜索角色名…',
            value: ctx.drafts.memberSearch || '',
            oninput: (event) => {
              ctx.setDraft('memberSearch', null, event.target.value);
              ctx.actions.rerender();
            },
            dataset: { focusKey: 'member-search' },
          }),
        ),
        el('span', { class: 'table-count', text: `${members.length} 名议员` }),
      ),
      members.length
        ? el(
            'div',
            { class: 'data-table-wrap' },
            el(
              'table',
              { class: 'data-table members-table' },
              el(
                'thead',
                {},
                el(
                  'tr',
                  {},
                  el('th', { text: '议员' }),
                  el('th', { text: '状态' }),
                  el('th', { text: '本次出席' }),
                  el('th', { text: '表决' }),
                  el('th', { text: '加入时间' }),
                  el('th', { text: '操作' }),
                ),
              ),
              el(
                'tbody',
                {},
                members.map((member) =>
                  el(
                    'tr',
                    { class: member.banned ? 'row-banned' : '' },
                    el(
                      'td',
                      { attrs: { 'data-label': '议员' } },
                      el(
                        'div',
                        { class: 'table-member' },
                        avatar(member, 36),
                        el(
                          'div',
                          {},
                          el('strong', { text: member.roleName }),
                          member.banned
                            ? el('span', { class: 'subtle-tag', text: '已移出' })
                            : null,
                        ),
                      ),
                    ),
                    el(
                      'td',
                      { attrs: { 'data-label': '状态' } },
                      member.banned
                        ? statusPill('withdrawn', '已移出')
                        : el(
                            'span',
                            { class: `presence-label ${member.online ? 'is-online' : ''}` },
                            el('span', { class: 'presence-dot' }),
                            member.online ? '在线' : '离线',
                          ),
                    ),
                    el(
                      'td',
                      { attrs: { 'data-label': '本次出席' } },
                      member.presentInSession ? '已出席' : '—',
                    ),
                    el(
                      'td',
                      { attrs: { 'data-label': '表决' } },
                      member.vote
                        ? member.vote.voted
                          ? member.vote.choice
                            ? `已投 · ${CHOICE_LABELS[member.vote.choice] || ''}`
                            : '已投票'
                          : '未投票'
                        : '—',
                    ),
                    el('td', {
                      attrs: { 'data-label': '加入时间' },
                      text: fmtRelative(member.joinedAt),
                    }),
                    el(
                      'td',
                      { attrs: { 'data-label': '操作' } },
                      member.banned
                        ? el(
                            'button',
                            {
                              class: 'text-btn tiny',
                              type: 'button',
                              onclick: () => ctx.actions.unbanMember(member.id),
                            },
                            icon('undo'),
                            '恢复加入',
                          )
                        : el(
                            'button',
                            {
                              class: 'text-btn tiny danger',
                              type: 'button',
                              onclick: () => ctx.actions.openModal({ type: 'confirm-kick', member }),
                            },
                            icon('ban'),
                            '移出',
                          ),
                    ),
                  ),
                ),
              ),
            ),
          )
        : emptyState({
            iconName: 'users',
            title: query ? '没有匹配的议员' : '还没有议员加入',
            text: query ? '尝试使用其他关键词。' : '把房间名称与口令转交议员，他们加入后会出现在这里。',
          }),
    ),
  );
}

function renderHistory(ctx) {
  const { state } = ctx;
  return el(
    'div',
    { class: 'tab-page history-tab' },
    el(
      'div',
      { class: 'page-heading' },
      el(
        'div',
        {},
        el('span', { class: 'eyebrow', text: 'THE RECORD · 会议档案' }),
        el('h1', { text: '历史与归档' }),
        el('p', {
          text: '每场会议结束后，议题、表决结果与出席名单都会归档。数据同时保存在服务器数据目录中。',
        }),
      ),
      el(
        'div',
        { class: 'inline-actions' },
        el(
          'a',
          { class: 'btn btn-ghost', href: '/api/admin/export.csv', download: '' },
          icon('download'),
          '结果 CSV',
        ),
        el(
          'a',
          { class: 'btn btn-ghost', href: '/api/admin/export.json', download: '' },
          icon('download'),
          '完整 JSON',
        ),
      ),
    ),
    state.history.length
      ? el(
          'div',
          { class: 'history-list' },
          state.history.map((session, index) =>
            historySessionCard(session, { open: index === 0 || ctx.ui.historyOpen === session.id, admin: true }),
          ),
        )
      : emptyState({
          iconName: 'history',
          title: '还没有归档的会议',
          text: '结束第一场会议后，会议记录会出现在这里。',
        }),
    el(
      'section',
      { class: 'panel audit-panel' },
      sectionHeading('AUDIT TRAIL', '操作日志', el('span', { class: 'muted-note', text: '最近 40 条' })),
      state.audit.length
        ? el(
            'div',
            { class: 'audit-list' },
            state.audit.map((entry) =>
              el(
                'div',
                { class: 'audit-item' },
                el('span', { class: 'audit-time', text: `${fmtDateTime(entry.at)}` }),
                el('span', { class: 'audit-actor', text: entry.actor }),
                el('span', { class: 'audit-detail', text: entry.detail }),
              ),
            ),
          )
        : el('p', { class: 'panel-empty-line', text: '暂无操作记录。' }),
    ),
  );
}

function renderSettings(ctx) {
  const { state } = ctx;
  const roomDraft = ctx.drafts.roomSettings || {
    roomName: state.room.name,
    joinOpen: state.room.joinOpen,
  };
  const roomPass = ctx.drafts.roomPasswordForm || {};
  const adminPass = ctx.drafts.adminPasswordForm || {};
  return el(
    'div',
    { class: 'tab-page settings-tab' },
    el(
      'div',
      { class: 'page-heading' },
      el(
        'div',
        {},
        el('span', { class: 'eyebrow', text: 'CHAMBER SETTINGS' }),
        el('h1', { text: '房间与安全' }),
        el('p', { text: '调整房间名称、加入状态与口令。密码只保存哈希，无法找回，只能重设。' }),
      ),
    ),
    el(
      'div',
      { class: 'settings-grid' },
      el(
        'section',
        { class: 'panel settings-card' },
        sectionHeading('IDENTITY', '房间信息', null),
        el(
          'form',
          {
            class: 'stack-form',
            onsubmit: (event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              ctx.actions.saveRoomSettings({
                roomName: data.get('roomName'),
                joinOpen: data.get('joinOpen') === 'on',
              });
            },
          },
          field({
            label: '房间名称',
            control: el('input', {
              type: 'text',
              name: 'roomName',
              value: roomDraft.roomName ?? state.room.name,
              maxlength: 40,
              required: true,
              oninput: (event) => ctx.setDraft('roomSettings', 'roomName', event.target.value),
              dataset: { focusKey: 'room-name' },
            }),
          }),
          el(
            'label',
            { class: 'switch-row' },
            el(
              'span',
              {},
              el('strong', { text: '开放议员加入' }),
              el('small', { text: '关闭后，新的角色无法进入房间，已在线议员不受影响。' }),
            ),
            el(
              'span',
              { class: 'switch' },
              el('input', {
                type: 'checkbox',
                name: 'joinOpen',
                checked: roomDraft.joinOpen ?? state.room.joinOpen,
                onchange: (event) => ctx.setDraft('roomSettings', 'joinOpen', event.target.checked),
              }),
              el('span', { class: 'switch-track' }),
            ),
          ),
          el(
            'button',
            { class: 'btn btn-primary', type: 'submit', disabled: ctx.busy },
            icon('check'),
            '保存房间信息',
          ),
        ),
      ),
      el(
        'section',
        { class: 'panel settings-card' },
        sectionHeading('ACCESS CODE', '重设房间口令', null),
        el(
          'form',
          {
            class: 'stack-form',
            onsubmit: (event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              if (data.get('roomPassword') !== data.get('confirmRoomPassword')) {
                ctx.actions.showFormError('两次输入的房间口令不一致。');
                return;
              }
              ctx.actions.saveRoomPassword(data.get('roomPassword'));
            },
          },
          field({
            label: '新房间口令',
            hint: '至少 6 位。现有议员不会被强制退出，新加入者需使用新口令。',
            control: el('input', {
              type: 'password',
              name: 'roomPassword',
              minlength: 6,
              maxlength: 128,
              required: true,
              autocomplete: 'new-password',
              value: roomPass.roomPassword || '',
              oninput: (event) => ctx.setDraft('roomPasswordForm', 'roomPassword', event.target.value),
            }),
          }),
          field({
            label: '确认新口令',
            control: el('input', {
              type: 'password',
              name: 'confirmRoomPassword',
              minlength: 6,
              maxlength: 128,
              required: true,
              autocomplete: 'new-password',
              value: roomPass.confirmRoomPassword || '',
              oninput: (event) =>
                ctx.setDraft('roomPasswordForm', 'confirmRoomPassword', event.target.value),
            }),
          }),
          el(
            'button',
            { class: 'btn btn-primary', type: 'submit', disabled: ctx.busy },
            icon('key'),
            '重设房间口令',
          ),
        ),
      ),
      el(
        'section',
        { class: 'panel settings-card' },
        sectionHeading('ADMIN SECURITY', '修改管理密码', null),
        el(
          'form',
          {
            class: 'stack-form',
            onsubmit: (event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              if (data.get('adminPassword') !== data.get('confirmAdminPassword')) {
                ctx.actions.showFormError('两次输入的新管理密码不一致。');
                return;
              }
              ctx.actions.saveAdminPassword(
                data.get('currentPassword'),
                data.get('adminPassword'),
              );
            },
          },
          field({
            label: '当前管理密码',
            control: el('input', {
              type: 'password',
              name: 'currentPassword',
              required: true,
              autocomplete: 'current-password',
              value: adminPass.currentPassword || '',
              oninput: (event) =>
                ctx.setDraft('adminPasswordForm', 'currentPassword', event.target.value),
            }),
          }),
          el(
            'div',
            { class: 'field-grid' },
            field({
              label: '新管理密码',
              hint: '至少 8 位。修改后其他主席台会话将失效。',
              control: el('input', {
                type: 'password',
                name: 'adminPassword',
                minlength: 8,
                maxlength: 128,
                required: true,
                autocomplete: 'new-password',
                value: adminPass.adminPassword || '',
                oninput: (event) =>
                  ctx.setDraft('adminPasswordForm', 'adminPassword', event.target.value),
              }),
            }),
            field({
              label: '确认新密码',
              control: el('input', {
                type: 'password',
                name: 'confirmAdminPassword',
                minlength: 8,
                maxlength: 128,
                required: true,
                autocomplete: 'new-password',
                value: adminPass.confirmAdminPassword || '',
                oninput: (event) =>
                  ctx.setDraft('adminPasswordForm', 'confirmAdminPassword', event.target.value),
              }),
            }),
          ),
          el(
            'button',
            { class: 'btn btn-primary', type: 'submit', disabled: ctx.busy },
            icon('shield'),
            '更新管理密码',
          ),
        ),
      ),
      el(
        'section',
        { class: 'panel settings-card data-card' },
        sectionHeading('DATA', '数据与导出', null),
        el('p', {
          class: 'settings-copy',
          text:
            '议会数据保存在服务器数据目录（DATA_DIR）的 parliament.json 中，并保留一份 .bak 备份。建议在每次会议结束后导出归档。',
        }),
        el(
          'div',
          { class: 'data-actions' },
          el('a', { class: 'btn btn-ghost', href: '/api/admin/export.json', download: '' }, icon('download'), '完整 JSON'),
          el('a', { class: 'btn btn-ghost', href: '/api/admin/export.csv', download: '' }, icon('chart'), '结果 CSV'),
          el('a', { class: 'btn btn-ghost', href: '/api/admin/export-members.csv', download: '' }, icon('users'), '议员 CSV'),
        ),
        el(
          'div',
          { class: 'settings-note' },
          icon('info'),
          el('span', {
            text: '部署到云端时，请为应用挂载持久磁盘，否则重新部署可能丢失数据。详见项目 README。',
          }),
        ),
      ),
    ),
  );
}

function tabPage(ctx) {
  switch (ctx.ui.tab) {
    case 'members':
      return renderMembers(ctx);
    case 'history':
      return renderHistory(ctx);
    case 'settings':
      return renderSettings(ctx);
    default:
      return renderAgenda(ctx);
  }
}

function startSessionModal(ctx) {
  const draft = ctx.drafts.sessionTitle || '';
  return modalShell({
    title: '开始新会议',
    subtitle: 'OPEN THE SESSION',
    onClose: () => ctx.actions.closeModal(),
    body: el(
      'form',
      {
        id: 'start-session-form',
        class: 'stack-form',
        onsubmit: (event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          ctx.actions.startSession(data.get('title'));
        },
      },
      field({
        label: '会议名称',
        hint: `默认为“第 ${ctx.state.nextSessionNumber} 届会议”。`,
        control: el('input', {
          type: 'text',
          name: 'title',
          value: draft,
          maxlength: 80,
          placeholder: `第 ${ctx.state.nextSessionNumber} 届会议`,
          autofocus: true,
          oninput: (event) => ctx.setDraft('sessionTitle', null, event.target.value),
          dataset: { focusKey: 'session-title' },
        }),
      }),
      el('p', {
        class: 'form-hint',
        text: '当前在线且未被移出的议员会自动计入出席名单。会议开始后加入的议员也会自动签到。',
      }),
    ),
    footer: el(
      'div',
      { class: 'modal-actions' },
      el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => ctx.actions.closeModal() }, '取消'),
      el(
        'button',
        { class: 'btn btn-primary', type: 'submit', form: 'start-session-form', disabled: ctx.busy },
        icon('play'),
        '宣布开始',
      ),
    ),
  });
}

function addTopicModal(ctx) {
  const draft = ctx.drafts.topic || {};
  const set = (key) => (event) => ctx.setDraft('topic', key, event.target.value);
  const majority = draft.majority || 'simple';
  return modalShell({
    title: '提交议题',
    subtitle: 'NEW AGENDA ITEM',
    wide: true,
    onClose: () => ctx.actions.closeModal(),
    body: el(
      'form',
      {
        id: 'add-topic-form',
        class: 'stack-form',
        onsubmit: (event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          ctx.actions.createTopic({
            title: data.get('title'),
            summary: data.get('summary'),
            proposerId: data.get('proposerId'),
            majority: data.get('majority'),
            quorum: data.get('quorum'),
            secret: data.get('secret') === 'on',
          });
        },
      },
      field({
        label: '议题名称',
        control: el('input', {
          type: 'text',
          name: 'title',
          value: draft.title || '',
          required: true,
          minlength: 2,
          maxlength: 120,
          placeholder: '例如：关于设立议事规则修订委员会的动议',
          autofocus: true,
          oninput: set('title'),
          dataset: { focusKey: 'topic-title' },
        }),
      }),
      field({
        label: '议题说明',
        hint: '可填写背景、动议内容或需要表决的条款。',
        control: el('textarea', {
          name: 'summary',
          rows: 4,
          maxlength: 3000,
          placeholder: '说明本议题的背景与目的…',
          value: draft.summary || '',
          oninput: set('summary'),
          dataset: { focusKey: 'topic-summary' },
        }),
      }),
      el(
        'div',
        { class: 'field-grid' },
        field({
          label: '提案人',
          control: el(
            'select',
            { name: 'proposerId', onchange: set('proposerId'), dataset: { focusKey: 'topic-proposer' } },
            el('option', { value: '', selected: !draft.proposerId, text: '主席团' }),
            ctx.state.members
              .filter((member) => !member.banned)
              .map((member) =>
                el('option', {
                  value: member.id,
                  selected: draft.proposerId === member.id,
                  text: member.roleName,
                }),
              ),
          ),
        }),
        field({
          label: '法定人数',
          hint: '投票人数须达到该值，0 表示不设门槛。',
          control: el('input', {
            type: 'number',
            name: 'quorum',
            min: 0,
            max: ctx.state.conference?.attendanceCount || 999,
            step: 1,
            value: draft.quorum ?? '0',
            oninput: set('quorum'),
            dataset: { focusKey: 'topic-quorum' },
          }),
        }),
      ),
      el(
        'fieldset',
        { class: 'fieldset' },
        el('legend', { class: 'field-label', text: '表决规则' }),
        el(
          'div',
          { class: 'majority-grid' },
          ctx.state.rules.map((rule) =>
            el(
              'label',
              { class: `majority-option ${majority === rule.id ? 'is-selected' : ''}` },
              el('input', {
                type: 'radio',
                name: 'majority',
                value: rule.id,
                checked: majority === rule.id,
                onchange: set('majority'),
              }),
              el(
                'span',
                {},
                el('strong', { text: rule.label }),
                el('small', { text: rule.short }),
              ),
            ),
          ),
        ),
      ),
      el(
        'label',
        { class: 'check-row' },
        el('input', {
          type: 'checkbox',
          name: 'secret',
          checked: Boolean(draft.secret),
          onchange: (event) => ctx.setDraft('topic', 'secret', event.target.checked),
        }),
        el(
          'span',
          {},
          el('strong', { text: '无记名表决' }),
          el('small', { text: '不向主席台与议员端展示具体议员的选项，只公布汇总结果。' }),
        ),
      ),
    ),
    footer: el(
      'div',
      { class: 'modal-actions' },
      el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => ctx.actions.closeModal() }, '取消'),
      el(
        'button',
        { class: 'btn btn-primary', type: 'submit', form: 'add-topic-form', disabled: ctx.busy },
        icon('plus'),
        '提交议题',
      ),
    ),
  });
}

function startVoteModal(ctx) {
  const topic = ctx.state.topic;
  const draft = ctx.drafts.vote || {};
  const duration = draft.durationSec || '300';
  return modalShell({
    title: '发起表决',
    subtitle: 'CALL THE VOTE',
    onClose: () => ctx.actions.closeModal(),
    body: el(
      'form',
      {
        id: 'start-vote-form',
        class: 'stack-form',
        onsubmit: (event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          ctx.actions.startVote(Number(data.get('durationSec')));
        },
      },
      el(
        'div',
        { class: 'vote-call-summary' },
        el('span', { class: 'eyebrow', text: `议题 #${topic.serial}` }),
        el('h3', { text: topic.title }),
        el(
          'div',
          { class: 'meta-row' },
          metaChip('规则', topic.majorityLabel, 'ballot'),
          metaChip('出席', `${topic.eligible} 人`, 'users'),
          metaChip('法定人数', topic.quorum > 0 ? `${topic.quorum} 人` : '无门槛', 'shield'),
          metaChip('方式', topic.secret ? '无记名' : '记名', topic.secret ? 'lock' : 'eye'),
        ),
      ),
      el(
        'fieldset',
        { class: 'fieldset' },
        el('legend', { class: 'field-label', text: '投票时长' }),
        el(
          'div',
          { class: 'duration-grid' },
          [
            ['120', '2 分钟', '快速表决'],
            ['300', '5 分钟', '常规'],
            ['600', '10 分钟', '充分讨论'],
          ].map(([value, label, hint]) =>
            el(
              'label',
              { class: `duration-option ${duration === value ? 'is-selected' : ''}` },
              el('input', {
                type: 'radio',
                name: 'durationSec',
                value,
                checked: duration === value,
                onchange: (event) => ctx.setDraft('vote', 'durationSec', event.target.value),
              }),
              el('strong', { text: label }),
              el('small', { text: hint }),
            ),
          ),
        ),
      ),
      el(
        'div',
        { class: 'form-note form-note-warn' },
        icon('info'),
        el('span', {
          text:
            '表决开始后，出席名单将锁定；截止时系统自动计票并广播结果。主席台可在截止前手动结束。',
        }),
      ),
    ),
    footer: el(
      'div',
      { class: 'modal-actions' },
      el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => ctx.actions.closeModal() }, '取消'),
      el(
        'button',
        { class: 'btn btn-danger', type: 'submit', form: 'start-vote-form', disabled: ctx.busy },
        icon('ballot'),
        '开始投票',
      ),
    ),
  });
}

function confirmModal(ctx, { type, title, subtitle, text, confirmLabel, danger = false, onConfirm }) {
  return modalShell({
    title,
    subtitle,
    tone: danger ? 'danger' : '',
    onClose: () => ctx.actions.closeModal(),
    body: el('p', { class: 'confirm-text', text }),
    footer: el(
      'div',
      { class: 'modal-actions' },
      el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => ctx.actions.closeModal() }, '取消'),
      el(
        'button',
        {
          class: `btn ${danger ? 'btn-danger' : 'btn-primary'}`,
          type: 'button',
          disabled: ctx.busy,
          onclick: onConfirm,
        },
        icon(danger ? 'flag' : 'check'),
        confirmLabel,
      ),
    ),
  });
}

function modalFor(ctx) {
  const modal = ctx.ui.modal;
  if (!modal) return null;
  if (modal.type === 'start-session') return startSessionModal(ctx);
  if (modal.type === 'add-topic') return addTopicModal(ctx);
  if (modal.type === 'start-vote') return startVoteModal(ctx);
  if (modal.type === 'confirm-end-vote') {
    return confirmModal(ctx, {
      type: modal.type,
      title: '结束投票？',
      subtitle: 'CLOSE THE BALLOT',
      text: '确认后将立即停止接收投票、计算最终结果，并向全体议员广播。此操作不可撤销。',
      confirmLabel: '结束并广播',
      danger: true,
      onConfirm: () => ctx.actions.endVote(),
    });
  }
  if (modal.type === 'confirm-end-session') {
    return confirmModal(ctx, {
      type: modal.type,
      title: '结束本次会议？',
      subtitle: 'CLOSE THE SESSION',
      text: '尚未进入表决的议题将标记为“未审议”，会议记录随即归档。请确认当前没有进行中的表决。',
      confirmLabel: '结束会议',
      onConfirm: () => ctx.actions.endSession(),
    });
  }
  if (modal.type === 'confirm-kick') {
    return confirmModal(ctx, {
      type: modal.type,
      title: `移出 ${modal.member.roleName}？`,
      subtitle: 'REMOVE FROM THE CHAMBER',
      text: '该角色将立即失去访问权限，并在恢复前无法重新加入。历史投票与会议记录会保留。',
      confirmLabel: '移出房间',
      danger: true,
      onConfirm: () => ctx.actions.kickMember(modal.member.id),
    });
  }
  if (modal.type === 'confirm-withdraw') {
    return confirmModal(ctx, {
      type: modal.type,
      title: '撤回该议题？',
      subtitle: 'WITHDRAW THE ITEM',
      text: '议题将退出当前议程并标记为“已撤回”。它不会被删除，但仍会保留在记录中。',
      confirmLabel: '撤回议题',
      onConfirm: () => ctx.actions.withdrawTopic(modal.topic.id),
    });
  }
  if (modal.type === 'confirm-delete-topic') {
    return confirmModal(ctx, {
      type: modal.type,
      title: '删除待审议题？',
      subtitle: 'DELETE THE ITEM',
      text: `确认删除“${modal.topic.title}”？该议题尚未进入议程，删除后不会出现在历史记录中。`,
      confirmLabel: '删除议题',
      danger: true,
      onConfirm: () => ctx.actions.deleteTopic(modal.topic.id),
    });
  }
  return null;
}

export function renderAdmin(ctx) {
  return el(
    'div',
    { class: 'app-shell admin-shell' },
    topbar(ctx),
    tabbar(ctx),
    el('main', { class: 'app-main', id: 'main' }, tabPage(ctx)),
    modalFor(ctx),
  );
}
