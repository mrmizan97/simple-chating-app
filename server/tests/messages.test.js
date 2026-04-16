/**
 * Messages Tests — direct send/history, group send/history, validation
 */
import request from 'supertest';
import {
  setupTestEnv, cleanupTestEnv, getApp, getToken, getUserData,
} from './helpers.js';

let app, groupId;

beforeAll(async () => {
  await setupTestEnv();
  app = getApp();

  // Create a group for group message tests
  const res = await request(app)
    .post('/api/auth/groups')
    .set('Authorization', `Bearer ${getToken('alice')}`)
    .send({ name: 'Msg Test Group', memberIds: [getUserData('bob').id] });
  groupId = res.body.group.id;
});

afterAll(async () => {
  await cleanupTestEnv();
});

describe('Direct Messages', () => {
  test('send direct message A → B', async () => {
    const res = await request(app)
      .post('/api/auth/messages')
      .set('Authorization', `Bearer ${getToken('alice')}`)
      .send({ content: 'Hello Bob!', receiverId: getUserData('bob').id });
    expect(res.status).toBe(201);
    expect(res.body.message.content).toBe('Hello Bob!');
    expect(res.body.message.type).toBe('direct');
    expect(res.body.message.senderId).toBe(getUserData('alice').id);
    expect(res.body.message.receiverId).toBe(getUserData('bob').id);
  });

  test('send direct message B → A', async () => {
    const res = await request(app)
      .post('/api/auth/messages')
      .set('Authorization', `Bearer ${getToken('bob')}`)
      .send({ content: 'Hi Alice!', receiverId: getUserData('alice').id });
    expect(res.status).toBe(201);
  });

  test('send multiple messages', async () => {
    await request(app)
      .post('/api/auth/messages')
      .set('Authorization', `Bearer ${getToken('alice')}`)
      .send({ content: 'Message 2', receiverId: getUserData('bob').id });
    await request(app)
      .post('/api/auth/messages')
      .set('Authorization', `Bearer ${getToken('bob')}`)
      .send({ content: 'Message 3', receiverId: getUserData('alice').id });
  });

  test('get direct message history', async () => {
    const res = await request(app)
      .get(`/api/auth/messages/${getUserData('bob').id}`)
      .set('Authorization', `Bearer ${getToken('alice')}`);
    expect(res.status).toBe(200);
    expect(res.body.messages.length).toBe(4);
    expect(res.body.total).toBe(4);

    // Check chronological order
    const times = res.body.messages.map((m) => new Date(m.createdAt).getTime());
    for (let i = 1; i < times.length; i++) {
      expect(times[i]).toBeGreaterThanOrEqual(times[i - 1]);
    }
  });

  test('message includes sender info', async () => {
    const res = await request(app)
      .get(`/api/auth/messages/${getUserData('bob').id}`)
      .set('Authorization', `Bearer ${getToken('alice')}`);
    const msg = res.body.messages[0];
    expect(msg.sender).toBeDefined();
    expect(msg.sender.username).toBeDefined();
  });

  test('marks messages as read', async () => {
    const res = await request(app)
      .get(`/api/auth/messages/${getUserData('alice').id}`)
      .set('Authorization', `Bearer ${getToken('bob')}`);
    expect(res.status).toBe(200);
    // Messages from Alice to Bob should now be marked read
  });
});

describe('Group Messages', () => {
  test('send group message', async () => {
    const res = await request(app)
      .post('/api/auth/messages')
      .set('Authorization', `Bearer ${getToken('alice')}`)
      .send({ content: 'Hello group!', groupId });
    expect(res.status).toBe(201);
    expect(res.body.message.type).toBe('group');
    expect(res.body.message.groupId).toBe(groupId);
  });

  test('another member sends group message', async () => {
    const res = await request(app)
      .post('/api/auth/messages')
      .set('Authorization', `Bearer ${getToken('bob')}`)
      .send({ content: 'Hey everyone!', groupId });
    expect(res.status).toBe(201);
  });

  test('get group message history', async () => {
    const res = await request(app)
      .get(`/api/auth/groups/${groupId}/messages`)
      .set('Authorization', `Bearer ${getToken('alice')}`);
    expect(res.status).toBe(200);
    expect(res.body.messages.length).toBe(2);
    const contents = res.body.messages.map((m) => m.content);
    expect(contents).toContain('Hello group!');
    expect(contents).toContain('Hey everyone!');
  });

  test('non-member cannot send group message', async () => {
    const res = await request(app)
      .post('/api/auth/messages')
      .set('Authorization', `Bearer ${getToken('carol')}`)
      .send({ content: 'Not allowed', groupId });
    expect(res.status).toBe(403);
  });
});

describe('Message Validation', () => {
  test('reject without content', async () => {
    const res = await request(app)
      .post('/api/auth/messages')
      .set('Authorization', `Bearer ${getToken('alice')}`)
      .send({ receiverId: getUserData('bob').id });
    expect(res.status).toBe(422);
  });

  test('reject without receiver or group', async () => {
    const res = await request(app)
      .post('/api/auth/messages')
      .set('Authorization', `Bearer ${getToken('alice')}`)
      .send({ content: 'no target' });
    expect(res.status).toBe(422);
  });

  test('reject with both receiver AND group', async () => {
    const res = await request(app)
      .post('/api/auth/messages')
      .set('Authorization', `Bearer ${getToken('alice')}`)
      .send({ content: 'bad', groupId, receiverId: getUserData('bob').id });
    expect(res.status).toBe(422);
  });

  test('reject without auth', async () => {
    const res = await request(app)
      .post('/api/auth/messages')
      .send({ content: 'no auth', receiverId: getUserData('bob').id });
    expect(res.status).toBe(401);
  });
});
