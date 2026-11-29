import { el, icon } from './util.js';

const dateFormatter = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
});
const shortDateFormatter = new Intl.DateTimeFormat('zh-CN', {
  month: 'long',
  day: 'numeric',
});
const timeFormatter = new Intl.DateTimeFormat('zh-CN', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export function fmtDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return dateFormatter.format(date);
}

export function fmtShortDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return shortDateFormatter.format(date);
}

export function fmtTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return timeFormatter.format(date);
}

export function fmtDateTime(value) {
  if (!value) return '—';
  return `${fmtDate(value)} ${fmtTime(value)}`;
}

export function fmtRelative(value) {
  if (!value) return '—';
  const diff = Date.now() - new Date(value).getTime();
  if (!Number.isFinite(diff)) return '—';
  if (diff < 45_000) return '刚刚';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  return fmtShortDate(value);
}

export function fmtDuration(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  if (total < 60) return `${total} 秒`;
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  if (!rest) return `${minutes} 分钟`;
  return `${minutes} 分 ${rest} 秒`;
}

export function fmtCountdown(endsAt, offset = 0) {
  const remaining = Math.max(0, new Date(endsAt).getTime() - (Date.now() + offset));
  const total = Math.ceil(remaining / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function pct(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.round(Math.min(1, Math.max(0, number)) * 100);
}

export function seal(size = 'md', tone = 'gold') {
  return el(
    'span',
    {
      class: `seal seal-${size} seal-${tone}`,
      attrs: { 'aria-hidden': 'true' },
    },
    el('span', { class: 'seal-ring seal-ring-outer' }),
    el('span', { class: 'seal-ring seal-ring-inner' }),
    el('span', { class: 'seal-glyph', text: '议' }),
  );
}

export function brand({ compact = false, role = null, tone = 'light' } = {}) {
  return el(
    'div',
    { class: `brand brand-${tone} ${compact ? 'brand-compact' : ''}` },
    seal(compact ? 'sm' : 'md', tone === 'dark' ? 'gold' : 'ink'),
    el(
      'div',
      { class: 'brand-text' },
      el(
        'div',
        { class: 'brand-name' },
        '议事厅',
        role ? el('span', { class: 'brand-role', text: role }) : null,
      ),
      compact ? null : el('div', { class: 'brand-sub', text: 'PARLIAMENT CHAMBER' }),
    ),
  );
}

export function connectionPill(connected) {
  return el(
    'span',
    { class: `connection ${connected ? 'is-online' : 'is-offline'}` },
    el('span', { class: 'connection-dot' }),
    connected ? '实时连接' : '正在重连',
  );
}

export function avatar(person, size = 42) {
  const name = person?.roleName || person?.name || '议员';
  return el(
    'span',
    {
      class: 'avatar',
      style: {
        '--avatar-size': `${size}px`,
        '--avatar-color': person?.color || '#75603c',
      },
      attrs: { 'aria-hidden': 'true' },
    },
    person?.initials || Array.from(name).slice(0, 2).join(''),
  );
}

const STATUS_TONE = {
  queued: 'muted',
  current: 'amber',
  voting: 'live',
  passed: 'green',
  rejected: 'red',
  invalid: 'slate',
  withdrawn: 'muted',
  deferred: 'muted',
  open: 'live',
  closed: 'muted',
};

export function statusPill(status, label) {
  return el(
    'span',
    { class: `status-pill tone-${STATUS_TONE[status] || 'muted'}` },
    status === 'voting' ? el('span', { class: 'status-live-dot' }) : null,
    label || status,
  );
}

export function outcomeLabel(outcome) {
  return (
    {
      passed: '通过',
      rejected: '否决',
      invalid: '表决无效',
    }[outcome] || outcome
  );
}

export function resultStamp(result) {
  const outcome = result?.outcome || 'invalid';
  return el(
    'span',
    { class: `result-stamp stamp-${outcome}` },
    icon(outcome === 'passed' ? 'check' : outcome === 'rejected' ? 'x' : 'info'),
    outcomeLabel(outcome),
  );
}

export function emptyState({ iconName = 'info', title, text, action = null, compact = false }) {
  return el(
    'div',
    { class: `empty-state ${compact ? 'empty-compact' : ''}` },
    el('span', { class: 'empty-icon' }, icon(iconName)),
    el('h3', { text: title }),
    text ? el('p', { text }) : null,
    action,
  );
}

export function stat(value, label, tone = '') {
  return el(
    'div',
    { class: `stat ${tone ? `stat-${tone}` : ''}` },
    el('span', { class: 'stat-value', text: String(value) }),
    el('span', { class: 'stat-label', text: label }),
  );
}

export function metaChip(label, value, iconName = null) {
  return el(
    'span',
    { class: 'meta-chip' },
    iconName ? icon(iconName, 'meta-chip-icon') : null,
    el('span', { class: 'meta-chip-label', text: label }),
    el('strong', { text: value }),
  );
}

export function resultBars(result) {
  const eligible = Math.max(1, Number(result.eligible) || 0);
  const rows = [
    ['for', '赞成', result.for, 'bar-for'],
    ['against', '反对', result.against, 'bar-against'],
    ['abstain', '弃权', result.abstain, 'bar-abstain'],
  ];
  return el(
    'div',
    { class: 'tally-bars' },
    rows.map(([key, label, count, className]) =>
      el(
        'div',
        { class: `tally-row ${key}` },
        el(
          'div',
          { class: 'tally-row-head' },
          el('span', { class: 'tally-label', text: label }),
          el('span', { class: 'tally-count', text: String(count ?? 0) }),
        ),
        el(
          'div',
          { class: 'tally-track', attrs: { role: 'presentation' } },
          el('span', {
            class: `tally-fill ${className}`,
            style: { width: `${pct((count || 0) / eligible)}%` },
          }),
        ),
      ),
    ),
  );
}

export function resultSummary(result, { compact = false, showDetail = true } = {}) {
  if (!result) return null;
  const quorumText =
    result.quorum > 0
      ? `法定人数 ${result.quorum} 人 · ${result.quorumMet ? '已达标' : '未达标'}`
      : '无法定人数门槛';
  return el(
    'div',
    { class: `result-summary outcome-${result.outcome} ${compact ? 'result-compact' : ''}` },
    el(
      'div',
      { class: 'result-summary-head' },
      resultStamp(result),
      el('span', {
        class: 'result-summary-note',
        text: result.passed ? '议案获得通过' : result.outcome === 'invalid' ? '本次表决无效' : '议案未获通过',
      }),
    ),
    resultBars(result),
    showDetail && result.detail ? el('p', { class: 'result-detail', text: result.detail }) : null,
    el(
      'div',
      { class: 'result-facts' },
      el('span', { text: `出席 ${result.eligible} 人` }),
      el('span', { text: `投票 ${result.cast} 人` }),
      el('span', { text: `投票率 ${pct(result.turnout)}%` }),
      el('span', { text: quorumText }),
      el('span', { text: result.majorityLabel || '' }),
    ),
  );
}

export function ruleNote(rule) {
  if (!rule) return null;
  return el(
    'p',
    { class: 'form-hint rule-note' },
    icon('info'),
    el('span', { text: rule.description || rule.short || '' }),
  );
}

export function modalShell({ title, subtitle, body, footer, onClose, wide = false, tone = '' }) {
  const panel = el(
    'div',
    {
      class: `modal-panel ${wide ? 'modal-wide' : ''} ${tone ? `modal-${tone}` : ''}`,
      attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      onclick: (event) => event.stopPropagation(),
    },
    el(
      'header',
      { class: 'modal-head' },
      el(
        'div',
        {},
        subtitle ? el('span', { class: 'eyebrow', text: subtitle }) : null,
        el('h2', { text: title }),
      ),
      el(
        'button',
        { class: 'icon-btn modal-close', type: 'button', onclick: onClose, attrs: { 'aria-label': '关闭' } },
        icon('x'),
      ),
    ),
    el('div', { class: 'modal-body' }, body),
    footer ? el('footer', { class: 'modal-footer' }, footer) : null,
  );
  return el(
    'div',
    {
      class: 'modal-backdrop',
      onclick: onClose,
      onkeydown: (event) => {
        if (event.key === 'Escape') onClose();
      },
    },
    panel,
  );
}

export function historySessionCard(session, { open = false, admin = false } = {}) {
  const decided = (session.topics || []).filter((topic) => topic.result);
  const passed = decided.filter((topic) => topic.result.outcome === 'passed').length;
  return el(
    'details',
    { class: 'history-session', open },
    el(
      'summary',
      { class: 'history-summary' },
      el(
        'div',
        { class: 'history-summary-main' },
        el('span', { class: 'history-number', text: `第 ${session.number} 届` }),
        el('h3', { text: session.title }),
        el('span', {
          class: 'history-date',
          text: `${fmtDateTime(session.startedAt)}${session.endedAt ? ` — ${fmtTime(session.endedAt)}` : ''}`,
        }),
      ),
      el(
        'div',
        { class: 'history-summary-stats' },
        el('span', { text: `出席 ${session.attendanceCount} 人` }),
        el('span', { text: `议题 ${session.topics.length} 项` }),
        decided.length ? el('span', { class: 'history-pass', text: `通过 ${passed} 项` }) : null,
      ),
      el('span', { class: 'history-chevron' }, icon('chevronDown')),
    ),
    el(
      'div',
      { class: 'history-body' },
      session.topics.length
        ? session.topics.map((topic) =>
            el(
              'div',
              { class: 'history-topic' },
              el(
                'div',
                { class: 'history-topic-head' },
                el('span', { class: 'history-topic-serial', text: `#${topic.serial}` }),
                el('span', { class: 'history-topic-title', text: topic.title }),
                statusPill(topic.status, topic.statusLabel),
              ),
              topic.result
                ? el(
                    'div',
                    { class: 'history-topic-result' },
                    el('span', { text: `赞成 ${topic.result.for}` }),
                    el('span', { text: `反对 ${topic.result.against}` }),
                    el('span', { text: `弃权 ${topic.result.abstain}` }),
                    el('span', { text: `投票率 ${pct(topic.result.turnout)}%` }),
                    el('strong', {
                      class: `outcome-text outcome-${topic.result.outcome}`,
                      text: outcomeLabel(topic.result.outcome),
                    }),
                  )
                : el('span', { class: 'history-topic-note', text: '未进入表决' }),
            ),
          )
        : el('p', { class: 'history-empty', text: '本次会议没有登记议题。' }),
    ),
  );
}

export function field({ label, hint, control, required = false, className = '' }) {
  return el(
    'label',
    { class: `field ${className}` },
    el(
      'span',
      { class: 'field-label' },
      label,
      required ? el('span', { class: 'required', text: ' *' }) : null,
    ),
    control,
    hint ? el('span', { class: 'field-hint', text: hint }) : null,
  );
}

export function passwordInput({ name, value = '', placeholder = '', autocomplete = 'current-password', oninput, focusKey }) {
  const input = el('input', {
    type: 'password',
    name,
    value,
    placeholder,
    required: true,
    autocomplete,
    minlength: name === 'adminPassword' || name === 'confirmAdmin' ? 8 : 6,
    maxlength: 128,
    dataset: focusKey ? { focusKey } : {},
  });
  if (oninput) input.addEventListener('input', oninput);
  const wrap = el(
    'div',
    { class: 'password-wrap' },
    input,
    el(
      'button',
      {
        type: 'button',
        class: 'password-toggle',
        attrs: { 'aria-label': '显示或隐藏密码', tabindex: '-1' },
        onclick: () => {
          input.type = input.type === 'password' ? 'text' : 'password';
        },
      },
      icon('eye'),
    ),
  );
  return { input, wrap };
}

export function passwordField(options) {
  const { wrap } = passwordInput(options);
  return field({
    label: options.label,
    hint: options.hint,
    control: wrap,
    required: options.required !== false,
    className: options.className,
  });
}

export function toastNode(message, tone = 'info') {
  return el(
    'div',
    { class: `toast toast-${tone}`, attrs: { role: 'status' } },
    icon(tone === 'error' ? 'x' : tone === 'success' ? 'check' : 'info'),
    el('span', { text: message }),
  );
}

export function sectionHeading(eyebrow, title, aside = null) {
  return el(
    'div',
    { class: 'section-heading' },
    el(
      'div',
      {},
      eyebrow ? el('span', { class: 'eyebrow', text: eyebrow }) : null,
      el('h2', { text: title }),
    ),
    aside,
  );
}

export function sessionStatusText(conference) {
  return conference ? '会议进行中' : '休会中';
}
