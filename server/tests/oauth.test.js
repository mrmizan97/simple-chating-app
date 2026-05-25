/**
 * OAuth — exercises only the parts we own: the provider-discovery endpoint
 * and the start endpoints' graceful failure when credentials aren't
 * configured. The actual provider callback flow can't be unit-tested
 * without mocking Google/GitHub, so it's covered by the Playwright spec.
 */
import request from 'supertest';
import { setupTestEnv, cleanupTestEnv, getApp } from './helpers.js';

let app;

beforeAll(async () => {
  await setupTestEnv();
  app = getApp();
});

afterAll(async () => {
  await cleanupTestEnv();
});

describe('OAuth provider discovery', () => {
  test('GET /api/auth/oauth/providers reports both flags', async () => {
    const res = await request(app).get('/api/auth/oauth/providers');
    expect(res.status).toBe(200);
    expect(typeof res.body.google).toBe('boolean');
    expect(typeof res.body.github).toBe('boolean');
  });
});

describe('OAuth start endpoints (degrade gracefully)', () => {
  test('Google start either redirects or 503s when unconfigured', async () => {
    const res = await request(app).get('/api/auth/oauth/google').redirects(0);
    // Configured -> 302 to accounts.google.com. Unconfigured -> 503.
    expect([302, 503]).toContain(res.status);
    if (res.status === 302) {
      expect(res.headers.location).toMatch(/^https:\/\/accounts\.google\.com/);
    }
  });

  test('GitHub start either redirects or 503s when unconfigured', async () => {
    const res = await request(app).get('/api/auth/oauth/github').redirects(0);
    expect([302, 503]).toContain(res.status);
    if (res.status === 302) {
      expect(res.headers.location).toMatch(/^https:\/\/github\.com\/login\/oauth/);
    }
  });

  test('Google callback rejects bad state (CSRF guard)', async () => {
    const res = await request(app)
      .get('/api/auth/oauth/google/callback')
      .query({ code: 'abc', state: 'not-real-state' });
    expect(res.status).toBe(400);
  });

  test('GitHub callback rejects bad state (CSRF guard)', async () => {
    const res = await request(app)
      .get('/api/auth/oauth/github/callback')
      .query({ code: 'abc', state: 'not-real-state' });
    expect(res.status).toBe(400);
  });
});
