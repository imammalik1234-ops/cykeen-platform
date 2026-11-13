/** Same-origin JSON API client. The HttpOnly session cookie stays browser-managed. */
function createApi(fetcher = (...args) => fetch(...args)) {
  let csrfToken = '';
  return {
    setCsrf(token) { csrfToken = token || ''; },
    async request(path, { method = 'GET', body } = {}) {
      const headers = { Accept: 'application/json' };
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (method !== 'GET' && csrfToken) headers['X-CSRF-Token'] = csrfToken;
      let response;
      try {
        response = await fetcher(path, {
          method, headers, credentials: 'same-origin',
          ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        });
      } catch {
        throw new Error('Cannot reach the server. Check your connection and try again.');
      }
      if (response.status === 204) return null;
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const message = Array.isArray(data.detail)
          ? data.detail.map(item => item.msg).join('; ')
          : data.detail || `Request failed (${response.status}). Please try again.`;
        const error = new Error(message);
        error.status = response.status;
        throw error;
      }
      return data;
    },
  };
}
if (typeof module !== 'undefined') module.exports = { createApi };
