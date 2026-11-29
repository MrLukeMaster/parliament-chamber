import { api, ApiError } from './api.js';
import { el, icon } from './util.js';
import {
  fmtCountdown,
  fmtDateTime,
  modalShell,
  resultStamp,
  resultSummary,
  toastNode,
} from './components.js';
import { renderLanding, renderAdminAccess, renderMemberLogin } from './auth.js';
import { renderAdmin } from './admin.js';
import { renderMember } from './member.js';

const root = document.getElementById('app');
const toastRoot = document.getElementById('toasts');

const ctx = {
  bootstrap: null,
  role: null,
  route: 'loading',
  state: null,
  connected: false,
  busy: false,
  ui: {
    tab: 'agenda',
    memberTab: 'chamber',
    modal: null,
    formError: null,
    voteSelection: null,
    voteTopicId: null,
    historyOpen: null,
    resetScroll: false,
  },
  drafts: {},
  actions: {},
};

let eventSource = null;
let lastSeenResultKey = null;
let lastAnnouncementId = null;
let serverOffset = 0;
let renderQueued = false;
let booted = false;
let reconnectProbe = null;
let lastRenderedRoute = null;

function escapeSelector(value) {
  if (window.CSS && typeof window.CSS.escape === 'function') return window.CSS.escape(value);
  return String(value).replace(/["\\]/g, '\\$&');
}

function toast(message, tone = 'info', timeout = 4200) {
  if (!toastRoot) return;
  const node = toastNode(message, tone);
  toastRoot.append(node);
  while (toastRoot.children.length > 3) toastRoot.firstElementChild.remove();
  window.setTimeout(() => {
    node.classList.add('is-leaving');
    window.setTimeout(() => node.remove(), 260);
  }, timeout);
}

function setBootSplash() {
  root.replaceChildren(
    el(
      'div',
      { class: 'boot-splash' },
      el('span', { class: 'boot-seal' }, '议'),
      el('span', { class: 'eyebrow', text: 'PARLIAMENT CHAMBER' }),
      el('p', { class: 'boot-text', text: '正在打开议事厅…' }),
    ),
  );
}

function bootError(error) {
  root.replaceChildren(
    el(
      'div',
      { class: 'boot-error' },
      el('span', { class: 'boot-seal' }, '议'),
      el('h1', { text: '无法打开议事厅' }),
      el('p', { text: error?.message || '服务器没有响应。' }),
      el(
        'button',
        {
          class: 'btn btn-primary',
          type: 'button',
          onclick: () => window.location.reload(),
        },
        icon('refresh'),
        '重新加载',
      ),
    ),
  );
}

function hashTarget() {
  const hash = window.location.hash.replace(/^#\/?/, '').toLowerCase();
  if (hash === 'admin') return 'admin';
  if (hash === 'member') return 'member';
  return null;
}

function setHash(target, replace = false) {
  const hash = target === 'landing' ? '#/' : `#${target}`;
  if (window.location.hash === hash) return;
  if (replace) {
    window.history.replaceState(null, '', hash);
  } else {
    window.history.pushState(null, '', hash);
  }
}

function closeSSE() {
  if (reconnectProbe) {
    window.clearTimeout(reconnectProbe);
    reconnectProbe = null;
  }
  if (eventSource) {
    eventSource.close();
    eventSource = null;
  }
  ctx.connected = false;
}

function closeStreamAndClearState() {
  closeSSE();
  ctx.state = null;
  ctx.role = null;
  ctx.ui.modal = null;
  ctx.ui.voteSelection = null;
  ctx.ui.voteTopicId = null;
  lastSeenResultKey = null;
  lastAnnouncementId = null;
}

function captureViewState() {
  const active = document.activeElement;
  const focusKey = active && active.dataset ? active.dataset.focusKey : null;
  let selection = null;
  if (active && typeof active.selectionStart === 'number') {
    selection = [active.selectionStart, active.selectionEnd];
  }
  return {
    focusKey,
    selection,
    scrollY: window.scrollY,
    scrolls: [...document.querySelectorAll('[data-scroll-key]')].map((node) => ({
      key: node.dataset.scrollKey,
      top: node.scrollTop,
    })),
  };
}

function restoreViewState(saved) {
  if (saved.scrolls.length) {
    for (const item of saved.scrolls) {
      const node = document.querySelector(`[data-scroll-key="${escapeSelector(item.key)}"]`);
      if (node) node.scrollTop = item.top;
    }
  }
  window.scrollTo(0, saved.scrollY);
  let target = null;
  if (saved.focusKey) {
    target = document.querySelector(`[data-focus-key="${escapeSelector(saved.focusKey)}"]`);
  }
  if (!target) target = document.querySelector('[autofocus]');
  if (target && typeof target.focus === 'function') {
    target.focus({ preventScroll: true });
    if (saved.selection && typeof target.setSelectionRange === 'function') {
      try {
        target.setSelectionRange(saved.selection[0], saved.selection[1]);
      } catch {
        // Some input types do not support selection ranges.
      }
    }
  }
}

function resultKey(state) {
  return state?.lastResult ? `${state.lastResult.topicId}:${state.lastResult.decidedAt}` : null;
}

function applyState(next, { initial = false } = {}) {
  if (!next) return;
  const previous = ctx.state;
  const nextResultKey = resultKey(next);
  const nextAnnouncement = next.announcements?.[0]?.id || null;
  if (!initial && previous) {
    if (nextResultKey && nextResultKey !== lastSeenResultKey) {
      if (ctx.role === 'member' || !ctx.ui.modal) {
        // The modal itself is the announcement. Avoid stacking a toast on top
        // of it, especially on mobile where it would cover the footer actions.
        ctx.ui.modal = { type: 'result' };
      } else {
        toast('主席台已广播表决结果。', 'success', 5000);
      }
    }
    if (nextAnnouncement && nextAnnouncement !== lastAnnouncementId) {
      const notice = next.announcements[0];
      if (notice.kind !== 'result') {
        toast(`主席台通知：${notice.text}`, 'info', 6000);
      }
    }
  }
  lastSeenResultKey = nextResultKey;
  lastAnnouncementId = nextAnnouncement;
  serverOffset = new Date(next.serverTime).getTime() - Date.now();
  ctx.state = next;
  ctx.connected = true;
  const topicId = next.topic?.id || null;
  if (ctx.ui.voteTopicId !== topicId) {
    ctx.ui.voteTopicId = topicId;
    ctx.ui.voteSelection = next.topic?.myVote || null;
  } else if (!ctx.ui.voteSelection && next.topic?.myVote) {
    ctx.ui.voteSelection = next.topic.myVote;
  }
  if (next.room?.name) {
    ctx.bootstrap = {
      ...(ctx.bootstrap || {}),
      roomName: next.room.name,
      configured: true,
      sessionOpen: Boolean(next.conference),
    };
  }
  scheduleRender();
}

function connect(role) {
  closeSSE();
  if (!role) return;
  try {
    const source = new EventSource(`/api/events?view=${role}`);
    eventSource = source;
    source.addEventListener('open', () => {
      ctx.connected = true;
      scheduleRender();
    });
    source.addEventListener('state', (event) => {
      try {
        applyState(JSON.parse(event.data));
      } catch (error) {
        console.error('无法解析服务器状态', error);
      }
    });
    source.addEventListener('kicked', () => {
      handleKicked();
    });
    source.addEventListener('error', () => {
      ctx.connected = false;
      scheduleRender();
      if (!reconnectProbe) {
        reconnectProbe = window.setTimeout(async () => {
          reconnectProbe = null;
          if (!ctx.role) return;
          try {
            await refreshState();
          } catch (error) {
            if (error instanceof ApiError && error.status === 401) {
              routeToAuth('会话已失效，请重新加入。');
            }
          }
        }, 3200);
      }
    });
  } catch (error) {
    console.error(error);
    ctx.connected = false;
  }
}

function handleKicked() {
  closeSSE();
  closeStreamAndClearState();
  ctx.route = 'member-auth';
  ctx.ui.formError = null;
  setHash('member');
  toast('你已被主席台移出房间。', 'error', 6000);
  scheduleRender();
}

async function refreshState() {
  if (!ctx.role) return;
  const data = ctx.role === 'admin' ? await api.adminState() : await api.memberState();
  applyState(data);
}

async function loadBootstrap() {
  ctx.bootstrap = await api.bootstrap();
  return ctx.bootstrap;
}

function routeToAuth(message) {
  const wasMember = ctx.role === 'member';
  closeSSE();
  ctx.state = null;
  ctx.role = null;
  ctx.ui.modal = null;
  ctx.ui.formError = null;
  ctx.ui.voteSelection = null;
  ctx.route = wasMember ? 'member-auth' : 'admin-auth';
  if (message) toast(message, 'error');
  scheduleRender();
}

async function openAdminArea() {
  closeSSE();
  ctx.ui.modal = null;
  ctx.ui.formError = null;
  if (!ctx.bootstrap) await loadBootstrap();
  if (!ctx.bootstrap.configured) {
    ctx.role = null;
    ctx.state = null;
    ctx.route = 'admin-auth';
    scheduleRender();
    return;
  }
  try {
    const state = await api.adminState();
    ctx.role = 'admin';
    ctx.state = null;
    ctx.route = 'admin';
    ctx.ui.tab = 'agenda';
    window.localStorage.setItem('pc.lastRole', 'admin');
    applyState(state, { initial: true });
    connect('admin');
    scheduleRender();
  } catch (error) {
    ctx.role = null;
    ctx.state = null;
    ctx.route = 'admin-auth';
    if (error instanceof ApiError && error.status !== 401) {
      toast(error.message, 'error');
    }
    scheduleRender();
  }
}

async function openMemberArea() {
  closeSSE();
  ctx.ui.modal = null;
  ctx.ui.formError = null;
  ctx.ui.voteSelection = null;
  if (!ctx.bootstrap) await loadBootstrap();
  if (!ctx.bootstrap.configured) {
    ctx.route = 'landing';
    setHash('landing', true);
    toast('议会尚未初始化，请等待主席台完成设置。', 'info');
    scheduleRender();
    return;
  }
  try {
    const state = await api.memberState();
    ctx.role = 'member';
    ctx.state = null;
    ctx.route = 'member';
    ctx.ui.memberTab = 'chamber';
    window.localStorage.setItem('pc.lastRole', 'member');
    applyState(state, { initial: true });
    connect('member');
    scheduleRender();
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) {
      toast('你已被移出房间，请联系主席台。', 'error');
    }
    ctx.role = null;
    ctx.state = null;
    ctx.route = 'member-auth';
    scheduleRender();
  }
}

async function openLandingOrLast() {
  const hash = hashTarget();
  if (hash === 'admin') return openAdminArea();
  if (hash === 'member') return openMemberArea();
  const lastRole = window.localStorage.getItem('pc.lastRole');
  if (lastRole === 'admin') return openAdminArea();
  if (lastRole === 'member') return openMemberArea();
  ctx.route = 'landing';
  scheduleRender();
}

async function boot() {
  setBootSplash();
  try {
    await loadBootstrap();
    await openLandingOrLast();
  } catch (error) {
    bootError(error);
  }
}

function navigate(target) {
  if (target === 'landing') {
    closeStreamAndClearState();
    ctx.ui.formError = null;
    ctx.route = 'landing';
    setHash('landing');
    scheduleRender();
    return;
  }
  setHash(target);
  if (target === 'admin') {
    openAdminArea();
  } else if (target === 'member') {
    openMemberArea();
  }
}

function handleHashChange() {
  const target = hashTarget();
  if (target === 'admin') {
    openAdminArea();
  } else if (target === 'member') {
    openMemberArea();
  } else {
    ctx.route = 'landing';
    closeSSE();
    ctx.state = null;
    ctx.role = null;
    ctx.ui.modal = null;
    ctx.ui.formError = null;
    scheduleRender();
  }
}

function render() {
  if (renderQueued) return;
  renderQueued = true;
  // A microtask keeps rendering responsive even when the browser tab is in the
  // background, where requestAnimationFrame may be throttled or paused.
  queueMicrotask(() => {
    renderQueued = false;
    doRender();
  });
}

function scheduleRender() {
  render();
}

function doRender() {
  if (ctx.route === 'loading') return;
  const saved = captureViewState();
  if (ctx.route !== lastRenderedRoute || ctx.ui.resetScroll) {
    saved.scrollY = 0;
    saved.scrolls = [];
    saved.focusKey = null;
    saved.selection = null;
    ctx.ui.resetScroll = false;
  }
  lastRenderedRoute = ctx.route;
  let view = null;
  if (ctx.route === 'landing' || !ctx.bootstrap) {
    view = renderLanding(ctx);
  } else if (ctx.route === 'admin-auth') {
    view = renderAdminAccess(ctx);
  } else if (ctx.route === 'member-auth') {
    view = renderMemberLogin(ctx);
  } else if (ctx.route === 'admin') {
    view = ctx.state ? renderAdmin(ctx) : null;
  } else if (ctx.route === 'member') {
    view = ctx.state ? renderMember(ctx) : null;
  }
  if (!view) {
    view = el(
      'div',
      { class: 'boot-splash' },
      el('span', { class: 'boot-seal' }, '议'),
      el('p', { class: 'boot-text', text: '正在同步议会状态…' }),
    );
  }
  const fragment = document.createDocumentFragment();
  fragment.append(view);
  if (ctx.state && ctx.ui.modal?.type === 'result') {
    fragment.append(renderResultModal());
  }
  root.replaceChildren(fragment);
  restoreViewState(saved);
  document.title =
    ctx.route === 'admin'
      ? `主席台 · ${ctx.state?.room?.name || '议事厅'}`
      : ctx.route === 'member'
        ? `${ctx.state?.me?.roleName || '议员'} · 议事厅`
        : '议事厅 · Parliament Chamber';
}

function renderResultModal() {
  const result = ctx.state?.lastResult;
  if (!result) return null;
  return modalShell({
    title: result.passed ? '议案获得通过' : result.outcome === 'invalid' ? '本次表决无效' : '议案未获通过',
    subtitle: 'RESULT BROADCAST · 结果广播',
    tone: 'result-modal',
    wide: true,
    onClose: () => closeModal(),
    body: el(
      'div',
      { class: 'result-modal-body' },
      el(
        'div',
        { class: `result-hero-banner outcome-${result.outcome}` },
        resultStamp(result),
        el('span', { class: 'eyebrow', text: `议题 #${result.serial}` }),
        el('h3', { text: result.title }),
        el('p', {
          text: result.passed
            ? '主席台已向全体议员广播本议题的表决结果。'
            : result.outcome === 'invalid'
              ? '本次表决因未达到法定人数而无效，结果已向全体议员广播。'
              : '本议题未获通过，结果已向全体议员广播。',
        }),
      ),
      resultSummary(result),
      el(
        'div',
        { class: 'broadcast-stamp' },
        icon('bell'),
        el('span', { text: `广播于 ${fmtDateTime(result.decidedAt)}` }),
      ),
    ),
    footer: el(
      'div',
      { class: 'modal-actions' },
      el(
        'button',
        {
          class: 'btn btn-ghost',
          type: 'button',
          onclick: () => {
            if (ctx.role === 'admin') ctx.ui.tab = 'history';
            else ctx.ui.memberTab = 'history';
            ctx.ui.resetScroll = true;
            closeModal();
          },
        },
        icon('history'),
        '查看记录',
      ),
      el(
        'button',
        { class: 'btn btn-primary', type: 'button', onclick: () => closeModal() },
        icon('check'),
        '继续会议',
      ),
    ),
  });
}

function openModal(modal) {
  ctx.ui.formError = null;
  ctx.ui.modal = modal;
  if (modal.type === 'add-topic' && !ctx.drafts.topic) {
    ctx.drafts.topic = { majority: 'simple', quorum: '0', secret: false };
  }
  if (modal.type === 'start-vote' && !ctx.drafts.vote) {
    ctx.drafts.vote = { durationSec: '300' };
  }
  if (modal.type === 'start-session' && ctx.drafts.sessionTitle === undefined) {
    ctx.drafts.sessionTitle = `第 ${ctx.state?.nextSessionNumber || 1} 届会议`;
  }
  render();
}

function closeModal() {
  ctx.ui.modal = null;
  ctx.ui.formError = null;
  render();
}

function setDraft(key, field, value) {
  if (field === null || field === undefined) {
    ctx.drafts[key] = value;
    return;
  }
  if (!ctx.drafts[key] || typeof ctx.drafts[key] !== 'object') ctx.drafts[key] = {};
  ctx.drafts[key][field] = value;
}

ctx.setDraft = setDraft;

function showFormError(message) {
  ctx.ui.formError = message;
  const isAuth = ctx.route === 'admin-auth' || ctx.route === 'member-auth';
  if (!isAuth) toast(message, 'error');
  render();
}

function apiError(error) {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      if (ctx.role === 'admin') {
        closeSSE();
        ctx.state = null;
        ctx.role = null;
        ctx.route = 'admin-auth';
        ctx.ui.formError = '会话已失效，请重新登录。';
        toast('会话已失效，请重新登录。', 'error');
        render();
        return;
      }
      if (ctx.role === 'member') {
        closeSSE();
        ctx.state = null;
        ctx.role = null;
        ctx.route = 'member-auth';
        ctx.ui.formError = '会话已失效，请重新加入。';
        toast('会话已失效，请重新加入。', 'error');
        render();
        return;
      }
    }
    if (error.status === 403 && error.code === 'banned') {
      handleKicked();
      return;
    }
    ctx.ui.formError = error.message;
    toast(error.message, 'error', 5600);
    render();
    return;
  }
  console.error(error);
  toast('操作没有完成，请稍后重试。', 'error');
}

