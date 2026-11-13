const { test, expect } = require('@playwright/test');
const fs = require('node:fs');

test('team planning, board controls, assignment, comments, history and global filters', async ({ page, browser }) => {
  test.skip(!process.env.ACCEPTANCE_DEMO_FILE, 'Run the browser harness with --seed-demo.');
  const accounts = JSON.parse(fs.readFileSync(process.env.ACCEPTANCE_DEMO_FILE, 'utf8'));
  const admin = accounts.find(account => account.role === 'admin');
  const member = accounts.find(account => account.role === 'user');
  async function signIn(page, account) {
    await page.goto('/');
    await page.locator('#email').fill(account.email);
    await page.locator('#password').fill(account.password);
    await page.locator('#auth-submit').click();
    await expect(page.locator('#workspace-view')).toBeVisible();
    await expect(page.locator('#tasks-panel')).toHaveAttribute('aria-busy', 'false');
  }
  await signIn(page, admin);
  await expect(page.locator('#demo-banner')).toBeVisible();
  await expect(page.locator('#status-chart meter')).toHaveCount(4);
  expect(Number(await page.locator('#total-count').textContent())).toBeGreaterThanOrEqual(12);
  await page.locator('#nav-team').click();
  await expect(page.locator('#team-list')).toContainText(member.email);
  await page.locator('#nav-board').click();
  await expect(page.locator('.board-column')).toHaveCount(4);
  await page.locator('#new-task').click();
  await page.locator('#task-title').fill('Team acceptance milestone');
  await page.locator('#task-priority').selectOption('critical');
  await page.locator('#task-due-date').fill('2026-01-01');
  await page.locator('#task-assignee').selectOption({ label: member.email });
  await page.locator('#task-category').selectOption({ label: 'Engineering' });
  await page.locator('#save-task').click();
  const card = page.locator('.task-item').filter({ hasText: 'Team acceptance milestone' });
  await expect(card).toContainText('critical');
  await expect(card).toContainText('Overdue');
  await card.getByLabel('Status for Team acceptance milestone').selectOption('review');
  await expect(page.locator('.board-column.review')).toContainText('Team acceptance milestone');
  for (const width of [1280, 800, 375]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `evidence/upgrade-board-${width}.png`, fullPage: true });
  }
  await page.locator('#priority-filter').selectOption('critical');
  await page.locator('#assignee-filter').selectOption({ label: member.email });
  await page.locator('#search').fill('Team acceptance milestone');
  await page.locator('#apply-filters').click();
  await expect(page.locator('.task-item')).toHaveCount(1);
  await card.getByRole('button', { name: 'View discussion for Team acceptance milestone' }).click();
  await expect(page.locator('#activity-list')).toContainText('Assigned to');
  await expect(page.locator('#activity-list')).toContainText('review');
  await page.locator('#comment-body').fill('Ready for the supervisor review.');
  await page.locator('#post-comment').click();
  await expect(page.locator('#comment-list')).toContainText('Ready for the supervisor review.');
  await page.locator('#close-editor').click();
  const context = await browser.newContext({ baseURL: process.env.ACCEPTANCE_BASE_URL });
  try {
    const memberPage = await context.newPage();
    await signIn(memberPage, member);
    await expect(memberPage.locator('#nav-team')).toBeHidden();
    const assigned = memberPage.locator('.task-item').filter({ hasText: 'Team acceptance milestone' });
    await expect(assigned).toBeVisible();
    await expect(assigned.locator('.delete')).toHaveCount(0);
    await assigned.getByLabel('Status for Team acceptance milestone').selectOption('done');
    await expect(assigned).toContainText('Completed');
    await expect(assigned).not.toContainText('Overdue');
    await assigned.getByRole('button', { name: 'View discussion for Team acceptance milestone' }).click();
    await expect(memberPage.locator('#save-task')).toBeHidden();
    await expect(memberPage.locator('#comment-list')).toContainText('Ready for the supervisor review.');
    await memberPage.locator('#comment-body').fill('Completed the assigned work.');
    await memberPage.locator('#post-comment').click();
    await expect(memberPage.locator('#comment-list')).toContainText('Completed the assigned work.');
  } finally { await context.close(); }
});
