/**
 * Realtime Tests — socket connection, direct/group message delivery, notifications
 */
import request from 'supertest';
import {
  setupTestEnv, cleanupTestEnv, getApp, getToken, getUserData,
  connectSocket, waitForConnect, waitForEvent,
} from './helpers.js';

let app, groupId;

beforeAll(async () => {
  await setupTestEnv();
  app = getApp();

  // Create a group
  const res = await request(app)
    .post('/api/auth/groups')
    .set('Authorization', `Bearer ${getToken('alice')}`)
    .send({ name: 'Realtime Group', memberIds: [getUserData('bob').id] });
  groupId = res.body.group.id;
});

afterAll(async () => {
  await cleanupTestEnv();
});

describe('Socket Connection', () => {
  test('connect with valid token', async () => {
    const socket = connectSocket('alice');
    await waitForConnect(socket);
    expect(socket.connected).toBe(true);
    socket.disconnect();
  });

  test('reject without token', async () => {
    const { io: ioClient } = await import('socket.io-client');
    const { getAddress } = await import('./helpers.js');
    const socket = ioClient(getAddress(), { auth: {} });
    const err = await new Promise((resolve) => socket.on('connect_error', resolve));
    expect(err.message).toContain('No token');
    socket.disconnect();
  });

  test('reject invalid token', async () => {
    const { io: ioClient } = await import('socket.io-client');
    const { getAddress } = await import('./helpers.js');
    const socket = ioClient(getAddress(), { auth: { token: 'bad-token' } });
    const err = await new Promise((resolve) => socket.on('connect_error', resolve));
    expect(err.message).toContain('Invalid token');
    socket.disconnect();
  });
});

describe('Direct Message Delivery', () => {
  test('receiver gets direct_message in realtime', async () => {
    const socketB = connectSocket('bob');
    await waitForConnect(socketB);

    const messagePromise = waitForEvent(socketB, 'direct_message');

    await request(app)
      .post('/api/auth/messages')
      .set('Authorization', `Bearer ${getToken('alice')}`)
      .send({ content: 'Realtime DM test', receiverId: getUserData('bob').id });

    const msg = await messagePromise;
    expect(msg.content).toBe('Realtime DM test');
    expect(msg.senderId).toBe(getUserData('alice').id);

    socketB.disconnect();
  });

  test('sender also gets direct_message', async () => {
    const socketA = connectSocket('alice');
    await waitForConnect(socketA);

    const messagePromise = waitForEvent(socketA, 'direct_message');

    await request(app)
      .post('/api/auth/messages')
      .set('Authorization', `Bearer ${getToken('alice')}`)
      .send({ content: 'Self echo test', receiverId: getUserData('bob').id });

    const msg = await messagePromise;
    expect(msg.content).toBe('Self echo test');

    socketA.disconnect();
  });

  test('unrelated user does NOT receive DM', async () => {
    const socketC = connectSocket('carol');
    await waitForConnect(socketC);

    let received = false;
    socketC.on('direct_message', () => { received = true; });

    await request(app)
      .post('/api/auth/messages')
      .set('Authorization', `Bearer ${getToken('alice')}`)
      .send({ content: 'Private msg', receiverId: getUserData('bob').id });

    await new Promise((r) => setTimeout(r, 500));
    expect(received).toBe(false);

    socketC.disconnect();
  });
});

describe('Group Message Delivery', () => {
  test('group member gets group_message in realtime', async () => {
    const socketB = connectSocket('bob');
    await waitForConnect(socketB);

    const messagePromise = waitForEvent(socketB, 'group_message');

    await request(app)
      .post('/api/auth/messages')
      .set('Authorization', `Bearer ${getToken('alice')}`)
      .send({ content: 'Group RT test', groupId });

    const msg = await messagePromise;
    expect(msg.content).toBe('Group RT test');
    expect(msg.groupId).toBe(groupId);

    socketB.disconnect();
  });

  test('non-member does NOT receive group_message', async () => {
    const socketC = connectSocket('carol');
    await waitForConnect(socketC);

    let received = false;
    socketC.on('group_message', () => { received = true; });

    await request(app)
      .post('/api/auth/messages')
      .set('Authorization', `Bearer ${getToken('alice')}`)
      .send({ content: 'Members only', groupId });

    await new Promise((r) => setTimeout(r, 500));
    expect(received).toBe(false);

    socketC.disconnect();
  });
});

describe('Notifications', () => {
  test('added_to_group notification when member added', async () => {
    const socketC = connectSocket('carol');
    await waitForConnect(socketC);

    const notifPromise = waitForEvent(socketC, 'added_to_group');

    await request(app)
      .post(`/api/auth/groups/${groupId}/members`)
      .set('Authorization', `Bearer ${getToken('alice')}`)
      .send({ userIds: [getUserData('carol').id] });

    const data = await notifPromise;
    expect(data.group.id).toBe(groupId);
    expect(data.addedBy.id).toBe(getUserData('alice').id);

    socketC.disconnect();
  });
});
