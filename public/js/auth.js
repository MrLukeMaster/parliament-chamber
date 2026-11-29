import { el, icon } from './util.js';
import {
  brand,
  field,
  passwordField,
  seal,
  statusPill,
  connectionPill,
} from './components.js';

function feature(iconName, title, text) {
  return el(
    'div',
    { class: 'feature' },
    el('span', { class: 'feature-icon' }, icon(iconName)),
    el(
      'div',
      {},
      el('strong', { text: title }),
      el('span', { text }),
    ),
  );
}

export function renderLanding(ctx) {
  const { bootstrap } = ctx;
  const configured = Boolean(bootstrap?.configured);
  const sessionOpen = Boolean(bootstrap?.sessionOpen);
  return el(
    'div',
    { class: 'landing' },
    el('div', { class: 'landing-glow landing-glow-a' }),
    el('div', { class: 'landing-glow landing-glow-b' }),
    el(
      'header',
      { class: 'landing-nav' },
      brand({ tone: 'light' }),
      el(
        'div',
        { class: 'landing-nav-meta' },
        bootstrap?.devMode
          ? el('span', { class: 'dev-badge', text: '本地调试' })
          : null,
        el(
          'span',
          { class: `landing-live ${sessionOpen ? 'is-live' : ''}` },
          el('span', { class: 'landing-live-dot' }),
          sessionOpen ? '会议进行中' : '议会休会中',
        ),
        el('span', { class: 'landing-online', text: `${bootstrap?.onlineCount || 0} 人在线` }),
      ),
    ),
    el(
      'main',
      { class: 'landing-main', id: 'main' },
      el(
        'section',
        { class: 'landing-copy' },
        el(
          'p',
          { class: 'eyebrow landing-eyebrow' },
          el('span', { class: 'eyebrow-rule' }),
          'A CHAMBER FOR DELIBERATION',
        ),
        el(
          'h1',
          { class: 'landing-title' },
          '让每一次',
          el('br'),
          el('em', { text: '表决' }),
          '都有迹可循。',
        ),
        el('p', {
          class: 'landing-lead',
          text:
            '为模拟议会打造的实时工作台。分配议题、登记发言、举行表决，并在结果广播后自动将会议与议员档案归档。',
        }),
        el(
          'div',
          { class: 'feature-row' },
          feature('list', '议题分配', '从待审到当前议程'),
          feature('ballot', '实时表决', '多设备同步计票'),
          feature('history', '历史归档', '记录与数据导出'),
        ),
        el(
          'div',
          { class: 'landing-footnote' },
          icon('shield'),
          el('span', {
            text: '房间口令经哈希保存 · 表决结果由主席台统一广播 · 支持手机与电脑同时参与',
          }),
        ),
      ),
      el(
        'section',
        { class: 'entrance-panel', attrs: { 'aria-label': '选择入口' } },
        el(
          'div',
          { class: 'entrance-panel-head' },
          el('span', { class: 'eyebrow', text: 'CHOOSE YOUR SEAT' }),
          el('h2', { text: '进入议事厅' }),
          el('p', {
            text: configured
              ? `当前房间：${bootstrap.roomName}`
              : '议会尚未初始化。请先由主持人设置房间与管理密码。',
          }),
        ),
        el(
          'button',
          {
            class: 'entrance-card entrance-member',
            type: 'button',
            disabled: !configured || bootstrap.joinOpen === false,
            onclick: () => ctx.actions.navigate('member'),
          },
          el(
            'span',
            { class: 'entrance-icon member-icon' },
            icon('users'),
          ),
          el(
            'span',
            { class: 'entrance-content' },
            el('span', { class: 'entrance-kicker', text: 'MEMBER' }),
            el('strong', { text: '议员入口' }),
            el('span', {
              text: !configured
                ? '等待主席台完成初始化后开放。'
                : bootstrap.joinOpen === false
                  ? '房间当前暂停加入，请联系主持人。'
                  : '输入角色名与房间口令，加入本次会议。',
            }),
          ),
          el('span', { class: 'entrance-arrow' }, icon('arrowRight')),
        ),
        el(
          'button',
          {
            class: 'entrance-card entrance-admin',
            type: 'button',
            onclick: () => ctx.actions.navigate('admin'),
          },
          el(
            'span',
            { class: 'entrance-icon admin-icon' },
            icon('gavel'),
          ),
          el(
            'span',
            { class: 'entrance-content' },
            el('span', { class: 'entrance-kicker', text: 'PRESIDING OFFICER' }),
            el('strong', { text: configured ? '主席台入口' : '初始化主席台' }),
            el('span', {
              text: configured
                ? '管理议程、主持表决并广播结果。'
                : '设置管理密码、房间口令与会议名称。',
            }),
          ),
          el('span', { class: 'entrance-arrow' }, icon('arrowRight')),
        ),
        el(
          'div',
          { class: 'entrance-footer' },
          el('span', { class: 'entrance-status' },
            statusPill(sessionOpen ? 'open' : 'closed', sessionOpen ? '会议进行中' : '休会中'),
          ),
          el('span', { text: '实时同步 · 无需安装' }),
        ),
      ),
    ),
    el(
      'footer',
      { class: 'landing-footer' },
      el('span', { text: '议事厅 · Parliament Chamber' }),
      el('span', { text: 'Deliberation, recorded.' }),
    ),
  );
}

