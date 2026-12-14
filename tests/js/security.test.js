const { renderTask } = require('../../frontend/render.js');

test('legacy task rendering treats markup, template syntax and prototype keys as data', () => {
  const payload = '<img src=x onerror="window.phase8aExecuted=true">{{7*7}}';
  const task = JSON.parse('{"id":1,"status":"todo","__proto__":{"role":"admin"},"constructor":{"prototype":{"phase8a":true}}}');
  Object.assign(task, { title: payload, description: payload, created_at: '2026-11-14T00:00:00Z' });
  const item = renderTask(document, task, [], jest.fn(), jest.fn());
  document.body.append(item);
  expect(item.querySelector('h3').textContent).toBe(payload);
  expect(item.querySelector('img')).toBeNull();
  expect(Object.prototype.phase8a).toBeUndefined();
  expect(Object.prototype.role).toBeUndefined();
  expect(window.phase8aExecuted).toBeUndefined();
});
