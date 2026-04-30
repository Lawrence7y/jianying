import { test, expect, _electron as electron } from '@playwright/test';

test.describe('App Smoke Tests', () => {
  test('app launches', async () => {
    const app = await electron.launch({ args: ['.'] });
    const window = await app.firstWindow();
    await expect(window).toBeTruthy();
    await app.close();
  });

  test('welcome page shows', async () => {
    const app = await electron.launch({ args: ['.'] });
    const window = await app.firstWindow();
    await window.waitForLoadState('domcontentloaded');
    const body = await window.locator('body').textContent();
    expect(body).toBeTruthy();
    await app.close();
  });
});