function authVisual(ctx, { step, title, quote }) {
  const { bootstrap } = ctx;
  return el(
    'aside',
    { class: 'auth-visual' },
    brand({ tone: 'light' }),
    el(
      'div',
      { class: 'auth-visual-body' },
      el('span', { class: 'eyebrow', text: step }),
      el('h2', { text: title }),
      el('blockquote', { text: quote }),
      el(
        'div',
        { class: 'auth-room-card' },
        el('span', { class: 'auth-room-label', text: '当前房间' }),
        el('strong', { text: bootstrap?.roomName || '议事厅' }),
        el(
          'div',
          { class: 'auth-room-meta' },
          statusPill(
            bootstrap?.sessionOpen ? 'open' : 'closed',
            bootstrap?.sessionOpen ? '会议进行中' : '休会中',
          ),
          el('span', { text: `${bootstrap?.onlineCount || 0} 人在线` }),
        ),
      ),
    ),
    el(
      'div',
      { class: 'auth-visual-foot' },
      seal('lg', 'gold'),
      el('span', {
        text: '秩序源于程序，决议始于倾听。',
      }),
    ),
  );
}

function authHeader(ctx, { eyebrow, title, text, back = '返回入口' }) {
  return el(
    'div',
    { class: 'auth-header' },
    el(
      'button',
      {
        type: 'button',
        class: 'text-btn auth-back',
        onclick: () => ctx.actions.navigate('landing'),
      },
      icon('arrowLeft'),
      back,
    ),
    el('span', { class: 'eyebrow', text: eyebrow }),
    el('h1', { text: title }),
    text ? el('p', { class: 'auth-intro', text }) : null,
  );
}

function authError(message) {
  if (!message) return null;
  return el(
    'div',
    { class: 'form-alert', attrs: { role: 'alert' } },
    icon('info'),
    el('span', { text: message }),
  );
}

function authFoot(ctx) {
  return el(
    'div',
    { class: 'auth-footer-line' },
    connectionPill(true),
    el('span', { text: '安全连接 · 会话 12 小时' }),
  );
}

export function renderAdminAccess(ctx) {
  return ctx.bootstrap?.configured ? renderAdminLogin(ctx) : renderSetup(ctx);
}

