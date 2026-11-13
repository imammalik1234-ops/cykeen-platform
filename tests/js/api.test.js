const { createApi } = require('../../frontend/api');
const response = (status, data) => ({ status, ok: status < 400, json: async () => data });

test('sends JSON, cookies and CSRF token', async () => {
  const fetcher = jest.fn().mockResolvedValue(response(201, { id: 1 }));
  const api = createApi(fetcher);
  api.setCsrf('csrf-test');
  await expect(api.request('/api/tasks', { method: 'POST', body: { title: 'A' } })).resolves.toEqual({ id: 1 });
  expect(fetcher).toHaveBeenCalledWith('/api/tasks', expect.objectContaining({
    credentials: 'same-origin', headers: expect.objectContaining({ 'X-CSRF-Token': 'csrf-test' }),
    body: '{"title":"A"}',
  }));
});
test('GET omits CSRF and body', async () => {
  const fetcher = jest.fn().mockResolvedValue(response(200, []));
  const api = createApi(fetcher);
  await api.request('/api/tasks');
  expect(fetcher.mock.calls[0][1].body).toBeUndefined();
  expect(fetcher.mock.calls[0][1].headers['X-CSRF-Token']).toBeUndefined();
});
test('204 does not try parsing JSON', async () => {
  const api = createApi(async () => ({ status: 204 }));
  await expect(api.request('/api/tasks/1', { method: 'DELETE' })).resolves.toBeNull();
});
test.each([
  [401, { detail: 'Sign in required' }, 'Sign in required'],
  [422, { detail: [{ msg: 'Invalid title' }] }, 'Invalid title'],
  [503, {}, 'Request failed (503)'],
])('surfaces safe errors %s', async (status, data, message) => {
  const api = createApi(async () => response(status, data));
  await expect(api.request('/api/tasks')).rejects.toThrow(message);
});
test('handles invalid JSON and network failure', async () => {
  const api = createApi(async () => ({ status: 500, ok: false, json: async () => { throw new Error(); } }));
  await expect(api.request('/api/tasks')).rejects.toThrow('Request failed');
  const offline = createApi(async () => { throw new Error(); });
  await expect(offline.request('/api/tasks')).rejects.toThrow('Cannot reach');
});
