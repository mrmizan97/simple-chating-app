/**
 * Users Tests — list users endpoint
 */
import request from 'supertest';
import {
  setupTestEnv, cleanupTestEnv, getApp, getToken, testUsers,
} from './helpers.js';

let app;

beforeAll(async () => {
  await setupTestEnv();
  app = getApp();
});

afterAll(async () => {
  await cleanupTestEnv();
});

describe('List Users', () => {
  test('returns users excluding self', async () => {
    const res = await request(app)
      .get('/api/auth/users')
      .set('Authorization', `Bearer ${getToken('alice')}`);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe(true);
    expect(Array.isArray(res.body.users)).toBe(true);

    const usernames = res.body.users.map((u) => u.username);
    expect(usernames).toContain(testUsers.bob.username);
    expect(usernames).toContain(testUsers.carol.username);
    expect(usernames).not.toContain(testUsers.alice.username);
  });

  test('each user has expected fields', async () => {
    const res = await request(app)
      .get('/api/auth/users')
      .set('Authorization', `Bearer ${getToken('alice')}`);
    const user = res.body.users[0];
    expect(user).toHaveProperty('id');
    expect(user).toHaveProperty('username');
    expect(user).toHaveProperty('email');
    expect(user).toHaveProperty('isOnline');
    expect(user).not.toHaveProperty('password');
  });

  test('reject without auth', async () => {
    const res = await request(app).get('/api/auth/users');
    expect(res.status).toBe(401);
  });

  test('different user sees different list', async () => {
    const res = await request(app)
      .get('/api/auth/users')
      .set('Authorization', `Bearer ${getToken('bob')}`);
    const usernames = res.body.users.map((u) => u.username);
    expect(usernames).toContain(testUsers.alice.username);
    expect(usernames).not.toContain(testUsers.bob.username);
  });
});