export function renderAdminLogin(ctx) {
  const busy = ctx.busy;
  const form = el(
    'form',
    {
      class: 'auth-form',
      onsubmit: (event) => {
        event.preventDefault();
        const data = Object.fromEntries(new FormData(event.currentTarget));
        ctx.actions.adminLogin(data.password);
      },
    },
    field({
      label: '管理密码',
      control: el('input', {
        type: 'password',
        name: 'password',
        required: true,
        autocomplete: 'current-password',
        placeholder: '输入主席台管理密码',
        autofocus: true,
        dataset: { focusKey: 'admin-password' },
      }),
    }),
    authError(ctx.ui.formError),
    el(
      'button',
      { class: 'btn btn-primary btn-full', type: 'submit', disabled: busy },
      busy ? el('span', { class: 'btn-spinner' }) : icon('gavel'),
      busy ? '正在验证…' : '进入主席台',
    ),
    el(
      'p',
      { class: 'auth-small' },
      '仅主持人持有管理密码。议员请从',
      el(
        'button',
        {
          type: 'button',
          class: 'inline-link',
          onclick: () => ctx.actions.navigate('member'),
        },
        '议员入口',
      ),
      '加入。',
    ),
  );
  return el(
    'div',
    { class: 'auth-page' },
    authVisual(ctx, {
      step: 'PRESIDING OFFICER',
      title: '主持一场有序、透明的会议。',
      quote:
        '“议事程序不是束缚，而是让每一种立场都被听见的容器。”',
    }),
    el(
      'main',
      { class: 'auth-main', id: 'main' },
      el(
        'div',
        { class: 'auth-card' },
        authHeader(ctx, {
          eyebrow: 'SIGN IN · 主席台',
          title: '回到主席台',
          text: `管理「${ctx.bootstrap.roomName}」的议程与表决。`,
        }),
        form,
        authFoot(ctx),
      ),
    ),
  );
}

export function renderSetup(ctx) {
  const busy = ctx.busy;
  const draft = ctx.drafts.setup || {};
  const set = (field) => (event) => ctx.setDraft('setup', field, event.target.value);
  const requiredCode = Boolean(ctx.bootstrap?.setupCodeRequired);
  const hint = ctx.bootstrap?.setupCodeHint;
  const form = el(
    'form',
    {
      class: 'auth-form setup-form',
      onsubmit: (event) => {
        event.preventDefault();
        const data = Object.fromEntries(new FormData(event.currentTarget));
        ctx.actions.setup(data);
      },
    },
    field({
      label: '议会名称',
      hint: '显示在议员端与会议记录中。',
      control: el('input', {
        type: 'text',
        name: 'roomName',
        value: draft.roomName ?? '第一议会厅',
        maxlength: 40,
        required: true,
        placeholder: '例如：第一议会厅',
        oninput: set('roomName'),
        dataset: { focusKey: 'setup-room' },
      }),
    }),
    el(
      'div',
      { class: 'field-grid' },
      passwordField({
        label: '管理密码',
        name: 'adminPassword',
        hint: '至少 8 位，仅用于进入主席台。',
        value: draft.adminPassword || '',
        autocomplete: 'new-password',
        oninput: set('adminPassword'),
        focusKey: 'setup-admin-pass',
      }),
      passwordField({
        label: '确认管理密码',
        name: 'confirmAdmin',
        value: draft.confirmAdmin || '',
        autocomplete: 'new-password',
        oninput: set('confirmAdmin'),
      }),
    ),
    el(
      'div',
      { class: 'field-grid' },
      passwordField({
        label: '房间口令',
        name: 'roomPassword',
        hint: '至少 6 位，议员凭此加入。',
        value: draft.roomPassword || '',
        autocomplete: 'new-password',
        oninput: set('roomPassword'),
      }),
      passwordField({
        label: '确认房间口令',
        name: 'confirmRoom',
        value: draft.confirmRoom || '',
        autocomplete: 'new-password',
        oninput: set('confirmRoom'),
      }),
    ),
    el(
      'div',
      { class: 'setup-actions' },
      el(
        'button',
        {
          type: 'button',
          class: 'text-btn',
          onclick: () => ctx.actions.generateRoomPassword(),
        },
        icon('key'),
        '生成随机房间口令',
      ),
      el('span', { class: 'form-hint', text: '口令只保存哈希，之后无法查看，请妥善转交议员。' }),
    ),
    requiredCode
      ? field({
          label: '初始化代码',
          hint: hint
            ? `本机初始化代码：${hint}`
            : '部署在公网时，请查看服务器启动日志中的 6 位代码。',
          control: el('input', {
            type: 'text',
            name: 'setupCode',
            value: draft.setupCode || '',
            inputmode: 'numeric',
            maxlength: 12,
            required: true,
            placeholder: '服务器日志中的初始化代码',
            oninput: set('setupCode'),
          }),
        })
      : el(
          'div',
          { class: 'setup-local-note' },
          icon('shield'),
          el('span', { text: '检测到本机访问，初始化无需额外代码。' }),
        ),
    authError(ctx.ui.formError),
    el(
      'button',
      { class: 'btn btn-primary btn-full', type: 'submit', disabled: busy },
      busy ? el('span', { class: 'btn-spinner' }) : icon('spark'),
      busy ? '正在建立议会…' : '完成初始化并进入主席台',
    ),
  );
  return el(
    'div',
    { class: 'auth-page' },
    authVisual(ctx, {
      step: 'FOUNDING THE CHAMBER',
      title: '先立程序，再议大事。',
      quote:
        '“一座议事厅的第一次决定，决定了此后每一次决定如何被作出。”',
    }),
    el(
      'main',
      { class: 'auth-main', id: 'main' },
      el(
        'div',
        { class: 'auth-card auth-card-wide' },
        authHeader(ctx, {
          eyebrow: 'INITIALIZE · 初始化',
          title: '建立你的议事厅',
          text: '设置主席台管理密码与议员共用的房间口令。完成后即可开始第一届会议。',
          back: '返回入口',
        }),
        form,
        authFoot(ctx),
      ),
    ),
  );
}

