export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export async function request(path, options = {}) {
  const method = options.method || 'GET';
  const headers = {
    'X-Requested-With': 'ParliamentClient',
    ...(options.headers || {}),
  };
  let body;
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }
  let response;
  try {
    response = await fetch(path, {
      method,
      headers,
      body,
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    throw new ApiError('无法连接服务器，请检查网络后重试。', 0, 'network');
  }
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok) {
    throw new ApiError(
      (data && data.error) || `请求失败（${response.status}）`,
      response.status,
      data && data.code,
    );
  }
  return data;
}

export const api = {
  bootstrap: () => request('/api/bootstrap'),
  adminState: () => request('/api/admin/state'),
  memberState: () => request('/api/member/state'),
  adminLogin: (password) =>
    request('/api/admin/login', { method: 'POST', body: { password } }),
  setup: (payload) =>
    request('/api/admin/setup', { method: 'POST', body: payload }),
  adminLogout: () => request('/api/admin/logout', { method: 'POST', body: {} }),
  memberJoin: (roleName, password) =>
    request('/api/member/join', { method: 'POST', body: { roleName, password } }),
  memberLogout: () => request('/api/member/logout', { method: 'POST', body: {} }),
  startSession: (title) =>
    request('/api/admin/session/start', { method: 'POST', body: { title } }),
  endSession: () =>
    request('/api/admin/session/end', { method: 'POST', body: {} }),
  createTopic: (payload) =>
    request('/api/admin/topics', { method: 'POST', body: payload }),
  updateTopic: (id, payload) =>
    request(`/api/admin/topics/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: payload,
    }),
  deleteTopic: (id) =>
    request(`/api/admin/topics/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      body: {},
    }),
  setCurrentTopic: (id) =>
    request(`/api/admin/topics/${encodeURIComponent(id)}/current`, {
      method: 'POST',
      body: {},
    }),
  withdrawTopic: (id) =>
    request(`/api/admin/topics/${encodeURIComponent(id)}/withdraw`, {
      method: 'POST',
      body: {},
    }),
  startVote: (payload) =>
    request('/api/admin/vote/start', { method: 'POST', body: payload }),
  endVote: () => request('/api/admin/vote/end', { method: 'POST', body: {} }),
  extendVote: (seconds) =>
    request('/api/admin/vote/extend', { method: 'POST', body: { seconds } }),
  nextSpeaker: () =>
    request('/api/admin/speakers/next', { method: 'POST', body: {} }),
  clearSpeakers: () =>
    request('/api/admin/speakers/clear', { method: 'POST', body: {} }),
  announce: (text) =>
    request('/api/admin/announcements', { method: 'POST', body: { text } }),
  kickMember: (id) =>
    request(`/api/admin/members/${encodeURIComponent(id)}/kick`, {
      method: 'POST',
      body: {},
    }),
  unbanMember: (id) =>
    request(`/api/admin/members/${encodeURIComponent(id)}/unban`, {
      method: 'POST',
      body: {},
    }),
  saveSettings: (payload) =>
    request('/api/admin/settings', { method: 'PATCH', body: payload }),
  vote: (choice) =>
    request('/api/member/vote', { method: 'POST', body: { choice } }),
  speak: () => request('/api/member/speak', { method: 'POST', body: {} }),
  unspeak: () => request('/api/member/speak', { method: 'DELETE', body: {} }),
};