async function withBusy(task) {
  if (ctx.busy) return;
  ctx.busy = true;
  ctx.ui.formError = null;
  render();
  try {
    await task();
  } catch (error) {
    apiError(error);
  } finally {
    ctx.busy = false;
    render();
  }
}

function makeRoomPassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = new Uint8Array(10);
  window.crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => alphabet[byte % alphabet.length]).join('');
}

const actions = {
  navigate,
  setTab(tab) {
    ctx.ui.tab = tab;
    ctx.ui.resetScroll = true;
    render();
  },
  setMemberTab(tab) {
    ctx.ui.memberTab = tab;
    ctx.ui.resetScroll = true;
    render();
  },
  rerender() {
    render();
  },
  openModal,
  closeModal,
  setDraft,
  showFormError,

  async adminLogin(password) {
    await withBusy(async () => {
      ctx.ui.formError = null;
      try {
        await api.adminLogin(password);
      } catch (error) {
        ctx.busy = false;
        ctx.ui.formError = error.message;
        render();
        toast(error.message, 'error');
        return;
      }
      window.localStorage.setItem('pc.lastRole', 'admin');
      await loadBootstrap();
      await openAdminArea();
      toast('欢迎回到主席台。', 'success');
    });
  },

  async setup(data) {
    const roomName = String(data.roomName || '').trim();
    const adminPassword = String(data.adminPassword || '');
    const roomPassword = String(data.roomPassword || '');
    if (roomName.length < 2) return showFormError('房间名称至少需要 2 个字符。');
    if (adminPassword.length < 8) return showFormError('管理密码至少需要 8 位。');
    if (adminPassword !== String(data.confirmAdmin || '')) {
      return showFormError('两次输入的管理密码不一致。');
    }
    if (roomPassword.length < 6) return showFormError('房间口令至少需要 6 位。');
    if (roomPassword !== String(data.confirmRoom || '')) {
      return showFormError('两次输入的房间口令不一致。');
    }
    if (ctx.bootstrap?.setupCodeRequired && !String(data.setupCode || '').trim()) {
      return showFormError('请输入服务器日志中的初始化代码。');
    }
    await withBusy(async () => {
      ctx.ui.formError = null;
      try {
        await api.setup({
          roomName,
          adminPassword,
          roomPassword,
          setupCode: String(data.setupCode || '').trim(),
        });
      } catch (error) {
        ctx.busy = false;
        ctx.ui.formError = error.message;
        render();
        toast(error.message, 'error');
        return;
      }
      ctx.drafts.setup = {};
      window.localStorage.setItem('pc.lastRole', 'admin');
      await loadBootstrap();
      await openAdminArea();
      toast('议会初始化完成。现在可以开始第一届会议。', 'success', 6000);
    });
  },

  async memberJoin(roleName, password) {
    await withBusy(async () => {
      ctx.ui.formError = null;
      try {
        await api.memberJoin(roleName, password);
      } catch (error) {
        ctx.busy = false;
        ctx.ui.formError = error.message;
        render();
        toast(error.message, 'error');
        return;
      }
      ctx.drafts.member = {};
      window.localStorage.setItem('pc.lastRole', 'member');
      await loadBootstrap();
      await openMemberArea();
      toast('已加入议事厅。', 'success');
    });
  },

  async logout() {
    const role = ctx.role;
    closeSSE();
    try {
      if (role === 'admin') await api.adminLogout();
      if (role === 'member') await api.memberLogout();
    } catch {
      // Clear the local session even if the network request fails.
    }
    closeStreamAndClearState();
    window.localStorage.removeItem('pc.lastRole');
    ctx.route = 'landing';
    setHash('landing', true);
    await loadBootstrap().catch(() => {});
    toast(role === 'admin' ? '已退出主席台。' : '已退出房间。', 'info');
    render();
  },

  generateRoomPassword() {
    const password = makeRoomPassword();
    setDraft('setup', 'roomPassword', password);
    setDraft('setup', 'confirmRoom', password);
    toast('已生成随机房间口令，请记录后转交议员。', 'success');
    render();
  },

  selectVote(choice) {
    ctx.ui.voteSelection = choice;
    render();
  },

  async castVote(choice) {
    if (!choice) return;
    await withBusy(async () => {
      await api.vote(choice);
      await refreshState();
      toast('投票已记录。', 'success');
    });
  },

  async speak() {
    await withBusy(async () => {
      await api.speak();
      await refreshState();
      toast('已登记发言，请等待主席台示意。', 'success');
    });
  },

  async unspeak() {
    await withBusy(async () => {
      await api.unspeak();
      await refreshState();
      toast('已取消发言登记。', 'info');
    });
  },

  async startSession(title) {
    await withBusy(async () => {
      await api.startSession(String(title || '').trim());
      ctx.drafts.sessionTitle = undefined;
      ctx.ui.modal = null;
      await refreshState();
      toast('会议已开始，出席议员已记录。', 'success');
    });
  },

  async endSession() {
    await withBusy(async () => {
      await api.endSession();
      ctx.ui.modal = null;
      await refreshState();
      toast('会议已结束并归档。', 'success');
    });
  },

  async createTopic(payload) {
    await withBusy(async () => {
      await api.createTopic(payload);
      ctx.drafts.topic = {};
      ctx.ui.modal = null;
      await refreshState();
      toast('议题已提交。', 'success');
    });
  },

  async setCurrentTopic(id) {
    await withBusy(async () => {
      await api.setCurrentTopic(id);
      await refreshState();
      toast('已列入当前议程。', 'success');
    });
  },

  async deleteTopic(id) {
    await withBusy(async () => {
      await api.deleteTopic(id);
      ctx.ui.modal = null;
      await refreshState();
      toast('议题已删除。', 'info');
    });
  },

  async withdrawTopic(id) {
    await withBusy(async () => {
      await api.withdrawTopic(id);
      ctx.ui.modal = null;
      await refreshState();
      toast('议题已撤回。', 'info');
    });
  },

  async startVote(durationSec) {
    await withBusy(async () => {
      await api.startVote({ durationSec });
      ctx.drafts.vote = {};
      ctx.ui.modal = null;
      await refreshState();
      toast('表决已开始，议员端已同步。', 'success');
    });
  },

  async endVote() {
    await withBusy(async () => {
      // Clear the confirmation dialog before the API call. The live result
      // event may arrive while the request is in flight; clearing afterwards
      // would close the result modal that the event just opened.
      ctx.ui.modal = null;
      await api.endVote();
      await refreshState();
    });
  },

  async extendVote(seconds = 60) {
    await withBusy(async () => {
      await api.extendVote(seconds);
      await refreshState();
      toast(`表决已延长 ${seconds} 秒。`, 'info');
    });
  },

  async advanceTopic() {
    const next = ctx.state?.queue?.[0];
    if (!next) return;
    await actions.setCurrentTopic(next.id);
  },

  async nextSpeaker() {
    await withBusy(async () => {
      await api.nextSpeaker();
      await refreshState();
    });
  },

  async clearSpeakers() {
    await withBusy(async () => {
      await api.clearSpeakers();
      await refreshState();
      toast('发言队列已清空。', 'info');
    });
  },

  async announce(text) {
    const value = String(text || '').trim();
    if (!value) {
      toast('请输入通知内容。', 'error');
      return;
    }
    await withBusy(async () => {
      await api.announce(value);
      ctx.drafts.announcement = '';
      await refreshState();
      toast('通知已广播。', 'success');
    });
  },

  async kickMember(id) {
    await withBusy(async () => {
      await api.kickMember(id);
      ctx.ui.modal = null;
      await refreshState();
      toast('该议员已被移出房间。', 'success');
    });
  },

  async unbanMember(id) {
    await withBusy(async () => {
      await api.unbanMember(id);
      await refreshState();
      toast('已恢复该角色的加入权限。', 'success');
    });
  },

  async saveRoomSettings(payload) {
    await withBusy(async () => {
      await api.saveSettings(payload);
      ctx.drafts.roomSettings = {};
      await loadBootstrap().catch(() => {});
      await refreshState();
      toast('房间信息已保存。', 'success');
    });
  },

  async saveRoomPassword(password) {
    await withBusy(async () => {
      await api.saveSettings({ roomPassword: password });
      ctx.drafts.roomPasswordForm = {};
      await refreshState();
      toast('房间口令已重设。请将新口令转交议员。', 'success', 5200);
    });
  },

  async saveAdminPassword(currentPassword, adminPassword) {
    await withBusy(async () => {
      const data = await api.saveSettings({ currentPassword, adminPassword });
      ctx.drafts.adminPasswordForm = {};
      await refreshState();
      toast(
        data.adminPasswordChanged ? '管理密码已更新，其他主席台会话已失效。' : '设置已保存。',
        'success',
        5200,
      );
    });
  },
};

ctx.actions = actions;

function tickCountdowns() {
  const nodes = document.querySelectorAll('[data-countdown]');
  for (const node of nodes) {
    const endsAt = node.dataset.countdown;
    if (!endsAt) continue;
    const remaining = new Date(endsAt).getTime() - (Date.now() + serverOffset);
    node.textContent = fmtCountdown(endsAt, serverOffset);
    node.classList.toggle('is-urgent', remaining > 0 && remaining <= 60_000);
    node.classList.toggle('is-over', remaining <= 0);
  }
}

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && ctx.ui.modal) {
    closeModal();
  }
});

window.addEventListener('hashchange', () => {
  if (!booted) return;
  handleHashChange();
});

window.setInterval(tickCountdowns, 500);
window.setInterval(() => {
  if (ctx.route === 'admin' || ctx.route === 'member') tickCountdowns();
}, 1000);

booted = true;
boot();