export function renderMemberLogin(ctx) {
  const busy = ctx.busy;
  const draft = ctx.drafts.member || {};
  const set = (field) => (event) => ctx.setDraft('member', field, event.target.value);
  const joinClosed = ctx.bootstrap?.joinOpen === false;
  const form = el(
    'form',
    {
      class: 'auth-form',
      onsubmit: (event) => {
        event.preventDefault();
        const data = Object.fromEntries(new FormData(event.currentTarget));
        ctx.actions.memberJoin(data.roleName, data.password);
      },
    },
    joinClosed
      ? el(
          'div',
          { class: 'form-alert form-alert-warn' },
          icon('lock'),
          el('span', { text: '房间当前暂停加入，请联系主持人开放入口。' }),
        )
      : null,
    field({
      label: '角色名',
      hint: '使用真实姓名或议会角色名。同名加入会恢复原有议员档案。',
      control: el('input', {
        type: 'text',
        name: 'roleName',
        value: draft.roleName || '',
        required: true,
        maxlength: 24,
        minlength: 2,
        autocomplete: 'nickname',
        placeholder: '例如：林知远',
        autofocus: true,
        oninput: set('roleName'),
        dataset: { focusKey: 'member-name' },
      }),
    }),
    field({
      label: '房间口令',
      control: el('input', {
        type: 'password',
        name: 'password',
        required: true,
        autocomplete: 'current-password',
        placeholder: '由主持人提供的房间口令',
        oninput: set('password'),
        dataset: { focusKey: 'member-pass' },
      }),
    }),
    authError(ctx.ui.formError),
    el(
      'button',
      { class: 'btn btn-primary btn-full', type: 'submit', disabled: busy || joinClosed },
      busy ? el('span', { class: 'btn-spinner' }) : icon('door'),
      busy ? '正在进入…' : '加入会议房间',
    ),
    el(
      'p',
      { class: 'auth-small' },
      '进入后，主席台将在议员列表中看到你的角色名。',
    ),
  );
  return el(
    'div',
    { class: 'auth-page' },
    authVisual(ctx, {
      step: 'MEMBER ENTRANCE',
      title: '入席，发声，表决。',
      quote:
        '“每一位议员的名字，都应当与他的立场一起被记录。”',
    }),
    el(
      'main',
      { class: 'auth-main', id: 'main' },
      el(
        'div',
        { class: 'auth-card' },
        authHeader(ctx, {
          eyebrow: 'JOIN THE CHAMBER',
          title: '加入议事厅',
          text: `你正在加入「${ctx.bootstrap?.roomName || '议事厅'}」${
            ctx.bootstrap?.sessionOpen ? '，本次会议正在进行。' : '，会议尚未开始。'
          }`,
        }),
        form,
        el(
          'div',
          { class: 'auth-room-summary' },
          el('span', { class: 'auth-room-summary-label', text: '房间状态' }),
          statusPill(
            ctx.bootstrap?.sessionOpen ? 'open' : 'closed',
            ctx.bootstrap?.sessionOpen ? '会议进行中' : '休会中',
          ),
          el('span', { class: 'auth-room-summary-dot' }),
          el('span', { text: `${ctx.bootstrap?.onlineCount || 0} 人在线` }),
        ),
        authFoot(ctx),
      ),
    ),
  );
}
