/**
 * Groups Tests — create, list, show, add/remove members
 */
import request from 'supertest';
import {
  setupTestEnv, cleanupTestEnv, getApp, getToken, getUserData,
} from './helpers.js';

let app, groupId;

beforeAll(async () => {
  await setupTestEnv();
  app = getApp();
});

afterAll(async () => {
  await cleanupTestEnv();
});

describe('Create Group', () => {
  test('create group with members', async () => {
    const res = await request(app)
      .post('/api/auth/groups')
      .set('Authorization', `Bearer ${getToken('alice')}`)
      .send({
        name: 'Test Group',
        description: 'A test group',
        memberIds: [getUserData('bob').id],
      });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe(true);
    expect(res.body.group.name).toBe('Test Group');
    groupId = res.body.group.id;
  });

  test('create group without members', async () => {
    const res = await request(app)
      .post('/api/auth/groups')
      .set('Authorization', `Bearer ${getToken('alice')}`)
      .send({ name: 'Solo Group' });
    expect(res.status).toBe(201);
  });

  test('reject without name', async () => {
    const res = await request(app)
      .post('/api/auth/groups')
      .set('Authorization', `Bearer ${getToken('alice')}`)
      .send({ description: 'no name' });
    expect(res.status).toBe(422);
  });

  test('reject short name', async () => {
    const res = await request(app)
      .post('/api/auth/groups')
      .set('Authorization', `Bearer ${getToken('alice')}`)
      .send({ name: 'ab' });
    expect(res.status).toBe(422);
  });
});

describe('List Groups', () => {
  test('creator sees group', async () => {
    const res = await request(app)
      .get('/api/auth/groups')
      .set('Authorization', `Bearer ${getToken('alice')}`);
    expect(res.status).toBe(200);
    const names = res.body.groups.map((g) => g.name);
    expect(names).toContain('Test Group');
  });

  test('member sees group', async () => {
    const res = await request(app)
      .get('/api/auth/groups')
      .set('Authorization', `Bearer ${getToken('bob')}`);
    const ids = res.body.groups.map((g) => g.id);
    expect(ids).toContain(groupId);
  });

  test('non-member does NOT see group', async () => {
    const res = await request(app)
      .get('/api/auth/groups')
      .set('Authorization', `Bearer ${getToken('carol')}`);
    const ids = res.body.groups.map((g) => g.id);
    expect(ids).not.toContain(groupId);
  });
});

describe('Show Group', () => {
  test('returns group with members', async () => {
    const res = await request(app)
      .get(`/api/auth/groups/${groupId}`)
      .set('Authorization', `Bearer ${getToken('alice')}`);
    expect(res.status).toBe(200);
    expect(res.body.group.name).toBe('Test Group');
    expect(res.body.group.members.length).toBeGreaterThanOrEqual(2);
  });

  test('404 for non-existent group', async () => {
    const res = await request(app)
      .get('/api/auth/groups/99999')
      .set('Authorization', `Bearer ${getToken('alice')}`);
    expect(res.status).toBe(404);
  });
});

describe('Add Members', () => {
  test('add carol to group', async () => {
    const res = await request(app)
      .post(`/api/auth/groups/${groupId}/members`)
      .set('Authorization', `Bearer ${getToken('alice')}`)
      .send({ userIds: [getUserData('carol').id] });
    expect(res.status).toBe(200);
  });

  test('carol now sees the group', async () => {
    const res = await request(app)
      .get('/api/auth/groups')
      .set('Authorization', `Bearer ${getToken('carol')}`);
    const ids = res.body.groups.map((g) => g.id);
    expect(ids).toContain(groupId);
  });

  test('reject duplicate member', async () => {
    const res = await request(app)
      .post(`/api/auth/groups/${groupId}/members`)
      .set('Authorization', `Bearer ${getToken('alice')}`)
      .send({ userIds: [getUserData('bob').id] });
    expect(res.status).toBe(409);
  });

  test('reject empty userIds', async () => {
    const res = await request(app)
      .post(`/api/auth/groups/${groupId}/members`)
      .set('Authorization', `Bearer ${getToken('alice')}`)
      .send({ userIds: [] });
    expect(res.status).toBe(422);
  });
});

describe('Remove Members', () => {
  test('remove carol from group', async () => {
    const res = await request(app)
      .delete(`/api/auth/groups/${groupId}/members/${getUserData('carol').id}`)
      .set('Authorization', `Bearer ${getToken('alice')}`);
    expect(res.status).toBe(200);
  });

  test('carol no longer sees the group', async () => {
    const res = await request(app)
      .get('/api/auth/groups')
      .set('Authorization', `Bearer ${getToken('carol')}`);
    const ids = res.body.groups.map((g) => g.id);
    expect(ids).not.toContain(groupId);
  });

  test('reject removing non-member', async () => {
    const res = await request(app)
      .delete(`/api/auth/groups/${groupId}/members/${getUserData('carol').id}`)
      .set('Authorization', `Bearer ${getToken('alice')}`);
    expect(res.status).toBe(404);
  });
});
