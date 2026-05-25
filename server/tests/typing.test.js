/**
 * Typing presence — verifies the scoped typing event only reaches the right
 * peers (the DM partner, or members of the active group), never the global
 * broadcast it used to be.
 */
import {
  setupTestEnv, cleanupTestEnv, getApp, getToken, getUserData,
  connectSocket, waitForConnect, waitForEvent,
} from './helpers.js';
import request from 'supertest';

let groupId;

beforeAll(async () => {
  await setupTestEnv();
  const app = getApp();

  // Group containing alice + bob (carol stays out).
  const res = await request(app)
    .post('/api/auth/groups')
    .set('Authorization', `Bearer ${getToken('alice')}`)
    .send({ name: 'Typing Group', memberIds: [getUserData('bob').id] });
  groupId = res.body.group.id;
});

afterAll(async () => {
  await cleanupTestEnv();
});

describe('Direct typing presence', () => {
  test('DM typing reaches the targeted user', async () => {
    const socketA = connectSocket('alice');
    const socketB = connectSocket('bob');
    await Promise.all([waitForConnect(socketA), waitForConnect(socketB)]);

    const got = waitForEvent(socketB, 'typing');
    socketA.emit('typing', { receiverId: getUserData('bob').id });

    const payload = await got;
    expect(payload.userId).toBe(getUserData('alice').id);
    expect(payload.receiverId).toBe(getUserData('bob').id);
    expect(payload.groupId).toBeNull();

    socketA.disconnect();
    socketB.disconnect();
  });

  test('DM typing does NOT reach an uninvolved user', async () => {
    const socketA = connectSocket('alice');
    const socketC = connectSocket('carol');
    await Promise.all([waitForConnect(socketA), waitForConnect(socketC)]);

    let received = false;
    socketC.on('typing', () => { received = true; });

    socketA.emit('typing', { receiverId: getUserData('bob').id });
    await new Promise((r) => setTimeout(r, 250));
    expect(received).toBe(false);

    socketA.disconnect();
    socketC.disconnect();
  });

  test('stop_typing fans out to the targeted user only', async () => {
    const socketA = connectSocket('alice');
    const socketB = connectSocket('bob');
    await Promise.all([waitForConnect(socketA), waitForConnect(socketB)]);

    const got = waitForEvent(socketB, 'stop_typing');
    socketA.emit('stop_typing', { receiverId: getUserData('bob').id });

    const payload = await got;
    expect(payload.userId).toBe(getUserData('alice').id);

    socketA.disconnect();
    socketB.disconnect();
  });
});

describe('Group typing presence', () => {
  test('group typing reaches group members', async () => {
    const socketA = connectSocket('alice');
    const socketB = connectSocket('bob');
    await Promise.all([waitForConnect(socketA), waitForConnect(socketB)]);

    const got = waitForEvent(socketB, 'typing');
    socketA.emit('typing', { groupId });

    const payload = await got;
    expect(payload.userId).toBe(getUserData('alice').id);
    expect(payload.groupId).toBe(groupId);
    expect(payload.receiverId).toBeNull();

    socketA.disconnect();
    socketB.disconnect();
  });

  test('group typing does NOT reach non-members', async () => {
    const socketA = connectSocket('alice');
    const socketC = connectSocket('carol');
    await Promise.all([waitForConnect(socketA), waitForConnect(socketC)]);

    let received = false;
    socketC.on('typing', () => { received = true; });

    socketA.emit('typing', { groupId });
    await new Promise((r) => setTimeout(r, 250));
    expect(received).toBe(false);

    socketA.disconnect();
    socketC.disconnect();
  });

  test('typing without context is silently dropped', async () => {
    const socketA = connectSocket('alice');
    const socketB = connectSocket('bob');
    await Promise.all([waitForConnect(socketA), waitForConnect(socketB)]);

    let received = false;
    socketB.on('typing', () => { received = true; });

    socketA.emit('typing', {});
    await new Promise((r) => setTimeout(r, 250));
    expect(received).toBe(false);

    socketA.disconnect();
    socketB.disconnect();
  });
});
