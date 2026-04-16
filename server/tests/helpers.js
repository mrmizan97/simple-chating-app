/**
 * Shared test helpers — provides app instance, test users, and tokens.
 * Call setupTestEnv() in beforeAll and cleanupTestEnv() in afterAll.
 */
import request from 'supertest';
import { io as ioClient } from 'socket.io-client';
import { createTestApp, sequelize } from './setup.js';
import { User } from '../models/User.js';
import { Group, GroupMember } from '../models/Group.js';
import { Message } from '../models/Message.js';

export const testUsers = {
  alice: { username: 'test_alice', email: 'alice@test.com', password: 'password123' },
  bob: { username: 'test_bob', email: 'bob@test.com', password: 'password123' },
  carol: { username: 'test_carol', email: 'carol@test.com', password: 'password123' },
};

let _app, _server, _io, _address;
let _tokens = {};
let _userData = {};

export async function setupTestEnv() {
  // Clean
  await Message.destroy({ where: {}, force: true });
  await GroupMember.destroy({ where: {}, force: true });
  await Group.destroy({ where: {}, force: true });
  await User.destroy({
    where: { email: Object.values(testUsers).map((u) => u.email) },
    force: true,
  });

  const testApp = createTestApp();
  _app = testApp.app;
  _server = testApp.server;
  _io = testApp.io;

  await new Promise((resolve) => {
    _server.listen(0, () => {
      _address = `http://127.0.0.1:${_server.address().port}`;
      resolve();
    });
  });

  // Register all users
  for (const [key, user] of Object.entries(testUsers)) {
    await request(_app).post('/api/auth/register').send(user);
    const res = await request(_app)
      .post('/api/auth/login')
      .send({ email: user.email, password: user.password });
    _tokens[key] = res.body.token;
    _userData[key] = res.body.user;
  }

  return { app: _app, server: _server, io: _io, address: _address };
}

export async function cleanupTestEnv() {
  await Message.destroy({ where: {}, force: true });
  await GroupMember.destroy({ where: {}, force: true });
  await Group.destroy({ where: {}, force: true });
  await User.destroy({
    where: { email: Object.values(testUsers).map((u) => u.email) },
    force: true,
  });
  _io.close();
  _server.close();
  await sequelize.close();
}

export function getApp() { return _app; }
export function getAddress() { return _address; }
export function getToken(key) { return _tokens[key]; }
export function getUserData(key) { return _userData[key]; }

export function connectSocket(userKey) {
  return ioClient(_address, { auth: { token: _tokens[userKey] } });
}

export function waitForConnect(socket) {
  return new Promise((resolve, reject) => {
    socket.on('connect', resolve);
    socket.on('connect_error', reject);
  });
}

export function waitForEvent(socket, event, timeout = 5000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout waiting for "${event}"`)), timeout);
    socket.on(event, (data) => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

export { sequelize, User, Group, GroupMember, Message };
