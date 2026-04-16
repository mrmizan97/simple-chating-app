/**
 * Auth Tests — register, login, profile, token refresh, logout
 */
import request from 'supertest';
import {
  setupTestEnv, cleanupTestEnv, getApp, getToken, getUserData, testUsers,
} from './helpers.js';

let app;

beforeAll(async () => {
  await setupTestEnv();
  app = getApp();
});

afterAll(async () => {
  await cleanupTestEnv();
});

describe('Register', () => {
  test('reject duplicate email', async () => {
    const res = await request(app).post('/api/auth/register').send(testUsers.alice);
    expect(res.status).toBe(422);
  });

  test('reject duplicate username', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...testUsers.alice, email: 'unique@test.com' });
    expect(res.status).toBe(422);
  });

  test('reject missing fields', async () => {
    const res = await request(app).post('/api/auth/register').send({ email: 'x@test.com' });
    expect(res.status).toBe(422);
  });

  test('reject short password', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ username: 'shortpw', email: 'short@test.com', password: '123' });
    expect(res.status).toBe(422);
  });
});

describe('Login', () => {
  test('login with valid credentials', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: testUsers.alice.email, password: testUsers.alice.password });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe(true);
    expect(res.body.token).toBeDefined();
    expect(res.body.refreshToken).toBeDefined();
    expect(res.body.user.username).toBe(testUsers.alice.username);
  });

  test('reject wrong password', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: testUsers.alice.email, password: 'wrongpassword' });
    expect(res.status).toBe(401);
  });

  test('reject non-existent email', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@test.com', password: 'password123' });
    expect(res.status).toBe(401);
  });

  test('reject empty body', async () => {
    const res = await request(app).post('/api/auth/login').send({});
    expect([400, 422]).toContain(res.status);
  });
});

describe('Profile', () => {
  test('get profile with valid token', async () => {
    const res = await request(app)
      .get('/api/auth/profile')
      .set('Authorization', `Bearer ${getToken('alice')}`);
    expect(res.status).toBe(200);
    expect(res.body.user.username).toBe(testUsers.alice.username);
    expect(res.body.user.email).toBe(testUsers.alice.email);
  });

  test('reject without token', async () => {
    const res = await request(app).get('/api/auth/profile');
    expect(res.status).toBe(401);
  });

  test('reject invalid token', async () => {
    const res = await request(app)
      .get('/api/auth/profile')
      .set('Authorization', 'Bearer invalid-token');
    expect(res.status).toBe(401);
  });
});

describe('Token', () => {
  test('validate token', async () => {
    const res = await request(app)
      .get('/api/auth/validate')
      .set('Authorization', `Bearer ${getToken('alice')}`);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe(true);
  });

  test('refresh token', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: testUsers.alice.email, password: testUsers.alice.password });
    const res = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: loginRes.body.refreshToken });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeDefined();
  });

  test('reject refresh without token', async () => {
    const res = await request(app).post('/api/auth/refresh').send({});
    expect(res.status).toBe(400);
  });
});
