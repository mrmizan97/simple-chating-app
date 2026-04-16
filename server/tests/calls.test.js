/**
 * Call Signaling Tests — 1-to-1 calls and group calls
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
    .send({ name: 'Call Test Group', memberIds: [getUserData('bob').id, getUserData('carol').id] });
  groupId = res.body.group.id;
});

afterAll(async () => {
  await cleanupTestEnv();
});

describe('1-to-1 Call', () => {
  test('call_request → incoming_call on receiver', async () => {
    const socketA = connectSocket('alice');
    const socketB = connectSocket('bob');
    await Promise.all([waitForConnect(socketA), waitForConnect(socketB)]);

    const incomingPromise = waitForEvent(socketB, 'incoming_call');

    socketA.emit('call_request', {
      to: getUserData('bob').id,
      offer: 'fake-offer-sdp',
      callerName: 'test_alice',
      callType: 'audio',
    });

    const data = await incomingPromise;
    expect(data.from).toBe(getUserData('alice').id);
    expect(data.callerName).toBe('test_alice');
    expect(data.callType).toBe('audio');
    expect(data.offer).toBe('fake-offer-sdp');

    socketA.disconnect();
    socketB.disconnect();
  });

  test('call_accepted → caller receives answer', async () => {
    const socketA = connectSocket('alice');
    const socketB = connectSocket('bob');
    await Promise.all([waitForConnect(socketA), waitForConnect(socketB)]);

    const acceptedPromise = waitForEvent(socketA, 'call_accepted');

    socketB.emit('call_accepted', {
      to: getUserData('alice').id,
      answer: 'fake-answer-sdp',
    });

    const data = await acceptedPromise;
    expect(data.from).toBe(getUserData('bob').id);
    expect(data.answer).toBe('fake-answer-sdp');

    socketA.disconnect();
    socketB.disconnect();
  });

  test('call_rejected → caller gets notified', async () => {
    const socketA = connectSocket('alice');
    const socketB = connectSocket('bob');
    await Promise.all([waitForConnect(socketA), waitForConnect(socketB)]);

    const rejectedPromise = waitForEvent(socketA, 'call_rejected');

    socketB.emit('call_rejected', { to: getUserData('alice').id });

    const data = await rejectedPromise;
    expect(data.from).toBe(getUserData('bob').id);

    socketA.disconnect();
    socketB.disconnect();
  });

  test('call_end → other party gets call_ended', async () => {
    const socketA = connectSocket('alice');
    const socketB = connectSocket('bob');
    await Promise.all([waitForConnect(socketA), waitForConnect(socketB)]);

    const endedPromise = waitForEvent(socketB, 'call_ended');

    socketA.emit('call_end', { to: getUserData('bob').id });

    const data = await endedPromise;
    expect(data.from).toBe(getUserData('alice').id);

    socketA.disconnect();
    socketB.disconnect();
  });

  test('video call type is relayed', async () => {
    const socketA = connectSocket('alice');
    const socketB = connectSocket('bob');
    await Promise.all([waitForConnect(socketA), waitForConnect(socketB)]);

    const incomingPromise = waitForEvent(socketB, 'incoming_call');

    socketA.emit('call_request', {
      to: getUserData('bob').id,
      offer: 'video-offer',
      callerName: 'test_alice',
      callType: 'video',
    });

    const data = await incomingPromise;
    expect(data.callType).toBe('video');

    socketA.disconnect();
    socketB.disconnect();
  });
});

describe('Group Call', () => {
  test('start → ring on all members', async () => {
    const socketA = connectSocket('alice');
    const socketB = connectSocket('bob');
    const socketC = connectSocket('carol');
    await Promise.all([
      waitForConnect(socketA),
      waitForConnect(socketB),
      waitForConnect(socketC),
    ]);

    const ringB = waitForEvent(socketB, 'group_call_ring');
    const ringC = waitForEvent(socketC, 'group_call_ring');

    socketA.emit('group_call_start', { groupId });

    const [dataB, dataC] = await Promise.all([ringB, ringC]);
    expect(dataB.groupId).toBe(groupId);
    expect(dataB.callerId).toBe(getUserData('alice').id);
    expect(dataC.groupId).toBe(groupId);

    socketA.disconnect();
    socketB.disconnect();
    socketC.disconnect();
  });

  test('join → state updated with new participant', async () => {
    const socketA = connectSocket('alice');
    const socketB = connectSocket('bob');
    await Promise.all([waitForConnect(socketA), waitForConnect(socketB)]);

    // A starts the call
    socketA.emit('group_call_start', { groupId });
    await waitForEvent(socketA, 'group_call_state');

    // Listen for the NEXT state (after B joins)
    const statePromise = new Promise((resolve) => {
      socketA.on('group_call_state', (data) => {
        if (Object.keys(data.participants).length >= 2) resolve(data);
      });
    });

    socketB.emit('group_call_join', { groupId });

    const state = await statePromise;
    const ids = Object.keys(state.participants).map(Number);
    expect(ids).toContain(getUserData('alice').id);
    expect(ids).toContain(getUserData('bob').id);

    // Clean: both leave
    socketA.emit('group_call_leave', { groupId });
    socketB.emit('group_call_leave', { groupId });
    await new Promise((r) => setTimeout(r, 200));

    socketA.disconnect();
    socketB.disconnect();
  });

  test('join → peer_joined emitted to existing members', async () => {
    const socketA = connectSocket('alice');
    const socketB = connectSocket('bob');
    await Promise.all([waitForConnect(socketA), waitForConnect(socketB)]);

    socketA.emit('group_call_start', { groupId });
    await waitForEvent(socketA, 'group_call_state');

    const peerJoinedPromise = waitForEvent(socketA, 'group_call_peer_joined');
    socketB.emit('group_call_join', { groupId });

    const data = await peerJoinedPromise;
    expect(data.from).toBe(getUserData('bob').id);
    expect(data.username).toBe('test_bob');

    socketA.disconnect();
    socketB.disconnect();
  });

  test('check active call', async () => {
    const socketA = connectSocket('alice');
    await waitForConnect(socketA);

    socketA.emit('group_call_start', { groupId });
    await waitForEvent(socketA, 'group_call_state');

    const resp = await new Promise((resolve) => {
      socketA.emit('group_call_check', { groupId }, resolve);
    });
    expect(resp.active).toBe(true);
    expect(resp.participants).toBeDefined();

    socketA.emit('group_call_leave', { groupId });
    await new Promise((r) => setTimeout(r, 200));
    socketA.disconnect();
  });

  test('check inactive call', async () => {
    const socketA = connectSocket('alice');
    await waitForConnect(socketA);

    const resp = await new Promise((resolve) => {
      socketA.emit('group_call_check', { groupId: 99999 }, resolve);
    });
    expect(resp.active).toBe(false);

    socketA.disconnect();
  });

  test('leave → peer_left emitted', async () => {
    const socketA = connectSocket('alice');
    const socketB = connectSocket('bob');
    await Promise.all([waitForConnect(socketA), waitForConnect(socketB)]);

    socketA.emit('group_call_start', { groupId });
    await waitForEvent(socketA, 'group_call_state');

    const joinedPromise = new Promise((resolve) => {
      socketA.on('group_call_state', (data) => {
        if (Object.keys(data.participants).length >= 2) resolve(data);
      });
    });
    socketB.emit('group_call_join', { groupId });
    await joinedPromise;

    const peerLeftPromise = waitForEvent(socketA, 'group_call_peer_left');
    socketB.emit('group_call_leave', { groupId });

    const data = await peerLeftPromise;
    expect(data.from).toBe(getUserData('bob').id);

    socketA.emit('group_call_leave', { groupId });
    await new Promise((r) => setTimeout(r, 200));
    socketA.disconnect();
    socketB.disconnect();
  });

  test('last person leaving ends call', async () => {
    const socketA = connectSocket('alice');
    const socketB = connectSocket('bob');
    await Promise.all([waitForConnect(socketA), waitForConnect(socketB)]);

    socketA.emit('group_call_start', { groupId });
    await waitForEvent(socketA, 'group_call_state');

    const endedPromise = waitForEvent(socketB, 'group_call_ended');
    socketA.emit('group_call_leave', { groupId });

    const data = await endedPromise;
    expect(data.groupId).toBe(groupId);

    socketA.disconnect();
    socketB.disconnect();
  });

  test('disconnect removes from call (check via group_call_check)', async () => {
    const socketA = connectSocket('alice');
    const socketB = connectSocket('bob');
    await Promise.all([waitForConnect(socketA), waitForConnect(socketB)]);

    socketA.emit('group_call_start', { groupId });
    await waitForEvent(socketA, 'group_call_state');

    const joinedPromise = new Promise((resolve) => {
      socketA.on('group_call_state', (data) => {
        if (Object.keys(data.participants).length >= 2) resolve(data);
      });
    });
    socketB.emit('group_call_join', { groupId });
    await joinedPromise;

    // Disconnect B and wait a moment for server to process
    socketB.disconnect();
    await new Promise((r) => setTimeout(r, 1000));

    // Verify B is gone via check
    const resp = await new Promise((resolve) => {
      socketA.emit('group_call_check', { groupId }, resolve);
    });
    const ids = Object.keys(resp.participants || {}).map(Number);
    expect(ids).not.toContain(getUserData('bob').id);

    socketA.emit('group_call_leave', { groupId });
    await new Promise((r) => setTimeout(r, 200));
    socketA.disconnect();
  });
});
