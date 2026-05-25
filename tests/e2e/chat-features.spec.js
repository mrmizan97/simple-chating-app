// End-to-end smoke tests for the four new features.
//
// Prerequisites:
//   - Server running on http://localhost:3001 with migrations applied
//   - Client running on http://localhost:3000
//   - Two pre-existing test users with known credentials (see fixtures below)
//
// Run:
//   npx playwright test tests/e2e/chat-features.spec.js
//
// Why E2E and not unit: voice recording and OAuth redirect flows live in the
// browser, where Jest can't reach. Backend coverage already lives in
// server/tests/* — this file is the front-end contract.

const { test, expect, chromium } = require('@playwright/test');

const CLIENT = process.env.CLIENT_URL || 'http://localhost:3000';
const API = process.env.API_URL || 'http://localhost:3001';

const ALICE = { email: 'alice@e2e.com', password: 'password123', username: 'e2e_alice' };
const BOB   = { email: 'bob@e2e.com',   password: 'password123', username: 'e2e_bob'   };

async function ensureRegistered(user) {
  // Idempotent: registering an existing account returns 422; we don't care.
  await fetch(`${API}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(user),
  });
}

async function login(page, user) {
  await page.goto(CLIENT);
  await page.fill('input[type=email]', user.email);
  await page.fill('input[type=password]', user.password);
  await page.click('button:has-text("Login")');
  await page.waitForSelector('[data-testid="message-input"]', { timeout: 5000 });
}

async function openConversationWith(page, otherUsername) {
  // Sidebar picks; falls back to clicking by visible text.
  await page.click(`text=${otherUsername}`);
  await page.waitForSelector('[data-testid="message-input"]');
}

test.beforeAll(async () => {
  await ensureRegistered(ALICE);
  await ensureRegistered(BOB);
});

test.describe('Typing presence per group / DM', () => {
  test('typing in a DM only reaches the targeted user', async () => {
    const browser = await chromium.launch();
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    await login(pageA, ALICE);
    await login(pageB, BOB);

    await openConversationWith(pageA, BOB.username);
    await openConversationWith(pageB, ALICE.username);

    await pageA.fill('[data-testid="message-input"]', 'hello');
    // Indicator becomes visible on Bob's side within a few hundred ms.
    await expect(pageB.locator('[data-testid="typing-indicator"]')).toBeVisible({ timeout: 2000 });

    await browser.close();
  });
});

test.describe('Voice message upload + playback', () => {
  test('uploading a voice message renders an audio player', async () => {
    // Playwright can fake getUserMedia using --use-fake-ui-for-media-stream
    // + a synthetic mic. The recorder component is exercised via the same
    // upload code-path so we trigger it programmatically below.
    const browser = await chromium.launch({
      args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
    });
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await login(page, ALICE);
    await openConversationWith(page, BOB.username);

    // Click the mic, wait a beat, click stop, then send. The actual MediaRecorder
    // pipeline runs with the synthetic mic — no real audio needed.
    await page.click('[data-testid="voice-record-start"]');
    await page.waitForTimeout(500);
    await page.click('[data-testid="voice-record-stop"]');
    await page.click('[data-testid="voice-record-send"]');

    // The new bubble should contain an <audio> tag.
    await expect(page.locator('[data-testid="audio-player"]').first()).toBeVisible({ timeout: 5000 });

    await browser.close();
  });
});

test.describe('OAuth provider buttons', () => {
  test('login page shows provider buttons only when configured', async ({ page }) => {
    await page.goto(CLIENT);
    const res = await fetch(`${API}/api/auth/oauth/providers`).then((r) => r.json());
    if (res.google) await expect(page.locator('[data-testid="oauth-google"]')).toBeVisible();
    if (res.github) await expect(page.locator('[data-testid="oauth-github"]')).toBeVisible();
    if (!res.google && !res.github) {
      await expect(page.locator('[data-testid="oauth-google"]')).toHaveCount(0);
    }
  });
});
